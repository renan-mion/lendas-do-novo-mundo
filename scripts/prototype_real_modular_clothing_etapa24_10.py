#!/usr/bin/env python3
"""
Etapa 24.10 — Fase 4: Protótipo Artístico Real de Roupas Modulares por Segmentos PNG RGBA.
Monta 72 PNGs RGBA independentes exclusivamente via âncoras + 9-slice inteiro (ZERO acesso a body_mask).
"""
import os, sys, json, math, hashlib
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

SHIRT_PAL = {
    "out": (24, 16, 28, 255), "dp": (110, 22, 32, 255), "sh": (156, 32, 42, 255),
    "md": (204, 48, 56, 255), "hi": (242, 98, 96, 255), "col": (245, 240, 230, 255),
    "btn": (248, 196, 46, 255), "bsh": (168, 114, 18, 255),
}
PANTS_PAL = {
    "out": (16, 20, 34, 255), "dp": (22, 42, 94, 255), "sh": (34, 66, 138, 255),
    "md": (52, 98, 186, 255), "hi": (102, 152, 232, 255), "blt": (118, 62, 24, 255),
    "bdk": (72, 36, 14, 255), "bkl": (248, 196, 46, 255),
}
ALLOWED_GARMENT_RGB = {c[:3] for c in list(SHIRT_PAL.values()) + list(PANTS_PAL.values())}

def outline_shade_buf(buf, pal_map):
    h, w = buf.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    fg = buf > 0
    dil = np.zeros_like(fg)
    dil[1:, :] |= fg[:-1, :]; dil[:-1, :] |= fg[1:, :]
    dil[:, 1:] |= fg[:, :-1]; dil[:, :-1] |= fg[:, 1:]
    out[dil & (~fg)] = pal_map[0]
    for code, col in pal_map.items():
        if code > 0: out[buf == code] = col
    return out

def make_torso_png(w, h, direc, is_female_giant=False):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: SHIRT_PAL["out"], 1: SHIRT_PAL["dp"], 2: SHIRT_PAL["sh"], 3: SHIRT_PAL["md"], 4: SHIRT_PAL["hi"]}
    for y in range(1, h - 1):
        t = (y - 1) / max(1.0, h - 3)
        inset = 1 if (direc in ("down", "up") and is_female_giant and 0.42 <= t <= 0.65) else 0
        for x in range(1 + inset, w - 1 - inset):
            nx = (x - w / 2.0) / max(1.0, w / 2.0)
            if direc == "right": nx = -nx
            lit = -0.55 * nx - 0.35 * (t - 0.35) - (0.14 if direc == "up" else 0.0)
            buf[y, x] = 1 if y == h - 3 else (2 if y == h - 4 else (4 if lit > 0.30 else (3 if lit > -0.15 else (2 if lit > -0.55 else 1))))
    return outline_shade_buf(buf, pal)

def make_collar_png(w, h, direc):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: SHIRT_PAL["out"], 1: SHIRT_PAL["dp"], 2: SHIRT_PAL["col"], 3: SHIRT_PAL["sh"]}
    cx = w // 2
    for y in range(1, h - 1):
        span = max(2, int(round((w // 2 - 1) * (1.0 - (y - 1) / max(1.0, h - 2) * 0.65))))
        for x in range(max(1, cx - span), min(w - 1, cx + span + 1)):
            if direc == "down":
                v_cut = max(0, int(round((span - 2) * (1.0 - (y - 1) / max(1.0, h - 2)))))
                if abs(x - cx) < v_cut and y < h - 2: continue
                buf[y, x] = 2 if abs(x - cx) <= v_cut + 1 else 3
            else:
                buf[y, x] = 2 if y <= 2 else 3
    return outline_shade_buf(buf, pal)

def make_buttons_png(h):
    out = np.zeros((h, 3, 4), dtype=np.uint8)
    for y in range(1, h - 1): out[y, 1] = SHIRT_PAL["dp"]
    for y in range(3, h - 2, 5):
        out[y, 1] = SHIRT_PAL["btn"]
        if y + 1 < h - 1: out[y + 1, 1] = SHIRT_PAL["bsh"]
    return out

def make_sleeve_png(w, h, direc, side="left"):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: SHIRT_PAL["out"], 1: SHIRT_PAL["dp"], 2: SHIRT_PAL["sh"], 3: SHIRT_PAL["md"], 4: SHIRT_PAL["hi"]}
    for y in range(1, h - 1):
        t = (y - 1) / max(1.0, h - 3)
        for x in range(1, w - 1):
            nx = (x - w / 2.0) / max(1.0, w / 2.0)
            if side == "right" or direc == "right": nx = -nx
            lit = -0.60 * nx - 0.35 * (t - 0.3)
            buf[y, x] = 4 if lit > 0.28 else (3 if lit > -0.18 else (2 if lit > -0.55 else 1))
    return outline_shade_buf(buf, pal)

def make_cuff_png(w, h=5):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: SHIRT_PAL["out"], 1: SHIRT_PAL["bsh"], 2: SHIRT_PAL["col"], 3: SHIRT_PAL["btn"]}
    for y in range(1, h - 1):
        for x in range(1, w - 1): buf[y, x] = 3 if y == h - 2 else 2
    return outline_shade_buf(buf, pal)

def make_waistband_png(w, h=6):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: PANTS_PAL["out"], 1: PANTS_PAL["bdk"], 2: PANTS_PAL["blt"], 3: PANTS_PAL["sh"]}
    for y in range(1, h - 1):
        for x in range(1, w - 1): buf[y, x] = 2 if y <= 2 else (1 if y == 3 else 3)
    return outline_shade_buf(buf, pal)

def make_buckle_png():
    out = np.zeros((5, 5, 4), dtype=np.uint8)
    out[:, :] = PANTS_PAL["out"]; out[1:4, 1:4] = PANTS_PAL["bkl"]; out[2, 2] = PANTS_PAL["bdk"]
    return out

def make_pelvis_png(w, h):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: PANTS_PAL["out"], 1: PANTS_PAL["dp"], 2: PANTS_PAL["sh"], 3: PANTS_PAL["md"], 4: PANTS_PAL["hi"]}
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            nx = (x - w / 2.0) / max(1.0, w / 2.0)
            lit = -0.50 * nx - 0.25 * (y / max(1.0, h))
            buf[y, x] = 4 if lit > 0.25 else (3 if lit > -0.20 else (2 if lit > -0.55 else 1))
    return outline_shade_buf(buf, pal)

