#!/usr/bin/env python3
"""
Etapa 24.10.3 — Extração, Padronização Pixel-Art Nearest-Neighbor, Auditoria e Manifesto
da Biblioteca Simplificada de Corpos Humanos e Características Raciais (5 Raças no Porte Humano Padrão).

Raças contempladas:
1. Humano (reutiliza male_normal e female_normal em 96x96 RGBA, pés em y=88)
2. Homem-peixe (reutiliza corpo humano + skin recolor + dorsal_fin, forearm_fins, gills, scales)
3. Habitante do céu (reutiliza corpo humano + wings animadas + antennae)
4. Mink felino (reutiliza corpo humano + ears, tail animada, fur_regions, claws, feline_face_traits)
5. Ciborgue (reutiliza corpo humano + arms, hands, legs, joints, torso_mods, tech_components)

Exclusões preservadas intocadas: Sereianos, Tribo Yokai, human_bases/, human_bases_v2/,
human_bases_v3/, clothing_prototypes/, clothing_prototypes_v2/, character_parts_manifest.json.
"""
import os, sys, json, hashlib
from collections import Counter
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

CANVAS_W = 96
CANVAS_H = 96
FEET_Y = 88

def remove_chroma_green(arr_rgb):
    """Removes bright green chroma-key background cleanly with zero green halo and binary RGBA alpha."""
    R = arr_rgb[:, :, 0].astype(np.int32)
    G = arr_rgb[:, :, 1].astype(np.int32)
    B = arr_rgb[:, :, 2].astype(np.int32)

    strong_green = (G > 90) & (G > R + 28) & (G > B + 20)
    soft_green = (G > 55) & (G > R + 14) & (G > B + 10)

    seed = strong_green.copy()
    seed[0, :] = True; seed[-1, :] = True; seed[:, 0] = True; seed[:, -1] = True
    lab_s, _ = ndimage.label(soft_green | seed, structure=np.ones((3, 3)))
    seed_labels = np.unique(lab_s[seed])
    bg = np.isin(lab_s, seed_labels) | strong_green

    # Remove 1px green JPEG compression fringe adjacent to background
    bg_dil = ndimage.binary_dilation(bg, iterations=1)
    fringe = (~bg) & bg_dil & (G > np.maximum(R, B) + 8) & (G > 38)
    bg = bg | fringe

    fg = ~bg
    # Remove tiny JPEG specks (< 20 px)
    lab, n = ndimage.label(fg, structure=np.ones((3, 3)))
    sizes = ndimage.sum(fg, lab, range(n + 1))
    fg_clean = np.isin(lab, np.where(sizes >= 20)[0])

    out = np.zeros((arr_rgb.shape[0], arr_rgb.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = arr_rgb
    out[:, :, 3] = np.where(fg_clean, 255, 0).astype(np.uint8)

    # Despill any residual green tint on outer 2px edge touching background
    fg_edge = fg_clean & ndimage.binary_dilation(~fg_clean, iterations=2)
    mx_rb = np.maximum(R, B)
    despill = fg_edge & (G > mx_rb)
    out[:, :, 1][despill] = mx_rb[despill].astype(np.uint8)

    return out, fg_clean

def nearest_resize_rgba(crop_rgba, scale):
    h, w = crop_rgba.shape[:2]
    nw = max(4, int(round(w * scale)))
    nh = max(4, int(round(h * scale)))
    im = Image.fromarray(crop_rgba, mode="RGBA").resize((nw, nh), Image.NEAREST)
    arr = np.array(im)
    # Guarantee strict binary alpha {0, 255} (zero antialiasing / haze)
    arr[:, :, 3] = np.where(arr[:, :, 3] >= 128, 255, 0).astype(np.uint8)
    return arr

def place_body_on_96x96(spr_rgba, is_death_prone=False):
    """Places scaled human body sprite centered on 96x96 RGBA with bottom resting strictly on y = 88."""
    h, w = spr_rgba.shape[:2]
    # Trim empty margins
    ys, xs = np.where(spr_rgba[:, :, 3] >= 128)
    spr_rgba = spr_rgba[ys.min():ys.max()+1, xs.min():xs.max()+1]
    h, w = spr_rgba.shape[:2]

    # If wider than 90px (rare wide prone pose), shrink slightly with nearest-neighbor to keep >=2px margins
    if w > 90 or h > 84:
        sc = min(90.0 / w, 84.0 / h)
        spr_rgba = nearest_resize_rgba(spr_rgba, sc)
        ys, xs = np.where(spr_rgba[:, :, 3] >= 128)
        spr_rgba = spr_rgba[ys.min():ys.max()+1, xs.min():xs.max()+1]
        h, w = spr_rgba.shape[:2]

    canvas = np.zeros((CANVAS_H, CANVAS_W, 4), dtype=np.uint8)
    dx = (CANVAS_W - w) // 2
    # Bottom pixel lands strictly at y = FEET_Y (88) -> dy + h - 1 = 88 -> dy = 89 - h
    dy = (FEET_Y + 1) - h
    if dy < 2:
        dy = 2
    canvas[dy:dy+h, dx:dx+w] = spr_rgba
    return canvas

def trim_with_pad(spr_rgba, pad=2):
    ys, xs = np.where(spr_rgba[:, :, 3] >= 128)
    sub = spr_rgba[ys.min():ys.max()+1, xs.min():xs.max()+1]
    h, w = sub.shape[:2]
    out = np.zeros((h + pad * 2, w + pad * 2, 4), dtype=np.uint8)
    out[pad:pad+h, pad:pad+w] = sub
    return out

def save_and_record(proj_root, entries, canvas_rgba, rel_fisico, meta):
    full_p = os.path.join(proj_root, rel_fisico)
    os.makedirs(os.path.dirname(full_p), exist_ok=True)
    Image.fromarray(canvas_rgba, mode="RGBA").save(full_p, format="PNG")

    al = canvas_rgba[:, :, 3]
    ys, xs = np.where(al >= 128)
    h, w = canvas_rgba.shape[:2]
    area_box = {
        "x": int(xs.min()), "y": int(ys.min()),
        "largura": int(xs.max() - xs.min() + 1), "altura": int(ys.max() - ys.min() + 1)
    }
    margins = {
        "esquerda": int(xs.min()), "direita": w - 1 - int(xs.max()),
        "superior": int(ys.min()), "inferior": h - 1 - int(ys.max())
    }
    haze_px = int(((al > 0) & (al < 255)).sum())
    sha = hashlib.sha256(open(full_p, "rb").read()).hexdigest()

    entry = {
        **meta,
        "caminho": rel_fisico.replace("public/", "", 1),
        "caminhoFisico": rel_fisico,
        "dimensoes": {"largura": int(w), "altura": int(h)},
        "areaOcupada": area_box,
        "margemTransparente": margins,
        "disponivelParaJogo": False,
        "estadoValidacao": "aprovado_referencia",
        "auditoria": {
            "modo": "RGBA",
            "pixelsOpacos": int((al == 255).sum()),
            "pixelsTransparentes": int((al == 0).sum()),
            "pixelsSemiTransparentesHaze": haze_px,
            "transparenciaValida": (al == 0).any() and (al == 255).any() and haze_px == 0
        },
        "sha256": sha
    }
    entries.append(entry)
    return entry

def extract_all(src_dir, proj_root):
    base_rel = "public/assets/sprites/characters/racial_library_v1"
    entries = []
    dirs_order = ["down", "up", "left", "right"]

    # ========================================================================
    # 1. HUMAN NORMAL BODIES (male_normal + female_normal = 136 sprites, 96x96)
    #    Reused by Human, Fishman, Sky Islander, Mink Feline, and Cyborg!
    # ========================================================================
    human_sheets = [
        ("male",   68.0, "input_file_2.png", 4, 6, [("idle", 1), ("idle", 2), ("walk", 1), ("walk", 2), ("walk", 3), ("walk", 4)]),
        ("male",   68.0, "input_file_3.png", 4, 7, [("run", 1), ("run", 2), ("run", 3), ("run", 4), ("attack", 1), ("attack", 2), ("attack", 3)]),
        ("male",   68.0, "input_file_4.png", 4, 4, [("damage", 1), ("damage", 2), ("death", 1), ("death", 2)]),
        ("female", 66.0, "input_file_5.png", 4, 6, [("idle", 1), ("idle", 2), ("walk", 1), ("walk", 2), ("walk", 3), ("walk", 4)]),
        ("female", 66.0, "input_file_6.png", 4, 7, [("run", 1), ("run", 2), ("run", 3), ("run", 4), ("attack", 1), ("attack", 2), ("attack", 3)]),
        ("female", 66.0, "input_file_7.png", 4, 4, [("damage", 1), ("damage", 2), ("death", 1), ("death", 2)]),
    ]

    for gender, target_h, src_fn, n_rows, n_cols, col_specs in human_sheets:
        arr = np.array(Image.open(os.path.join(src_dir, src_fn)).convert("RGB"))
        rgba, fg = remove_chroma_green(arr)
        lab, _ = ndimage.label(fg, structure=np.ones((3, 3)))
        slices = ndimage.find_objects(lab)
        comps = []
        for cid, sl in enumerate(slices, 1):
            ys, xs = sl
            area = int((lab[sl] == cid).sum())
            if area >= 250:
                comps.append((cid, xs.start, ys.start, xs.stop, ys.stop, area))

        row_h = arr.shape[0] / float(n_rows)
        rows = [[] for _ in range(n_rows)]
        for c in comps:
            cy = (c[2] + c[4]) / 2.0
            rows[min(n_rows - 1, max(0, int(cy // row_h)))].append(c)

        # Compute consistent sheet scale from standing sprites (cols where anim != death)
        standing_hs = []
        for r_idx in range(n_rows):
            rows[r_idx].sort(key=lambda t: t[1])
            assert len(rows[r_idx]) == n_cols, f"{src_fn} row {r_idx}: got {len(rows[r_idx])}, expected {n_cols}"
            for c_idx, comp in enumerate(rows[r_idx]):
                anim_name, _ = col_specs[c_idx]
                if anim_name != "death":
                    standing_hs.append(comp[4] - comp[2])
        sheet_scale = target_h / float(np.median(standing_hs))

        for r_idx in range(n_rows):
            direc = dirs_order[r_idx]
            for c_idx, comp in enumerate(rows[r_idx]):
                cid, x0, y0, x1, y1, _ = comp
                anim_name, frame_num = col_specs[c_idx]
                sub_mask = (lab[y0:y1, x0:x1] == cid)
                crop = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.uint8)
                crop[sub_mask] = rgba[y0:y1, x0:x1][sub_mask]

                scaled = nearest_resize_rgba(crop, sheet_scale)
                canvas96 = place_body_on_96x96(scaled, is_death_prone=(anim_name == "death" and frame_num == 2))

                rel_fisico = f"{base_rel}/human/{gender}/body/{anim_name}/{direc}/frame_{frame_num:02d}.png"
                save_and_record(proj_root, entries, canvas96, rel_fisico, {
                    "id": f"racial_v1_human_{gender}_body_{anim_name}_{direc}_{frame_num:02d}",
                    "raca": "humano",
                    "racasCompartilhadas": ["humano", "homem_peixe", "habitante_do_ceu", "mink", "ciborgue"],
                    "genero": gender,
                    "componente": "body",
                    "camada": "body",
                    "animacao": anim_name,
                    "direcao": direc,
                    "quadroIndice": frame_num,
                    "rigCompativel": "humanoide_hd_96",
                    "ancoras": {"pontoAncora": "pes", "linhaPesPx": FEET_Y, "origemX": 0.5, "origemY": round(FEET_Y / 96.0, 4)},
                    "origemFolha": src_fn
                })

    # Helper for uniform grid racial feature sheets (Fishman F1, Sky Islander S1, Mink M1)
    def extract_grid_cell(rgba, rows, cols, r, c, target_scale):
        h, w = rgba.shape[:2]
        x0, x1 = int(round(c * w / cols)), int(round((c + 1) * w / cols))
        y0, y1 = int(round(r * h / rows)), int(round((r + 1) * h / rows))
        cell = rgba[y0:y1, x0:x1].copy()
        scaled = nearest_resize_rgba(cell, target_scale)
        return trim_with_pad(scaled, pad=2)

    # ========================================================================
    # 2. FISHMAN FEATURES (`input_file_25.png`, 4x4 = 16 modular assets)
    # ========================================================================
    arr_f = np.array(Image.open(os.path.join(src_dir, "input_file_25.png")).convert("RGB"))
    rgba_f, _ = remove_chroma_green(arr_f)
    fish_rows = [
        ("dorsal_fin",   "backGear",       "costas",    0.19),  # ~30px tall fin on 96x96 back
        ("forearm_fins", "racialFeatures", "cotoveloDireito", 0.16),
        ("gills",        "racialFeatures", "pescoco",   0.14),  # compact neck gills (~22x10px)
        ("scales",       "racialFeatures", "ombros",    0.17),
    ]
    for r_idx, (comp_name, layer, anchor_pt, sc) in enumerate(fish_rows):
        for c_idx, direc in enumerate(dirs_order):
            spr = extract_grid_cell(rgba_f, 4, 4, r_idx, c_idx, sc)
            rel_fisico = f"{base_rel}/fishman/features/{comp_name}/{direc}/frame_01.png"
            save_and_record(proj_root, entries, spr, rel_fisico, {
                "id": f"racial_v1_fishman_{comp_name}_{direc}_01",
                "raca": "homem_peixe",
                "genero": "unissex",
                "componente": comp_name,
                "camada": layer,
                "animacao": "all",
                "direcao": direc,
                "quadroIndice": 1,
                "rigCompativel": "humanoide_hd_96",
                "ancoras": {"pontoAncora": anchor_pt, "origemX": 0.5, "origemY": 0.5},
                "origemFolha": "input_file_25.png"
            })

    # ========================================================================
    # 3. SKY ISLANDER FEATURES (`input_file_26.png`, 4x4 = 16 modular assets)
    # ========================================================================
    arr_s = np.array(Image.open(os.path.join(src_dir, "input_file_26.png")).convert("RGB"))
    rgba_s, _ = remove_chroma_green(arr_s)
    sky_rows = [
        ("wings",    "idle",       "backGear",       "costas", 0.22),
        ("wings",    "walk",       "backGear",       "costas", 0.22),
        ("wings",    "run_attack", "backGear",       "costas", 0.22),
        ("antennae", "idle",       "racialFeatures", "cabelo", 0.17),
    ]
    for r_idx, (comp_name, anim_name, layer, anchor_pt, sc) in enumerate(sky_rows):
        for c_idx, direc in enumerate(dirs_order):
            spr = extract_grid_cell(rgba_s, 4, 4, r_idx, c_idx, sc)
            rel_fisico = f"{base_rel}/sky_islander/features/{comp_name}/{anim_name}/{direc}/frame_01.png"
            save_and_record(proj_root, entries, spr, rel_fisico, {
                "id": f"racial_v1_sky_islander_{comp_name}_{anim_name}_{direc}_01",
                "raca": "habitante_do_ceu",
                "genero": "unissex",
                "componente": comp_name,
                "camada": layer,
                "animacao": anim_name,
                "direcao": direc,
                "quadroIndice": 1,
                "rigCompativel": "humanoide_hd_96",
                "ancoras": {"pontoAncora": anchor_pt, "origemX": 0.5, "origemY": 0.5},
                "origemFolha": "input_file_26.png"
            })

    # ========================================================================
    # 4. MINK FELINE FEATURES (`input_file_27.png`, 4x5 -> 21 modular assets!)
    # ========================================================================
    arr_m = np.array(Image.open(os.path.join(src_dir, "input_file_27.png")).convert("RGB"))
    rgba_m, _ = remove_chroma_green(arr_m)
    mink_main_rows = [
        ("ears", "idle",       "racialFeatures", "cabelo",  0.17),
        ("tail", "idle",       "backGear",       "quadril", 0.20),
        ("tail", "walk",       "backGear",       "quadril", 0.20),
        ("tail", "run_attack", "backGear",       "quadril", 0.20),
    ]
    for r_idx, (comp_name, anim_name, layer, anchor_pt, sc) in enumerate(mink_main_rows):
        for c_idx, direc in enumerate(dirs_order):
            spr = extract_grid_cell(rgba_m, 4, 5, r_idx, c_idx, sc)
            rel_fisico = f"{base_rel}/mink/feline/features/{comp_name}/{anim_name}/{direc}/frame_01.png"
            save_and_record(proj_root, entries, spr, rel_fisico, {
                "id": f"racial_v1_mink_feline_{comp_name}_{anim_name}_{direc}_01",
                "raca": "mink",
                "subtipoMink": "felino",
                "genero": "unissex",
                "componente": comp_name,
                "camada": layer,
                "animacao": anim_name,
                "direcao": direc,
                "quadroIndice": 1,
                "rigCompativel": "humanoide_hd_96",
                "ancoras": {"pontoAncora": anchor_pt, "origemX": 0.5, "origemY": 0.5},
                "origemFolha": "input_file_27.png"
            })

    # Column 4 (fur_regions: rows 0, 1, 2)
    fur_specs = [
        (0, "fur_regions", "cheek_tufts",   "racialFeatures", "cabeca",          0.16),
        (1, "fur_regions", "forearm_tufts", "racialFeatures", "pulsoDireito",    0.16),
        (2, "fur_regions", "calf_tufts",    "racialFeatures", "tornozeloDireito",0.16),
    ]
    for r_idx, grp, sub_name, layer, anchor_pt, sc in fur_specs:
        spr = extract_grid_cell(rgba_m, 4, 5, r_idx, 4, sc)
        rel_fisico = f"{base_rel}/mink/feline/features/{grp}/{sub_name}.png"
        save_and_record(proj_root, entries, spr, rel_fisico, {
            "id": f"racial_v1_mink_feline_{sub_name}_01",
            "raca": "mink",
            "subtipoMink": "felino",
            "genero": "unissex",
            "componente": f"{grp}/{sub_name}",
            "camada": layer,
            "animacao": "all",
            "direcao": "down",
            "quadroIndice": 1,
            "rigCompativel": "humanoide_hd_96",
            "ancoras": {"pontoAncora": anchor_pt, "origemX": 0.5, "origemY": 0.5},
            "origemFolha": "input_file_27.png"
        })

    # Column 4 Row 3 split cleanly into `claws` (left half x<130) + `feline_face_traits` (right half x>=130)!
    hm, wm = rgba_m.shape[:2]
    mx0, mx1 = int(round(4 * wm / 5)), wm
    my0, my1 = int(round(3 * hm / 4)), hm
    cell_m34 = rgba_m[my0:my1, mx0:mx1]
    claws_crop = trim_with_pad(nearest_resize_rgba(cell_m34[:, :130], 0.18), pad=2)
    face_crop = trim_with_pad(nearest_resize_rgba(cell_m34[:, 130:], 0.22), pad=2)

    save_and_record(proj_root, entries, claws_crop, f"{base_rel}/mink/feline/features/claws/feline_claws_pair.png", {
        "id": "racial_v1_mink_feline_claws_01",
        "raca": "mink", "subtipoMink": "felino", "genero": "unissex",
        "componente": "claws", "camada": "racialFeatures", "animacao": "all", "direcao": "down", "quadroIndice": 1,
        "rigCompativel": "humanoide_hd_96",
        "ancoras": {"pontoAncora": "maoPrincipal", "origemX": 0.5, "origemY": 0.5},
        "origemFolha": "input_file_27.png"
    })
    save_and_record(proj_root, entries, face_crop, f"{base_rel}/mink/feline/features/feline_face_traits/nose_whiskers_down.png", {
        "id": "racial_v1_mink_feline_face_traits_01",
        "raca": "mink", "subtipoMink": "felino", "genero": "unissex",
        "componente": "feline_face_traits", "camada": "faceMark", "animacao": "all", "direcao": "down", "quadroIndice": 1,
        "rigCompativel": "humanoide_hd_96",
        "ancoras": {"pontoAncora": "rosto", "origemX": 0.5, "origemY": 0.5},
        "origemFolha": "input_file_27.png"
    })

    # ========================================================================
    # 5. CYBORG MECHANICAL COMPONENTS (`input_file_28.png`, 4x6 = 24 assets!)
    #    Extracted by column + connected components so tall Row 1 legs are NEVER clipped!
    # ========================================================================
    arr_c = np.array(Image.open(os.path.join(src_dir, "input_file_28.png")).convert("RGB"))
    rgba_c, fg_c = remove_chroma_green(arr_c)
    lab_c, _ = ndimage.label(fg_c, structure=np.ones((3, 3)))
    hc, wc = fg_c.shape
    col_w = wc / 6.0

    # Group components into 6 columns x 4 logical rows (merging Row 3 Col 5's 3 small connectors into 1 slot)
    cyb_grid = [[[] for _ in range(6)] for _ in range(4)]
    for cid, sl in enumerate(ndimage.find_objects(lab_c), 1):
        ys, xs = sl
        area = int((lab_c[sl] == cid).sum())
        if area < 40: continue
        cx = (xs.start + xs.stop) / 2.0
        cy = (ys.start + ys.stop) / 2.0
        col = min(5, max(0, int(cx // col_w)))
        # Row boundaries tuned to actual vertical gaps in input_file_28.png:
        # row0: y < 200, row1: 200 <= y < 405, row2: 405 <= y < 580, row3: y >= 580
        row = 0 if cy < 200 else (1 if cy < 405 else (2 if cy < 580 else 3))
        cyb_grid[row][col].append((cid, xs.start, ys.start, xs.stop, ys.stop))

    cyb_specs = {
        # Row 0: arms (down, up, left, right) + hands (open, fist)
        (0, 0): ("arms",   "arm_down",       "racialFeatures", "ombroDireito",  "down",  0.19),
        (0, 1): ("arms",   "arm_up",         "racialFeatures", "ombroDireito",  "up",    0.19),
        (0, 2): ("arms",   "arm_left",       "racialFeatures", "ombroDireito",  "left",  0.19),
        (0, 3): ("arms",   "arm_right",      "racialFeatures", "ombroDireito",  "right", 0.19),
        (0, 4): ("hands",  "hand_open",      "gloves",         "maoPrincipal",  "down",  0.15),
        (0, 5): ("hands",  "hand_fist",      "gloves",         "maoPrincipal",  "down",  0.15),
        # Row 1: legs/feet (down, up, left, right) + piston joints
        (1, 0): ("legs",   "leg_foot_down",  "bottom",         "joelhoDireito", "down",  0.19),
        (1, 1): ("legs",   "leg_foot_up",    "bottom",         "joelhoDireito", "up",    0.19),
        (1, 2): ("legs",   "leg_foot_left",  "bottom",         "joelhoDireito", "left",  0.19),
        (1, 3): ("legs",   "leg_foot_right", "bottom",         "joelhoDireito", "right", 0.19),
        (1, 4): ("joints", "piston_joint_01","racialFeatures", "cotoveloDireito","left", 0.16),
        (1, 5): ("joints", "piston_joint_02","racialFeatures", "cotoveloDireito","right",0.16),
        # Row 2: armor_plates / torso_mods (4 dirs) + back tech modules
        (2, 0): ("torso_mods",      "armor_torso_down",  "outerwear", "centroTorax", "down",  0.21),
        (2, 1): ("torso_mods",      "armor_torso_up",    "outerwear", "centroTorax", "up",    0.21),
        (2, 2): ("torso_mods",      "armor_torso_left",  "outerwear", "centroTorax", "left",  0.21),
        (2, 3): ("torso_mods",      "armor_torso_right", "outerwear", "centroTorax", "right", 0.21),
        (2, 4): ("tech_components", "back_thruster",     "backGear",  "costas",      "up",    0.20),
        (2, 5): ("tech_components", "back_power_pack",   "backGear",  "costas",      "up",    0.20),
        # Row 3: cyber head/visor (4 dirs) + wrist emitter + mechanical connectors
        (3, 0): ("tech_components", "visor_helm_down",   "headgear",       "cabeca",       "down",  0.22),
        (3, 1): ("tech_components", "visor_helm_up",     "headgear",       "cabeca",       "up",    0.22),
        (3, 2): ("tech_components", "visor_helm_left",   "headgear",       "cabeca",       "left",  0.22),
        (3, 3): ("tech_components", "visor_helm_right",  "headgear",       "cabeca",       "right", 0.22),
        (3, 4): ("tech_components", "wrist_emitter",     "racialFeatures", "pulsoDireito", "right", 0.17),
        (3, 5): ("joints",          "mech_connectors",   "racialFeatures", "ombros",       "down",  0.17),
    }

    for (r_idx, c_idx), (comp_grp, fname, layer, anchor_pt, direc, sc) in cyb_specs.items():
        slot_comps = cyb_grid[r_idx][c_idx]
        assert len(slot_comps) >= 1, f"Missing Cyborg cell ({r_idx},{c_idx})"
        x0 = min(t[1] for t in slot_comps); y0 = min(t[2] for t in slot_comps)
        x1 = max(t[3] for t in slot_comps); y1 = max(t[4] for t in slot_comps)
        cids = [t[0] for t in slot_comps]
        mask = np.isin(lab_c[y0:y1, x0:x1], cids)
        crop = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.uint8)
        crop[mask] = rgba_c[y0:y1, x0:x1][mask]
        spr = trim_with_pad(nearest_resize_rgba(crop, sc), pad=2)
        rel_fisico = f"{base_rel}/cyborg/components/{comp_grp}/{fname}.png"
        save_and_record(proj_root, entries, spr, rel_fisico, {
            "id": f"racial_v1_cyborg_{comp_grp}_{fname}",
            "raca": "ciborgue",
            "genero": "unissex",
            "componente": comp_grp,
            "camada": layer,
            "animacao": "all",
            "direcao": direc,
            "quadroIndice": 1,
            "rigCompativel": "humanoide_hd_96",
            "ancoras": {"pontoAncora": anchor_pt, "origemX": 0.5, "origemY": 0.5},
            "origemFolha": "input_file_28.png"
        })

    # ========================================================================
    # 6. GENERATE MANIFEST: src/data/character/racial_library_v1_manifest.json
    # ========================================================================
    by_race = Counter(e["raca"] for e in entries)
    sha_counts = Counter(e["sha256"] for e in entries)
    dups = [e["id"] for e in entries if sha_counts[e["sha256"]] > 1]

    manifest = {
        "versao": 1,
        "etapa": "24.10.3",
        "descricao": "Biblioteca definitiva simplificada de corpos humanos (masculino/feminino normal) e características raciais modulares independentes para as 5 raças no porte humano padrão (96x96, humanoide_hd_96).",
        "regraProporcao": "Todas as 5 raças (Humano, Homem-peixe, Habitante do céu, Mink felino e Ciborgue) compartilham o mesmo porte humano padrão (`humanoide_hd_96`, 96x96, linhaPesPx=88). Sereianos e Tribo Yokai permanecem fora do escopo e intocados.",
        "rigPadrao": {"id": "humanoide_hd_96", "largura": 96, "altura": 96, "linhaPesPx": 88, "escalaRender": 0.52},
        "racasContempladas": ["humano", "homem_peixe", "habitante_do_ceu", "mink", "ciborgue"],
        "racasExcluidasPreservadas": ["sereiano", "tribo_yokai"],
        "totalAssets": len(entries),
        "resumoPorRaca": dict(by_race),
        "duplicadosSha256": dups,
        "avisoProducao": "Todos os assets permanecem com disponivelParaJogo=false até validação visual final e integração controlada na etapa seguinte.",
        "assets": entries
    }
    mf_rel = "src/data/character/racial_library_v1_manifest.json"
    with open(os.path.join(proj_root, mf_rel), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False); f.write("\n")

    # ========================================================================
    # 7. GENERATE NEAREST-NEIGHBOR 2x VISUAL INSPECTION SHEETS
    # ========================================================================
    out_prev = os.path.join(proj_root, "docs/visual_previews_etapa24_10_3")
    os.makedirs(out_prev, exist_ok=True)

    def make_checker(w, h, sq=8):
        c = np.zeros((h, w, 4), dtype=np.uint8)
        yy, xx = np.indices((h, w))
        even = ((xx // sq) + (yy // sq)) % 2 == 0
        c[even] = (224, 228, 236, 255); c[~even] = (188, 194, 204, 255)
        return Image.fromarray(c, "RGBA")

    # Sheet 1: Human Male & Female Normal (extracted 96x96 at 2x nearest zoom = 192x192, key poses + feet baseline y=88)
    by_h = {(e["genero"], e["animacao"], e["direcao"], e["quadroIndice"]): e for e in entries if e["raca"] == "humano"}
    h_cols = [
        ("idle", "down", 1, "IDLE D1"), ("idle", "up", 1, "IDLE U1"), ("idle", "left", 1, "IDLE L1"), ("idle", "right", 1, "IDLE R1"),
        ("walk", "down", 2, "WALK D2"), ("walk", "right", 2, "WALK R2"), ("run", "right", 2, "RUN R2"),
        ("attack", "right", 2, "ATK R2"), ("damage", "down", 1, "DMG D1"), ("death", "right", 2, "DTH R2")
    ]
    cw, ch, lw = 198, 214, 150
    s1 = Image.new("RGBA", (lw + len(h_cols) * cw + 16, 62 + 2 * ch + 16), (20, 26, 38, 255))
    d1 = ImageDraw.Draw(s1)
    d1.text((14, 14), "ETAPA 24.10.3 — CORPOS HUMANOS DEFINITIVOS EXTRAIDOS (96x96 RGBA @ 2x NEAREST | BASE PARA AS 5 RACAS | PES Y=88)", fill=(253, 230, 138, 255))
    chk192 = make_checker(192, 192, 16)
    for ci, (_, _, _, lbl) in enumerate(h_cols):
        d1.text((lw + ci * cw + 36, 40), lbl, fill=(226, 232, 240, 255))
    for ri, g in enumerate(("male", "female")):
        ry = 60 + ri * ch
        col_g = (56, 189, 248, 255) if g == "male" else (244, 114, 182, 255)
        d1.rectangle([10, ry + 54, lw - 10, ry + 144], fill=(30, 41, 59, 255), outline=col_g, width=2)
        d1.text((18, ry + 78), f"HUMAN {g.upper()}", fill=col_g)
        d1.text((18, ry + 98), "normal (68f)", fill=(203, 213, 225, 255))
        for ci, (an, dr, fi, _) in enumerate(h_cols):
            e = by_h[(g, an, dr, fi)]
            bx = lw + ci * cw
            d1.rectangle([bx, ry, bx + cw - 4, ry + ch - 4], fill=(15, 23, 42, 255), outline=(34, 197, 94, 255))
            s1.paste(chk192, (bx + 2, ry + 2))
            spr = Image.open(os.path.join(proj_root, e["caminhoFisico"])).convert("RGBA").resize((192, 192), Image.NEAREST)
            s1.alpha_composite(spr, (bx + 2, ry + 2))
            d1.line([bx + 2, ry + 2 + FEET_Y * 2, bx + 194, ry + 2 + FEET_Y * 2], fill=(34, 197, 94, 170), width=1)
            d1.text((bx + 6, ry + 197), f"{e['areaOcupada']['largura']}x{e['areaOcupada']['altura']}px", fill=(148, 163, 184, 255))
    s1_rel = "docs/visual_previews_etapa24_10_3/inspecao_corpos_humanos_definitivos_2x.png"
    s1.save(os.path.join(proj_root, s1_rel), format="PNG")

    # Sheet 2: ALL 77 extracted racial features (Fishman 16 + Sky Islander 16 + Mink Feline 21 + Cyborg 24) at 2x nearest!
    feats = [e for e in entries if e["raca"] != "humano"]
    f_cols = 8
    fcw, fch = 166, 152
    f_rows = (len(feats) + f_cols - 1) // f_cols
    s2 = Image.new("RGBA", (f_cols * fcw + 24, 60 + f_rows * fch + 16), (20, 26, 38, 255))
    d2 = ImageDraw.Draw(s2)
    d2.text((14, 14), f"ETAPA 24.10.3 — TODAS AS {len(feats)} CARACTERISTICAS RACIAIS EXTRAIDAS (HOMEM-PEIXE 16 | CEU 16 | MINK FELINO 21 | CIBORGUE 24 | 2x NEAREST)", fill=(253, 230, 138, 255))
    chk_f = make_checker(154, 114, 8)
    race_colors = {
        "homem_peixe": (56, 189, 248, 255),
        "habitante_do_ceu": (226, 232, 240, 255),
        "mink": (251, 146, 60, 255),
        "ciborgue": (148, 163, 184, 255),
    }
    for idx, e in enumerate(feats):
        ri, ci = idx // f_cols, idx % f_cols
        bx, by = 12 + ci * fcw, 54 + ri * fch
        col = race_colors.get(e["raca"], (34, 197, 94, 255))
        d2.rectangle([bx, by, bx + fcw - 6, by + fch - 6], fill=(15, 23, 42, 255), outline=col, width=2)
        s2.paste(chk_f, (bx + 4, by + 4))
        spr = Image.open(os.path.join(proj_root, e["caminhoFisico"])).convert("RGBA")
        sc = 2 if (spr.width * 2 <= 150 and spr.height * 2 <= 110) else 1
        disp = spr.resize((spr.width * sc, spr.height * sc), Image.NEAREST) if sc > 1 else spr
        s2.alpha_composite(disp, (bx + 4 + (154 - disp.width) // 2, by + 4 + (114 - disp.height) // 2))
        lbl = e["id"].replace("racial_v1_", "")[:23]
        d2.text((bx + 5, by + 121), lbl, fill=(226, 232, 240, 255))
        d2.text((bx + 5, by + 133), f"{e['dimensoes']['largura']}x{e['dimensoes']['altura']} ({sc}x) | {e['direcao']}", fill=col)
    s2_rel = "docs/visual_previews_etapa24_10_3/inspecao_caracteristicas_raciais_2x.png"
    s2.save(os.path.join(proj_root, s2_rel), format="PNG")

    # Save structured audit report JSON
    rep = {
        "etapa": "24.10.3",
        "totalAssetsExtraidos": len(entries),
        "resumoPorRaca": dict(by_race),
        "duplicadosSha256": dups,
        "arquivosComHaze": [e["id"] for e in entries if e["auditoria"]["pixelsSemiTransparentesHaze"] > 0],
        "manifestoGerado": mf_rel,
        "folhasInspecao": [s1_rel, s2_rel]
    }
    rep_rel = "docs/assets_audit/relatorio_biblioteca_racial_v1_etapa24_10_3.json"
    os.makedirs(os.path.join(proj_root, os.path.dirname(rep_rel)), exist_ok=True)
    with open(os.path.join(proj_root, rep_rel), "w", encoding="utf-8") as f:
        json.dump(rep, f, indent=2, ensure_ascii=False); f.write("\n")

    return rep

if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "."
    dst = sys.argv[2] if len(sys.argv) > 2 else "."
    print(json.dumps(extract_all(src, dst), indent=2, ensure_ascii=False))