def make_leg_png(w, h, side="left"):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: PANTS_PAL["out"], 1: PANTS_PAL["dp"], 2: PANTS_PAL["sh"], 3: PANTS_PAL["md"], 4: PANTS_PAL["hi"]}
    knee_y = h // 2
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            nx = (x - w / 2.0) / max(1.0, w / 2.0)
            if side == "right": nx = -nx
            lit = -0.58 * nx
            buf[y, x] = 1 if y == h - 2 else (2 if (y == knee_y and 2 <= x <= w - 3) else (4 if lit > 0.26 else (3 if lit > -0.18 else (2 if lit > -0.55 else 1))))
    return outline_shade_buf(buf, pal)

def nine_slice_integer(png_rgba, target_w, target_h, cap_x=3, cap_y=3):
    sh, sw = png_rgba.shape[:2]
    tw, th = max(cap_x * 2 + 1, int(round(target_w))), max(cap_y * 2 + 1, int(round(target_h)))
    if tw == sw and th == sh: return png_rgba.copy()
    cx = min(cap_x, sw // 2 - 1); src_mx, dst_mx = max(1, sw - 2 * cx), max(1, tw - 2 * cx)
    x_map = np.zeros(tw, dtype=np.int32)
    x_map[:cx] = np.arange(cx); x_map[tw - cx:] = np.arange(sw - cx, sw)
    for i in range(dst_mx): x_map[cx + i] = cx + (i * src_mx) // dst_mx
    cy = min(cap_y, sh // 2 - 1); src_my, dst_my = max(1, sh - 2 * cy), max(1, th - 2 * cy)
    y_map = np.zeros(th, dtype=np.int32)
    y_map[:cy] = np.arange(cy); y_map[th - cy:] = np.arange(sh - cy, sh)
    for j in range(dst_my): y_map[cy + j] = cy + (j * src_my) // dst_my
    return png_rgba[np.ix_(y_map, x_map)].copy()

def paste_rgba(canvas, sprite, dx, dy):
    ch, cw = canvas.shape[:2]; sh, sw = sprite.shape[:2]
    x0, y0, x1, y1 = max(0, dx), max(0, dy), min(cw, dx + sw), min(ch, dy + sh)
    if x1 <= x0 or y1 <= y0: return
    sub = sprite[y0 - dy:y0 - dy + (y1 - y0), x0 - dx:x0 - dx + (x1 - x0)]
    m = sub[:, :, 3] >= 128
    canvas[y0:y1, x0:x1][m] = sub[m]

def paste_rotated_limb_segment(canvas, seg_rgba, x0, y0, x1, y1, width_target):
    dx_v, dy_v = x1 - x0, y1 - y0
    seg_len = max(5, int(round(math.hypot(dx_v, dy_v))) + 3)
    sized = nine_slice_integer(seg_rgba, max(5, int(round(width_target))), seg_len, cap_x=2, cap_y=2)
    sh, sw = sized.shape[:2]
    angle_rad = math.atan2(dx_v, dy_v)
    if abs(angle_rad) < 0.08:
        paste_rgba(canvas, sized, int(x0 - sw // 2), int(round(y0 - 2)))
        return
    ch, cw = canvas.shape[:2]
    cos_a, sin_a = math.cos(angle_rad), math.sin(angle_rad)
    for py in range(max(0, int(min(y0, y1) - sw - 2)), min(ch - 1, int(max(y0, y1) + sw + 2)) + 1):
        for px in range(max(0, int(min(x0, x1) - sw - 2)), min(cw - 1, int(max(x0, x1) + sw + 2)) + 1):
            rx, ry = px - x0, py - y0
            ix = int(round(rx * cos_a - ry * sin_a + (sw - 1) / 2.0))
            iy = int(round(rx * sin_a + ry * cos_a + 2.0))
            if 0 <= ix < sw and 0 <= iy < sh and sized[iy, ix, 3] >= 128:
                canvas[py, px] = sized[iy, ix]

def generate_standalone_clothing_assets(proj_root):
    variant_dims = {
        "base": {"torso_front": (22, 24), "torso_side": (16, 24), "collar": (12, 6), "sleeve": (8, 16), "cuff": (8, 5),
                 "waistband_front": (22, 6), "waistband_side": (16, 6), "pelvis_front": (22, 9), "pelvis_side": (16, 9), "leg": (9, 20), "is_fg": False},
        "giant_male": {"torso_front": (38, 29), "torso_side": (26, 29), "collar": (16, 7), "sleeve": (14, 21), "cuff": (14, 5),
                       "waistband_front": (36, 6), "waistband_side": (26, 6), "pelvis_front": (38, 11), "pelvis_side": (26, 11), "leg": (15, 25), "is_fg": False},
        "giant_female": {"torso_front": (38, 28), "torso_side": (28, 28), "collar": (15, 7), "sleeve": (12, 19), "cuff": (12, 5),
                         "waistband_front": (36, 6), "waistband_side": (28, 6), "pelvis_front": (42, 11), "pelvis_side": (28, 11), "leg": (14, 24), "is_fg": True}
    }
    catalog = {"shirt": {}, "pants": {}}
    saved_files = []
    def save_seg(piece, variant, name, arr_rgba):
        rel = f"public/assets/sprites/characters/clothing_prototypes/{piece}/{variant}/{name}.png"
        full = os.path.join(proj_root, rel)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        Image.fromarray(arr_rgba, mode="RGBA").save(full, format="PNG")
        info = {"caminho": rel.replace("public/", "", 1), "caminhoFisico": rel,
                "dimensoes": {"largura": int(arr_rgba.shape[1]), "altura": int(arr_rgba.shape[0])},
                "sha256": hashlib.sha256(open(full, "rb").read()).hexdigest()}
        catalog[piece].setdefault(variant, {})[name] = info
        saved_files.append((piece, variant, name, info))

    for var, d in variant_dims.items():
        for direc in ("down", "up", "left", "right"):
            tw, th = d["torso_front"] if direc in ("down", "up") else d["torso_side"]
            save_seg("shirt", var, f"torso_{direc}", make_torso_png(tw, th, direc, is_female_giant=d["is_fg"]))
            save_seg("shirt", var, f"collar_{direc}", make_collar_png(d["collar"][0], d["collar"][1], direc))
        save_seg("shirt", var, "buttons_front", make_buttons_png(d["torso_front"][1] - 4))
        save_seg("shirt", var, "sleeve_left", make_sleeve_png(d["sleeve"][0], d["sleeve"][1], "down", "left"))
        save_seg("shirt", var, "sleeve_right", make_sleeve_png(d["sleeve"][0], d["sleeve"][1], "down", "right"))
        save_seg("shirt", var, "cuff_left", make_cuff_png(d["cuff"][0], d["cuff"][1]))
        save_seg("shirt", var, "cuff_right", make_cuff_png(d["cuff"][0], d["cuff"][1]))

        for direc in ("down", "up", "left", "right"):
            ww, wh = d["waistband_front"] if direc in ("down", "up") else d["waistband_side"]
            pw, ph = d["pelvis_front"] if direc in ("down", "up") else d["pelvis_side"]
            save_seg("pants", var, f"waistband_{direc}", make_waistband_png(ww, wh))
            save_seg("pants", var, f"pelvis_{direc}", make_pelvis_png(pw, ph))
        save_seg("pants", var, "buckle_front", make_buckle_png())
        save_seg("pants", var, "leg_left", make_leg_png(d["leg"][0], d["leg"][1], "left"))
        save_seg("pants", var, "leg_right", make_leg_png(d["leg"][0], d["leg"][1], "right"))
    return catalog, saved_files

def assemble_real_clothing_layer(proj_root, catalog, variant, body_spec, anchors, direc, *, allow_expansion=True):
    canvas = np.zeros((96, 96, 4), dtype=np.uint8)
    shirt_layer = np.zeros((96, 96, 4), dtype=np.uint8)
    pants_layer = np.zeros((96, 96, 4), dtype=np.uint8)
    load_seg = lambda piece, name: np.array(Image.open(os.path.join(proj_root, catalog[piece][variant][name]["caminhoFisico"])).convert("RGBA"))

    cx, neck_y, shld_y, hip_y = anchors["centroTorax"]["x"], anchors["pescoco"]["y"], anchors["ombroEsquerdo"]["y"], anchors["quadril"]["y"]
    is_side, is_front = direc in ("left", "right"), direc == "down"

    torso_w = (max(body_spec["chest_w"], body_spec["waist_w"]) + 4) if not is_side else (max(body_spec["side_chest_w"], body_spec["side_hip_w"]) + body_spec["bust_curve"] + body_spec["belly_round"] + 4)
    pelvis_w = (max(body_spec["waist_w"], body_spec["hip_w"]) + 4) if not is_side else (body_spec["side_hip_w"] + body_spec["belly_round"] + 4)
    sleeve_w = body_spec["arm_w"] + 4
    leg_w = body_spec["leg_w"] + 5
    torso_h = max(14, hip_y - shld_y + 4)

    if variant == "base" and allow_expansion:
        torso_w = min(torso_w, load_seg("shirt", f"torso_{direc}").shape[1] + 10)
        pelvis_w = min(pelvis_w, load_seg("pants", f"pelvis_{direc}").shape[1] + 10)
        sleeve_w = min(sleeve_w, load_seg("shirt", "sleeve_left").shape[1] + 4)
        leg_w = min(leg_w, load_seg("pants", "leg_left").shape[1] + 4)

    leg_l_png, leg_r_png = load_seg("pants", "leg_left"), load_seg("pants", "leg_right")
    pelvis_png = nine_slice_integer(load_seg("pants", f"pelvis_{direc}"), pelvis_w, max(7, int(torso_h * 0.34)), cap_x=3, cap_y=2)
    waist_png = nine_slice_integer(load_seg("pants", f"waistband_{direc}"), pelvis_w, 6, cap_x=3, cap_y=2)

    if not is_side:
        l_hx, r_hx = anchors["joelhoEsquerdo"]["x"], anchors["joelhoDireito"]["x"]
        max_leg_w = max(5, abs(r_hx - l_hx) - 1) if abs(r_hx - l_hx) >= 6 else leg_w
        eff_leg_w = min(leg_w, max_leg_w)
        paste_rotated_limb_segment(pants_layer, leg_l_png, l_hx, hip_y + 1, anchors["tornozeloEsquerdo"]["x"], anchors["tornozeloEsquerdo"]["y"] - 1, eff_leg_w)
        paste_rotated_limb_segment(pants_layer, leg_r_png, r_hx, hip_y + 1, anchors["tornozeloDireito"]["x"], anchors["tornozeloDireito"]["y"] - 1, eff_leg_w)
    else:
        paste_rotated_limb_segment(pants_layer, leg_l_png, anchors["quadril"]["x"], hip_y + 1, anchors["tornozeloEsquerdo"]["x"], anchors["tornozeloEsquerdo"]["y"] - 1, leg_w)
        paste_rotated_limb_segment(pants_layer, leg_r_png, anchors["quadril"]["x"], hip_y + 1, anchors["tornozeloDireito"]["x"], anchors["tornozeloDireito"]["y"] - 1, leg_w)

    paste_rgba(pants_layer, pelvis_png, cx - pelvis_png.shape[1] // 2, hip_y - 4)
    paste_rgba(pants_layer, waist_png, cx - waist_png.shape[1] // 2, hip_y - 5)
    if is_front:
        buckle = load_seg("pants", "buckle_front")
        paste_rgba(pants_layer, buckle, cx - buckle.shape[1] // 2, hip_y - 5)

    torso_png = nine_slice_integer(load_seg("shirt", f"torso_{direc}"), torso_w, torso_h, cap_x=3, cap_y=3)
    collar_png = load_seg("shirt", f"collar_{direc}")
    sl_l_png, sl_r_png = load_seg("shirt", "sleeve_left"), load_seg("shirt", "sleeve_right")
    cuff_l_png = nine_slice_integer(load_seg("shirt", "cuff_left"), max(5, sleeve_w), 5, cap_x=2, cap_y=2)
    cuff_r_png = nine_slice_integer(load_seg("shirt", "cuff_right"), max(5, sleeve_w), 5, cap_x=2, cap_y=2)
    sleeve_end = lambda sh_a, el_a, wr_a: (int(round(el_a["x"]*0.45 + wr_a["x"]*0.55)), int(round(el_a["y"]*0.45 + wr_a["y"]*0.55)))
    lex, ley = sleeve_end(anchors["ombroEsquerdo"], anchors["cotoveloEsquerdo"], anchors["pulsoEsquerdo"])
    rex, rey = sleeve_end(anchors["ombroDireito"], anchors["cotoveloDireito"], anchors["pulsoDireito"])

    if not is_side:
        paste_rotated_limb_segment(shirt_layer, sl_l_png, anchors["ombroEsquerdo"]["x"], anchors["ombroEsquerdo"]["y"], lex, ley, sleeve_w)
        paste_rotated_limb_segment(shirt_layer, sl_r_png, anchors["ombroDireito"]["x"], anchors["ombroDireito"]["y"], rex, rey, sleeve_w)
        paste_rgba(shirt_layer, cuff_l_png, lex - cuff_l_png.shape[1] // 2, ley - 2)
        paste_rgba(shirt_layer, cuff_r_png, rex - cuff_r_png.shape[1] // 2, rey - 2)
        paste_rgba(shirt_layer, torso_png, cx - torso_png.shape[1] // 2, shld_y - 2)
        paste_rgba(shirt_layer, collar_png, cx - collar_png.shape[1] // 2, neck_y + 1)
        if is_front:
            btns = load_seg("shirt", "buttons_front")
            paste_rgba(shirt_layer, btns[:min(btns.shape[0], torso_png.shape[0] - 5), :], cx - 1, shld_y + 3)
    else:
        paste_rotated_limb_segment(shirt_layer, sl_l_png, anchors["ombroEsquerdo"]["x"], anchors["ombroEsquerdo"]["y"], lex, ley, sleeve_w)
        paste_rgba(shirt_layer, torso_png, cx - torso_png.shape[1] // 2, shld_y - 2)
        paste_rgba(shirt_layer, collar_png, cx - collar_png.shape[1] // 2, neck_y + 1)
        paste_rotated_limb_segment(shirt_layer, sl_r_png, anchors["ombroDireito"]["x"], anchors["ombroDireito"]["y"], rex, rey, sleeve_w)
        paste_rgba(shirt_layer, cuff_r_png, rex - cuff_r_png.shape[1] // 2, rey - 2)

    paste_rgba(canvas, pants_layer, 0, 0)
    paste_rgba(canvas, shirt_layer, 0, 0)
    return canvas, shirt_layer, pants_layer

def evaluate_fit(body_rgba, clothing_rgba, shirt_rgba, pants_rgba, anchors, direc):
    bmask, cmask, smask, pmask = body_rgba[:,:,3] >= 128, clothing_rgba[:,:,3] >= 128, shirt_rgba[:,:,3] >= 128, pants_rgba[:,:,3] >= 128
    shld_y, hip_y, cx = anchors["ombroEsquerdo"]["y"], anchors["quadril"]["y"], anchors["centroTorax"]["x"]
    ank_y = min(anchors["tornozeloEsquerdo"]["y"], anchors["tornozeloDireito"]["y"])
    torso_zone = np.zeros_like(bmask)
    tx0, tx1 = (max(0, anchors["ombroEsquerdo"]["x"] + 2), min(96, anchors["ombroDireito"]["x"] - 1)) if direc in ("down", "up") else (max(0, cx - 16), min(96, cx + 17))
    torso_zone[shld_y + 2:hip_y, tx0:tx1] = True
    torso_body = bmask & torso_zone
    torso_cov = float((torso_body & cmask).sum() / max(1, torso_body.sum()) * 100.0)

    legs_zone = np.zeros_like(bmask); legs_zone[hip_y + 1:ank_y, :] = True
    legs_body = bmask & legs_zone
    legs_cov = float((legs_body & pmask).sum() / max(1, legs_body.sum()) * 100.0)

    leg_sep_ok = True
    if direc in ("down", "up"):
        row_p = pmask[anchors["joelhoEsquerdo"]["y"]]
        leg_sep_ok = int((np.diff(np.concatenate(([0], row_p.astype(int), [0]))) == 1).sum()) >= 2

    sx, sy = anchors["ombroDireito"]["x"], anchors["ombroDireito"]["y"]
    sleeve_connected = bool(smask[max(0, sy - 2):min(96, sy + 4), max(0, sx - 2):min(96, sx + 3)].any())
    c_vis = clothing_rgba[:, :, 3] > 0
    semi_blur = int(((clothing_rgba[:, :, 3] > 0) & (clothing_rgba[:, :, 3] < 255)).sum())
    uniq_rgb = set(map(tuple, clothing_rgba[:, :, :3][c_vis].tolist())) if c_vis.any() else set()
    blur_colors = len(uniq_rgb - ALLOWED_GARMENT_RGB)
    floating_px = int((cmask & (~ndimage.binary_dilation(bmask, iterations=4))).sum())

    return {
        "coberturaTorsoPct": round(torso_cov, 1), "coberturaPernasPct": round(legs_cov, 1),
        "separacaoPernasVisivel": leg_sep_ok, "mangaConectadaTronco": sleeve_connected,
        "pixelsFlutuantes": floating_px, "coresBorradasExtras": blur_colors,
        "pixelsSemitransparentesBlur": semi_blur, "pixelArtNitida": blur_colors == 0 and semi_blur == 0
    }

def run_real_clothing_prototype(proj_root):
    mf_v2 = json.loads(open(os.path.join(proj_root, "src/data/character/human_bases_v2_manifest.json"), "r", encoding="utf-8").read())
    by_key = {(e["genero"], e["formatoCorpo"], e["animacao"], e["direcao"], e["quadroIndice"]): e for e in mf_v2["assets"]}
    specs = mf_v2["especificacoesAnatomicas"]
    catalog, saved_files = generate_standalone_clothing_assets(proj_root)

    models_order = [("male", f) for f in ("slim","normal","athletic","robust","giant")] + [("female", f) for f in ("slim","normal","athletic","robust","giant")]
    single_base_audit = {}
    for g, f in models_order:
        mk = f"{g}_{f}"
        e = by_key[(g, f, "idle", "down", 1)]
        b_arr = np.array(Image.open(os.path.join(proj_root, e["caminhoFisico"])).convert("RGBA"))
        cl, sh, pa = assemble_real_clothing_layer(proj_root, catalog, "base", specs[mk], e["ancorasAnatomicas"], "down")
        single_base_audit[mk] = evaluate_fit(b_arr, cl, sh, pa, e["ancorasAnatomicas"], "down")

    pick_variant = lambda g, f: ("giant_male" if g == "male" else "giant_female") if f == "giant" else "base"
    hybrid_3var_audit = {}
    for g, f in models_order:
        mk, var = f"{g}_{f}", pick_variant(g, f)
        hybrid_3var_audit[mk] = {"variante": var, "testes": {}}
        for anim, fi in (("idle", 1), ("walk", 2), ("attack", 2)):
            for dr in ("down", "up", "left", "right"):
                e = by_key[(g, f, anim, dr, fi)]
                b_arr = np.array(Image.open(os.path.join(proj_root, e["caminhoFisico"])).convert("RGBA"))
                cl, sh, pa = assemble_real_clothing_layer(proj_root, catalog, var, specs[mk], e["ancorasAnatomicas"], dr)
                hybrid_3var_audit[mk]["testes"][f"{anim}_{dr}"] = evaluate_fit(b_arr, cl, sh, pa, e["ancorasAnatomicas"], dr)

    out_prev = os.path.join(proj_root, "docs/visual_previews_etapa24_10")
    os.makedirs(out_prev, exist_ok=True)
    chk = np.zeros((96, 96, 4), dtype=np.uint8)
    yy, xx = np.indices((96, 96))
    even = ((xx // 8) + (yy // 8)) % 2 == 0
    chk[even] = (224, 228, 236, 255); chk[~even] = (188, 194, 204, 255)
    chk_im = Image.fromarray(chk, "RGBA")

    # Sheet 1: Exploded standalone PNG segments
    seg_cols, seg_cw, seg_ch = 8, 134, 102
    seg_rows = (len(saved_files) + seg_cols - 1) // seg_cols
    s1 = Image.new("RGBA", (seg_cols*seg_cw + 24, 58 + seg_rows*seg_ch + 16), (20, 26, 38, 255))
    d1 = ImageDraw.Draw(s1)
    d1.text((14, 14), f"ETAPA 24.10 — SEGMENTOS PNG RGBA INDEPENDENTES DE CAMISA E CALCA ({len(saved_files)} ARQUIVOS REAIS EM DISCO)", fill=(253, 230, 138, 255))
    chk_sm = chk_im.resize((120, 66), Image.NEAREST)
    for idx, (piece, var, name, info) in enumerate(saved_files):
        ri, ci = idx // seg_cols, idx % seg_cols
        bx, by = 12 + ci*seg_cw, 54 + ri*seg_ch
        col = (248, 113, 113, 255) if piece == "shirt" else (96, 165, 250, 255)
        d1.rectangle([bx, by, bx + seg_cw - 6, by + seg_ch - 6], fill=(15, 23, 42, 255), outline=col)
        s1.paste(chk_sm, (bx + 4, by + 4))
        spr = Image.open(os.path.join(proj_root, info["caminhoFisico"])).convert("RGBA")
        sc = 2 if (spr.width <= 54 and spr.height <= 30) else 1
        disp = spr.resize((spr.width*sc, spr.height*sc), Image.NEAREST) if sc > 1 else spr
        s1.alpha_composite(disp, (bx + 4 + (120 - disp.width)//2, by + 4 + (66 - disp.height)//2))
        d1.text((bx + 4, by + 73), f"{var}/{name}"[:20], fill=(226, 232, 240, 255))
        d1.text((bx + 4, by + 84), f"{spr.width}x{spr.height} ({sc}x)", fill=col)
    s1_rel = "docs/visual_previews_etapa24_10/prototipo_real_segmentos_explodidos.png"
    s1.save(os.path.join(proj_root, s1_rel), format="PNG")

    # Sheet 2: 10 models x 4 directions
    cols2 = ["CORPO BASE", "SO BASE (TESTE)", "3-VAR DOWN", "3-VAR UP", "3-VAR LEFT", "3-VAR RIGHT"]
    cw2, ch2, lw2 = 104, 118, 158
    s2 = Image.new("RGBA", (lw2 + len(cols2)*cw2 + 20, 64 + len(models_order)*ch2 + 16), (20, 26, 38, 255))
    d2 = ImageDraw.Draw(s2)
    d2.text((14, 14), "ETAPA 24.10 — PROTOTIPO REAL DE ROUPAS MODULARES NOS 10 MODELOS x 4 DIRECOES (ZERO PINTURA SOBRE MASCARA)", fill=(253, 230, 138, 255))
    for ci, lbl in enumerate(cols2): d2.text((lw2 + ci*cw2 + 6, 42), lbl, fill=(226, 232, 240, 255))
    for ri, (g, f) in enumerate(models_order):
        mk, var, ry = f"{g}_{f}", pick_variant(g, f), 62 + ri*ch2
        col_g = (56, 189, 248, 255) if g == "male" else (244, 114, 182, 255)
        d2.rectangle([12, ry + 26, lw2 - 10, ry + 76], fill=(30, 41, 59, 255), outline=col_g, width=2)
        d2.text((18, ry + 36), f"{g.upper()} {f.upper()}", fill=col_g)
        d2.text((18, ry + 54), f"Var: {var}", fill=(134, 239, 172, 255))
        e_down = by_key[(g, f, "idle", "down", 1)]
        b_down = np.array(Image.open(os.path.join(proj_root, e_down["caminhoFisico"])).convert("RGBA"))
        cl_b, _, _ = assemble_real_clothing_layer(proj_root, catalog, "base", specs[mk], e_down["ancorasAnatomicas"], "down")
        cb = b_down.copy(); paste_rgba(cb, cl_b, 0, 0)
        panels = [(b_down, "v2 96x96", (148, 163, 184, 255)),
                  (cb, f"T:{single_base_audit[mk]['coberturaTorsoPct']:.0f}% P:{single_base_audit[mk]['coberturaPernasPct']:.0f}%", (245, 158, 11, 255) if f == "giant" else (34, 197, 94, 255))]
        for dr in ("down", "up", "left", "right"):
            ed = by_key[(g, f, "idle", dr, 1)]
            bd = np.array(Image.open(os.path.join(proj_root, ed["caminhoFisico"])).convert("RGBA"))
            cl, _, _ = assemble_real_clothing_layer(proj_root, catalog, var, specs[mk], ed["ancorasAnatomicas"], dr)
            cd = bd.copy(); paste_rgba(cd, cl, 0, 0)
            mt = hybrid_3var_audit[mk]["testes"][f"idle_{dr}"]
            ok_f = mt["pixelArtNitida"] and mt["separacaoPernasVisivel"] and mt["coberturaTorsoPct"] >= 80.0
            panels.append((cd, f"T:{mt['coberturaTorsoPct']:.0f}% P:{mt['coberturaPernasPct']:.0f}%", (34, 197, 94, 255) if ok_f else (245, 158, 11, 255)))
        for ci, (arr_p, sub_t, bc) in enumerate(panels):
            bx = lw2 + ci*cw2
            d2.rectangle([bx, ry, bx + cw2 - 4, ry + ch2 - 4], fill=(15, 23, 42, 255), outline=bc)
            s2.paste(chk_im, (bx + 2, ry + 2))
            s2.alpha_composite(Image.fromarray(arr_p, "RGBA"), (bx + 2, ry + 2))
            d2.text((bx + 4, ry + 100), sub_t, fill=bc)
    s2_rel = "docs/visual_previews_etapa24_10/prototipo_real_10_modelos_4dir.png"
    s2.save(os.path.join(proj_root, s2_rel), format="PNG")

    # Sheet 3: Animations
    anim_models = [("male","normal"), ("female","normal"), ("male","robust"), ("female","robust"), ("male","giant"), ("female","giant")]
    anim_cols = [("idle","down",1,"IDLE DOWN"),("walk","down",2,"WALK DOWN"),("walk","right",2,"WALK RIGHT"),
                 ("attack","down",2,"ATK DOWN"),("attack","right",2,"ATK RIGHT"),("attack","left",2,"ATK LEFT")]
    s3 = Image.new("RGBA", (lw2 + len(anim_cols)*cw2 + 20, 64 + len(anim_models)*ch2 + 16), (20, 26, 38, 255))
    d3 = ImageDraw.Draw(s3)
    d3.text((14, 14), "ETAPA 24.10 — PROTOTIPO REAL EM ANIMACOES (IDLE, WALK, ATTACK) COM SEGMENTOS ANCORADOS AOS MEMBROS", fill=(253, 230, 138, 255))
    for ci, (_, _, _, lbl) in enumerate(anim_cols): d3.text((lw2 + ci*cw2 + 6, 42), lbl, fill=(226, 232, 240, 255))
    for ri, (g, f) in enumerate(anim_models):
        mk, var, ry = f"{g}_{f}", pick_variant(g, f), 62 + ri*ch2
        col_g = (56, 189, 248, 255) if g == "male" else (244, 114, 182, 255)
        d3.rectangle([12, ry + 26, lw2 - 10, ry + 76], fill=(30, 41, 59, 255), outline=col_g, width=2)
        d3.text((18, ry + 36), f"{g.upper()} {f.upper()}", fill=col_g)
        d3.text((18, ry + 54), f"Var: {var}", fill=(134, 239, 172, 255))
        for ci, (an, dr, fi, _) in enumerate(anim_cols):
            ea = by_key[(g, f, an, dr, fi)]
            ba = np.array(Image.open(os.path.join(proj_root, ea["caminhoFisico"])).convert("RGBA"))
            cl, sh, pa = assemble_real_clothing_layer(proj_root, catalog, var, specs[mk], ea["ancorasAnatomicas"], dr)
            ca = ba.copy(); paste_rgba(ca, cl, 0, 0)
            mt = evaluate_fit(ba, cl, sh, pa, ea["ancorasAnatomicas"], dr)
            bx = lw2 + ci*cw2
            bc = (34, 197, 94, 255) if (mt["pixelArtNitida"] and mt["pixelsFlutuantes"] == 0) else (245, 158, 11, 255)
            d3.rectangle([bx, ry, bx + cw2 - 4, ry + ch2 - 4], fill=(15, 23, 42, 255), outline=bc)
            s3.paste(chk_im, (bx + 2, ry + 2))
            s3.alpha_composite(Image.fromarray(ca, "RGBA"), (bx + 2, ry + 2))
            d3.text((bx + 4, ry + 100), f"T:{mt['coberturaTorsoPct']:.0f}% Flt:{mt['pixelsFlutuantes']}", fill=bc)
    s3_rel = "docs/visual_previews_etapa24_10/prototipo_real_animacoes_idle_walk_attack.png"
    s3.save(os.path.join(proj_root, s3_rel), format="PNG")

    all_120 = [m for mk in hybrid_3var_audit.values() for m in mk["testes"].values()]
    resumo_3var = {
        "totalCombinacoesTestadas": len(all_120),
        "coberturaTorsoMediaPct": round(sum(m["coberturaTorsoPct"] for m in all_120) / len(all_120), 1),
        "coberturaPernasMediaPct": round(sum(m["coberturaPernasPct"] for m in all_120) / len(all_120), 1),
        "todosPixelArtNitida": all(m["pixelArtNitida"] for m in all_120),
        "todosSeparacaoPernasVisivel": all(m["separacaoPernasVisivel"] for m in all_120),
        "todosMangaConectada": all(m["mangaConectadaTronco"] for m in all_120),
        "maxPixelsFlutuantes": max(m["pixelsFlutuantes"] for m in all_120),
        "totalCoresBorradas": sum(m["coresBorradasExtras"] for m in all_120),
        "totalBlurSemitransparente": sum(m["pixelsSemitransparentesBlur"] for m in all_120),
    }
    report = {
        "etapa": "24.10",
        "metodo": "Composicao real de segmentos PNG RGBA independentes por ancoras anatomicas + 9-slice inteiro (ZERO pintura sobre body_mask)",
        "totalSegmentosPngGerados": len(saved_files), "catalogoSegmentos": catalog,
        "experimento1_apenasVarianteBase": single_base_audit,
        "experimento2_hibrido3Variantes_resumo": resumo_3var,
        "experimento2_hibrido3Variantes_detalhes": hybrid_3var_audit,
        "folhasVisuais": [s1_rel, s2_rel, s3_rel]
    }
    rep_rel = "docs/assets_audit/relatorio_prototipo_real_roupas_etapa24_10.json"
    os.makedirs(os.path.join(proj_root, os.path.dirname(rep_rel)), exist_ok=True)
    with open(os.path.join(proj_root, rep_rel), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False); f.write("\n")
    return report

if __name__ == "__main__":
    print(run_real_clothing_prototype(sys.argv[1] if len(sys.argv) > 1 else ".")["experimento2_hibrido3Variantes_resumo"])
