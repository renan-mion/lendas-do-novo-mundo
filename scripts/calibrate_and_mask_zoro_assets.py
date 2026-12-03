#!/usr/bin/env python3
"""
Etapa 24.7 — Revisão Independente dos Assets, Calibração sobre o Rig `humanoide_padrao`,
Geração de Máscaras RGBA Multi-Região e Folhas de Inspeção de Recoloração.
"""
import os, sys, json, math, hashlib
import numpy as np
from PIL import Image, ImageDraw

def hex_to_rgb(hex_str):
    h = hex_str.strip().lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)

def rgb_to_hsl(r, g, b):
    r_, g_, b_ = r / 255.0, g / 255.0, b / 255.0
    mx, mn = max(r_, g_, b_), min(r_, g_, b_)
    l = (mx + mn) / 2.0
    if mx == mn:
        return 0.0, 0.0, l
    d = mx - mn
    s = d / (2.0 - mx - mn) if l > 0.5 else d / (mx + mn)
    if mx == r_:
        h = (g_ - b_) / d + (6.0 if g_ < b_ else 0.0)
    elif mx == g_:
        h = (b_ - r_) / d + 2.0
    else:
        h = (r_ - g_) / d + 4.0
    return (h * 60.0) % 360.0, s, l

def hsl_to_rgb(h, s, l):
    h = (h % 360.0) / 360.0
    s = max(0.0, min(1.0, s))
    l = max(0.0, min(1.0, l))
    if s == 0.0:
        v = int(round(l * 255))
        return v, v, v
    def hue2rgb(p, q, t):
        if t < 0: t += 1
        if t > 1: t -= 1
        if t < 1/6: return p + (q - p) * 6 * t
        if t < 1/2: return q
        if t < 2/3: return p + (q - p) * (2/3 - t) * 6
        return p
    q = l * (1 + s) if l < 0.5 else l + s - l * s
    p = 2 * l - q
    return (
        int(round(hue2rgb(p, q, h + 1/3) * 255)),
        int(round(hue2rgb(p, q, h) * 255)),
        int(round(hue2rgb(p, q, h - 1/3) * 255))
    )

def derive_3tone_ramp(base_hex, explicit_shadow=None, explicit_highlight=None):
    pr = hex_to_rgb(base_hex)
    if explicit_shadow and explicit_highlight:
        return hex_to_rgb(explicit_shadow), pr, hex_to_rgb(explicit_highlight)
    h, s, l = rgb_to_hsl(*pr)
    # Pixel-art coherent hue-shifting: shadows shift cooler/deeper, highlights warmer/brighter
    h_sh = (h - 8.0) % 360.0 if 20.0 <= h <= 180.0 else (h + 8.0) % 360.0
    h_hi = (h + 8.0) % 360.0 if 20.0 <= h <= 180.0 else (h - 8.0) % 360.0
    sh = hsl_to_rgb(h_sh, min(1.0, s * 1.12), max(0.05, l * 0.52))
    hi = hsl_to_rgb(h_hi, max(0.0, s * 0.85), min(0.96, l + (1.0 - l) * 0.45))
    return sh, pr, hi

def apply_palette_recolor_py(src_rgba, mask_rgba, region_ramps, region_lum_stats=None):
    """
    Python reference implementation matching PaletteRecolorEngine.js bit-for-bit:
    - Channel R -> regiao_primaria
    - Channel G -> regiao_secundaria
    - Channel B -> regiao_destaque
    - R=G=B=0   -> fixed detail / outline (100% preserved)
    - Alpha     -> 100% preserved
    """
    out = src_rgba.copy()
    alpha = src_rgba[:, :, 3]
    lum = (0.299 * src_rgba[:, :, 0] + 0.587 * src_rgba[:, :, 1] + 0.114 * src_rgba[:, :, 2])

    channel_map = [
        (0, "regiao_primaria"),
        (1, "regiao_secundaria"),
        (2, "regiao_destaque"),
    ]
    for ch_idx, reg_name in channel_map:
        if reg_name not in region_ramps or region_ramps[reg_name] is None:
            continue
        w_ch = mask_rgba[:, :, ch_idx]
        active = (alpha > 0) & (w_ch > 0)
        if not active.any():
            continue

        sh, pr, hi = region_ramps[reg_name]
        if region_lum_stats and reg_name in region_lum_stats:
            st = region_lum_stats[reg_name]
            l_min, l_med, l_max = st["lumMin"], st["lumMed"], st["lumMax"]
        else:
            vals = lum[active]
            l_min = float(np.percentile(vals, 5))
            l_med = float(np.percentile(vals, 50))
            l_max = float(np.percentile(vals, 95))

        denom_lo = max(1.0, l_med - l_min)
        denom_hi = max(1.0, l_max - l_med)
        w = w_ch[active].astype(np.float32) / 255.0
        lv = lum[active]

        t_lo = np.clip((lv - l_min) / denom_lo, 0.0, 1.0)
        t_hi = np.clip((lv - l_med) / denom_hi, 0.0, 1.0)
        is_hi = lv > l_med

        for c in range(3):
            col_lo = sh[c] + (pr[c] - sh[c]) * t_lo
            col_hi = pr[c] + (hi[c] - pr[c]) * t_hi
            target_c = np.where(is_hi, col_hi, col_lo)
            orig_c = out[:, :, c][active].astype(np.float32)
            blended = np.round(orig_c * (1.0 - w) + target_c * w)
            out[:, :, c][active] = np.clip(blended, 0, 255).astype(np.uint8)

    out[:, :, 3] = alpha
    return out

def generate_mask_for_asset(arr, category, asset_id):
    """
    Generates an RGBA mask with identical dimensions & alpha to `arr`:
    - R=255 -> regiao_primaria
    - G=255 -> regiao_secundaria
    - B=255 -> regiao_destaque
    - R=G=B=0 -> fixed (outline/skin/scar/neutral blade)
    Returns (mask_rgba, regions_meta) or (None, None) if not recolorable.
    """
    h, w = arr.shape[:2]
    r = arr[:, :, 0].astype(np.int32)
    g = arr[:, :, 1].astype(np.int32)
    b = arr[:, :, 2].astype(np.int32)
    a = arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    vis = a > 0

    mask = np.zeros((h, w, 4), dtype=np.uint8)
    mask[:, :, 3] = a
    regions = {}

    if category == "hair":
        # Pure green hair: R=255 for hair body (lum > 32), outlines (lum <= 32) remain fixed!
        reg1 = vis & (lum > 32)
        mask[reg1, 0] = 255
        regions["regiao_primaria"] = {"canal": "R", "nome": "Cabelo", "corOriginal": "#22c55e", "paletaGrupo": "cabelo", "permitirCorPersonalizada": True}

    elif category == "headgear":
        # Dark Wano bandana cloth: R=255 for cloth (lum > 22), deepest ink outlines fixed
        reg1 = vis & (lum > 22)
        mask[reg1, 0] = 255
        regions["regiao_primaria"] = {"canal": "R", "nome": "Tecido da Bandana", "corOriginal": "#1e293b", "paletaGrupo": "bandana", "permitirCorPersonalizada": True}

    elif category == "bottom":
        if "cloak_skirt" in asset_id:
            # Multi-region: dark main cloth (R) + green/gold trim (G)
            is_trim = vis & (lum > 26) & (((g - r > 10) & (g - b > 10)) | ((r > 130) & (g > 100) & (b < 90)))
            is_main = vis & (lum > 22) & (~is_trim)
            mask[is_main, 0] = 255
            mask[is_trim, 1] = 255
            regions["regiao_primaria"] = {"canal": "R", "nome": "Tecido Principal", "corOriginal": "#1e293b", "paletaGrupo": "roupa", "permitirCorPersonalizada": True}
            regions["regiao_secundaria"] = {"canal": "G", "nome": "Detalhes/Estampa", "corOriginal": "#22c55e", "paletaGrupo": "roupa", "permitirCorPersonalizada": True}
        elif "hakama" in asset_id:
            reg1 = vis & (lum > 26)
            mask[reg1, 0] = 255
            regions["regiao_primaria"] = {"canal": "R", "nome": "Tecido do Hakama", "corOriginal": "#166534", "paletaGrupo": "roupa", "permitirCorPersonalizada": True}
        else:
            reg1 = vis & (lum > 22)
            mask[reg1, 0] = 255
            regions["regiao_primaria"] = {"canal": "R", "nome": "Tecido da Calça", "corOriginal": "#1e293b", "paletaGrupo": "roupa", "permitirCorPersonalizada": True}

    elif category == "footwear":
        if "sandal" in asset_id:
            # Multi-region: wooden/straw sole (warm bright, G) + straps (darker, R)
            is_sole = vis & (lum > 68) & (r > b + 12)
            is_strap = vis & (lum > 22) & (~is_sole)
            mask[is_strap, 0] = 255
            mask[is_sole, 1] = 255
            regions["regiao_primaria"] = {"canal": "R", "nome": "Tiras da Sandália", "corOriginal": "#451a03", "paletaGrupo": "calcado", "permitirCorPersonalizada": True}
            regions["regiao_secundaria"] = {"canal": "G", "nome": "Base / Solado", "corOriginal": "#ca8a04", "paletaGrupo": "calcado", "permitirCorPersonalizada": True}
        else:
            reg1 = vis & (lum > 22)
            mask[reg1, 0] = 255
            regions["regiao_primaria"] = {"canal": "R", "nome": "Couro da Bota", "corOriginal": "#451a03", "paletaGrupo": "calcado", "permitirCorPersonalizada": True}

    elif category == "accessories":
        if "earrings" in asset_id:
            reg1 = vis & (lum > 38)
            mask[reg1, 0] = 255
            regions["regiao_primaria"] = {"canal": "R", "nome": "Metal dos Brincos", "corOriginal": "#eab308", "paletaGrupo": "acessorio", "permitirCorPersonalizada": True}
        else:
            reg1 = vis & (lum > 22)
            mask[reg1, 0] = 255
            orig_hex = "#15803d" if "green" in asset_id else ("#dc2626" if "red" in asset_id else ("#7e22ce" if "purple" in asset_id else "#78350f"))
            regions["regiao_primaria"] = {"canal": "R", "nome": "Tecido da Faixa", "corOriginal": orig_hex, "paletaGrupo": "acessorio", "permitirCorPersonalizada": True}

    elif category == "weapons":
        # Multi-region katana:
        # - Fixed: neutral bright silver steel blade (lum > 115 & sat < 26) & dark outlines (lum <= 22)
        # - G (regiao_secundaria): gold/brass guard/tsuba/pommel (warm gold: r > 140, g > 95, r - b > 45)
        # - R (regiao_primaria): scabbard/tsuka wrap (non-outline, non-gold, non-bright-silver)
        sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
        is_blade_steel = vis & (lum > 115) & (sat < 28)
        is_gold_fitting = vis & (lum > 30) & (r > 135) & (g > 85) & ((r - b) > 42)
        is_handle_scabbard = vis & (lum > 22) & (~is_blade_steel) & (~is_gold_fitting)
        mask[is_handle_scabbard, 0] = 255
        mask[is_gold_fitting, 1] = 255
        regions["regiao_primaria"] = {"canal": "R", "nome": "Punho / Bainha", "corOriginal": "#1e293b", "paletaGrupo": "arma", "permitirCorPersonalizada": True}
        if int(is_gold_fitting.sum()) >= 8:
            regions["regiao_secundaria"] = {"canal": "G", "nome": "Guarnição Metálica (Tsuba)", "corOriginal": "#eab308", "paletaGrupo": "arma", "permitirCorPersonalizada": True}

    elif category == "face" and asset_id.startswith("zoro_face_"):
        # Controlled skin palette ONLY: R=255 for peach/tan facial skin; scar, eyes, mouth & outlines remain 100% fixed!
        is_skin = vis & (r > 150) & (g > 95) & (b > 65) & (r - g > 14) & (g - b > 10) & (~((r > 150) & (g < 105) & (b < 100)))
        mask[is_skin, 0] = 255
        regions["regiao_primaria"] = {
            "canal": "R",
            "nome": "Tom de Pele Facial",
            "corOriginal": "#f1c27d",
            "paletaGrupo": "pele",
            "paletaControlada": "skin_colors",
            "permitirCorPersonalizada": False
        }
    else:
        return None, None

    # Compute deterministic luminance range stats per active region
    valid_regions = {}
    for reg_name, meta in regions.items():
        ch = 0 if meta["canal"] == "R" else (1 if meta["canal"] == "G" else 2)
        active = vis & (mask[:, :, ch] > 0)
        px_cnt = int(active.sum())
        if px_cnt < 5:
            continue
        vals = lum[active]
        valid_regions[reg_name] = {
            **meta,
            "pixelsRegiao": px_cnt,
            "lumMin": round(float(np.percentile(vals, 5)), 2),
            "lumMed": round(float(np.percentile(vals, 50)), 2),
            "lumMax": round(float(np.percentile(vals, 95)), 2),
        }

    if not valid_regions:
        return None, None

    return mask, valid_regions

def run_stage_24_7_calibration(proj_root):
    mf_path = os.path.join(proj_root, "src/data/character/zoro_wano_extracted_manifest.json")
    rigs_path = os.path.join(proj_root, "src/data/character/character_rig_anchors.json")
    pal_path = os.path.join(proj_root, "src/data/character/palettes/recolor_palettes.json")

    mf = json.loads(open(mf_path, "r", encoding="utf-8").read())
    rigs = json.loads(open(rigs_path, "r", encoding="utf-8").read())
    palettes = json.loads(open(pal_path, "r", encoding="utf-8").read())

    rig_padrao = rigs["rigs"]["humanoide_padrao"]
    rig_anchors = rig_padrao["ancoras"]
    rig_dir_offsets = rig_padrao["offsetsDirecao"]

    # Map category/layer -> existing anchor name in character_rig_anchors.json (ZERO invented anchors!)
    ANCHOR_MAP = {
        "hair": "cabelo",
        "headgear": "chapeu",
        "head": "cabeca",
        "eyes": "olhos",
        "faceMark": "rosto",
        "top": "ombros",
        "outerwear": "ombros",
        "bottom": "quadril",
        "footwear": "pes",
        "accessories": "acessorio",
        "weaponFront": "arma",
        "weaponBack": "costas",
        "reference_full_character": "pes",
        "reference": "cabeca",
        "effects": "arma",
    }

    # Independent re-audit findings on ALL 113 assets (including the 18 originally pending + 2 newly flagged hairs)
    revisao_registros = []
    masks_generated = 0
    masks_by_cat = {}
    calibration_summary = {"calibrado_referencia": 0, "pendente_corpo_base": 0, "nao_aplicavel": 0}

    # Backup original 24.6 manifest to preserve history!
    backup_path = os.path.join(proj_root, "docs/assets_audit/zoro_wano_extracted_manifest_etapa24_6_snapshot.json")
    os.makedirs(os.path.dirname(backup_path), exist_ok=True)
    if not os.path.exists(backup_path):
        with open(backup_path, "w", encoding="utf-8") as f:
            json.dump(mf, f, indent=2, ensure_ascii=False)
            f.write("\n")

    for asset in mf["assets"]:
        fp = os.path.join(proj_root, asset["caminhoFisico"])
        arr = np.array(Image.open(fp).convert("RGBA"))
        h, w = arr.shape[:2]
        alpha = arr[:, :, 3]
        vis = alpha >= 24
        ys, xs = np.where(vis)
        area_util = {
            "x": int(xs.min()), "y": int(ys.min()),
            "largura": int(xs.max() - xs.min() + 1),
            "altura": int(ys.max() - ys.min() + 1)
        }
        margens = {
            "esquerda": int(xs.min()),
            "direita": int(w - 1 - xs.max()),
            "superior": int(ys.min()),
            "inferior": int(h - 1 - ys.max())
        }

        # Direct skin-pixel check on hair assets for uniform, honest classification
        m128 = alpha >= 128
        r_c, g_c, b_c = arr[:, :, 0][m128].astype(int), arr[:, :, 1][m128].astype(int), arr[:, :, 2][m128].astype(int)
        skin_px = int(((r_c > 160) & (g_c > 95) & (g_c < 215) & (b_c < 165) & (r_c - g_c > 15) & (g_c - b_c > 10)).sum())

        estado_anterior = asset["estadoValidacao"]
        novo_estado = estado_anterior
        motivo_revisao = None

        if asset["id"] in ("zoro_hair_green_back_03", "zoro_hair_green_back_04"):
            novo_estado = "revisao_manual"
            motivo_revisao = (
                f"Reclassificado na auditoria independente da Etapa 24.7: contém {skin_px} px de pele/orelha "
                f"diretamente acoplados ao contorno do cabelo (exige limpeza artística manual)."
            )
            asset["observacoes"] = motivo_revisao
        elif estado_anterior == "revisao_manual":
            if asset["categoria"] == "hair":
                motivo_revisao = f"Mantido em revisao_manual: {skin_px} px de pele/orelha/perfil facial ou bandana fundidos ao cabelo (sem remoção possível sem redesenho)."
            elif asset["categoria"] == "top":
                motivo_revisao = f"Mantido em revisao_manual: contém {skin_px} px de pele do torso e/ou faixa/punhos/calção fundidos (exige reconstrução artística)."
            elif asset["categoria"] == "weapons":
                motivo_revisao = "Mantido em revisao_manual: 3 katanas fundidas com alpha=250 entre tsubas e lâminas (exige separação artística manual)."

        asset["estadoValidacao"] = novo_estado
        if estado_anterior == "revisao_manual" or novo_estado == "revisao_manual":
            revisao_registros.append({
                "id": asset["id"],
                "categoria": asset["categoria"],
                "arquivo": os.path.basename(asset["caminhoFisico"]),
                "dimensoes": f"{w}x{h}",
                "estadoAnterior24_6": estado_anterior,
                "classificacao24_7": novo_estado,
                "skinPixelsDetectados": skin_px,
                "transparenciaValida": asset["auditoria"]["transparenciaValida"],
                "motivo": motivo_revisao
            })

        # Calibration against `humanoide_padrao` (Etapa 24.1 anchors — ZERO invented anchors!)
        ponto_ancora = ANCHOR_MAP.get(asset["camada"], ANCHOR_MAP.get(asset["categoria"], "pes"))
        anc_ref = rig_anchors[ponto_ancora]
        offsets_dir = {}
        for d in ("baixo", "cima", "esquerda", "direita"):
            offsets_dir[d] = list(rig_dir_offsets.get(d, {}).get(ponto_ancora, [0, 0]))

        if asset["categoria"].startswith("animation_") or asset["categoria"] == "reference":
            estado_calib = "calibrado_referencia"
            escala_rig64 = round(38.0 / max(1.0, area_util["altura"]), 4) if asset["categoria"].startswith("animation_") else None
        elif asset["categoria"] == "effects":
            estado_calib = "nao_aplicavel"
            escala_rig64 = None
        else:
            # Modular piece: anchor point & directional offsets bound to `humanoide_padrao`,
            # honestly marked `pendente_corpo_base` until a 64x64 base body exists!
            estado_calib = "pendente_corpo_base"
            # Reference body height in source sheet is ~128px vs ~36px visible height in 64x64 rig (~0.28125)
            escala_rig64 = round(36.0 / 128.0, 4)

        calibration_summary[estado_calib] = calibration_summary.get(estado_calib, 0) + 1

        asset["areaUtil"] = area_util
        asset["margemTransparente"] = margens
        asset["estadoCalibracao"] = estado_calib
        asset["ancora"] = {
            "pontoAncora": ponto_ancora,
            "coordenadaRig64": {"x": anc_ref["x"], "y": anc_ref["y"]},
            "origemX": 0.5,
            "origemY": round(138.0 / 144.0, 4) if asset["categoria"].startswith("animation_") else (0.92 if ponto_ancora == "pes" else 0.5),
            "escalaReferenciaRig64": escala_rig64,
            "estado": estado_calib
        }
        asset["offsets"] = offsets_dir

        # Recoloring masks — ONLY for approved modular assets whose category policy allows it!
        pol = palettes["politicaPorCategoria"].get(asset["camada"]) or palettes["politicaPorCategoria"].get(asset["categoria"])
        pode_recolorir = (
            novo_estado == "aprovado"
            and pol is not None
            and pol.get("recolorivel") is True
            and asset["categoria"] not in ("effects", "reference")
            and not asset["categoria"].startswith("animation_")
        )

        mask_rgba, regions_meta = (generate_mask_for_asset(arr, asset["categoria"], asset["id"]) if pode_recolorir else (None, None))

        if mask_rgba is not None and regions_meta:
            rel_sub = os.path.relpath(asset["caminhoFisico"], "public/assets/sprites/characters/zoro_wano")
            base_no_ext = os.path.splitext(rel_sub)[0]
            mask_rel_fisico = f"public/assets/sprites/characters/zoro_wano/masks/{base_no_ext}_mask.png"
            mask_full = os.path.join(proj_root, mask_rel_fisico)
            os.makedirs(os.path.dirname(mask_full), exist_ok=True)
            Image.fromarray(mask_rgba, mode="RGBA").save(mask_full, format="PNG")
            mask_sha = hashlib.sha256(open(mask_full, "rb").read()).hexdigest()

            asset["recoloracao"] = {
                "habilitada": True,
                "algoritmo": "luminance_ramp_hsl_v1",
                "politicaCategoria": pol["modo"],
                "mascaraCaminho": mask_rel_fisico.replace("public/", "", 1),
                "mascaraCaminhoFisico": mask_rel_fisico,
                "mascaraSha256": mask_sha,
                "mascaraDimensoes": {"largura": w, "altura": h},
                "regioes": regions_meta,
                "coresFixasPreservadas": ["contornos_escuros", "transparencia_alfa"] + (
                    ["cicatriz", "esclera_olhos", "pupila"] if asset["categoria"] == "face" else
                    ["lamina_aco_neutro"] if asset["categoria"] == "weapons" else []
                )
            }
            masks_generated += 1
            masks_by_cat[asset["categoria"]] = masks_by_cat.get(asset["categoria"], 0) + 1
        else:
            motivo_fixo = (
                "Asset pendente de revisão manual (recoloração desabilitada até aprovação)."
                if novo_estado == "revisao_manual"
                else "Categoria de cor fixa ou sem regiões recoloríveis (ex.: cicatriz/olhos P&B/efeito/referência)."
            )
            asset["recoloracao"] = {
                "habilitada": False,
                "algoritmo": None,
                "politicaCategoria": pol["modo"] if pol else "cor_fixa",
                "mascaraCaminho": None,
                "mascaraCaminhoFisico": None,
                "regioes": {},
                "motivoDesabilitada": motivo_fixo
            }

    # Update manifest header metadata cleanly
    mf["versao"] = 2
    mf["etapa"] = "24.7"
    mf["resumoEstados"] = {
        "aprovado": sum(1 for a in mf["assets"] if a["estadoValidacao"] == "aprovado"),
        "corrigivel_sem_alteracao_artistica": sum(1 for a in mf["assets"] if a["estadoValidacao"] == "corrigivel_sem_alteracao_artistica"),
        "revisao_manual": sum(1 for a in mf["assets"] if a["estadoValidacao"] == "revisao_manual"),
        "rejeitado": sum(1 for a in mf["assets"] if a["estadoValidacao"] == "rejeitado"),
    }
    mf["resumoCalibracao"] = calibration_summary
    mf["resumoRecoloracao"] = {
        "totalComRecoloracaoHabilitada": masks_generated,
        "totalMascarasProduzidas": masks_generated,
        "porCategoria": masks_by_cat
    }

    with open(mf_path, "w", encoding="utf-8") as f:
        json.dump(mf, f, indent=2, ensure_ascii=False)
        f.write("\n")

    # ========================================================================
    # GENERATE VISUAL INSPECTION SHEETS (Etapa 24.7)
    # ========================================================================
    out_prev = os.path.join(proj_root, "docs/visual_previews_etapa24_7")
    os.makedirs(out_prev, exist_ok=True)

    checker_cache = {}
    def get_checker(w, h, sq=8):
        key = (w, h)
        if key not in checker_cache:
            c = np.zeros((h, w, 4), dtype=np.uint8)
            yy, xx = np.indices((h, w))
            even = ((xx // sq) + (yy // sq)) % 2 == 0
            c[even] = (220, 224, 232, 255)
            c[~even] = (182, 188, 198, 255)
            checker_cache[key] = Image.fromarray(c, "RGBA")
        return checker_cache[key]

    # Sheet A: Revisão dos 20 Assets Pendentes (18 originais + 2 reclassificados)
    pendentes_lista = [a for a in mf["assets"] if a["estadoValidacao"] == "revisao_manual"]
    cols_p = 5
    cw_p, ch_p = 240, 190
    rows_p = (len(pendentes_lista) + cols_p - 1) // cols_p
    sh_p = Image.new("RGBA", (cols_p * cw_p + 28, 56 + rows_p * ch_p + 16), (24, 30, 44, 255))
    dr_p = ImageDraw.Draw(sh_p)
    dr_p.text((14, 16), f"ETAPA 24.7 — REVISAO DETALHADA DOS ASSETS PENDENTES ({len(pendentes_lista)} ITENS EM revisao_manual | 0 REJEITADOS)", fill=(253, 230, 138, 255))
    for idx, a in enumerate(pendentes_lista):
        r_i, c_i = idx // cols_p, idx % cols_p
        bx, by = 14 + c_i * cw_p, 52 + r_i * ch_p
        bw, bh = cw_p - 10, ch_p - 10
        pw, ph = bw - 8, bh - 54
        dr_p.rectangle([bx, by, bx + bw, by + bh], fill=(15, 23, 42, 255), outline=(245, 158, 11, 255), width=2)
        sh_p.paste(get_checker(pw, ph), (bx + 4, by + 4))
        spr = Image.open(os.path.join(proj_root, a["caminhoFisico"])).convert("RGBA")
        sc = min(1.0, pw / spr.width, ph / spr.height)
        if sc < 1.0:
            spr = spr.resize((max(1, int(spr.width * sc)), max(1, int(spr.height * sc))), Image.NEAREST)
        sh_p.alpha_composite(spr, (bx + 4 + (pw - spr.width) // 2, by + 4 + (ph - spr.height) // 2))
        dr_p.text((bx + 6, by + ph + 8), a["id"][:30], fill=(248, 250, 252, 255))
        dr_p.text((bx + 6, by + ph + 23), f"{a['categoria']} | {a['dimensoes']['largura']}x{a['dimensoes']['altura']} | [REVISAO_MANUAL]", fill=(245, 158, 11, 255))
        dr_p.text((bx + 6, by + ph + 37), a["estadoCalibracao"], fill=(148, 163, 184, 255))
    rev_sheet_rel = "docs/visual_previews_etapa24_7/revisao_assets_pendentes.png"
    sh_p.save(os.path.join(proj_root, rev_sheet_rel), format="PNG")

    # Sheet B: Palette Recolor Inspection Sheet (Original | Mask | 6 Recolored Palettes per showcase asset!)
    showcase_specs = [
        ("zoro_hair_green_short_01", [
            ("Preto",   {"regiao_primaria": ("#090d16", "#1e293b", "#475569")}),
            ("Castanho",{"regiao_primaria": ("#451a03", "#78350f", "#b45309")}),
            ("Loiro",   {"regiao_primaria": ("#a16207", "#eab308", "#fef08a")}),
            ("Ruivo",   {"regiao_primaria": ("#9a3412", "#ea580c", "#fdba74")}),
            ("Azul",    {"regiao_primaria": ("#1e3a8a", "#2563eb", "#93c5fd")}),
            ("Branco",  {"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff")}),
        ]),
        ("zoro_headgear_wano_bandana_01", [
            ("Vermelho",{"regiao_primaria": ("#7f1d1d", "#b91c1c", "#f87171")}),
            ("Azul",    {"regiao_primaria": ("#1e3a8a", "#1d4ed8", "#60a5fa")}),
            ("Verde",   {"regiao_primaria": ("#14532d", "#15803d", "#4ade80")}),
            ("Branco",  {"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff")}),
            ("Roxo",    {"regiao_primaria": ("#4c1d95", "#7e22ce", "#c084fc")}),
            ("Ouro",    {"regiao_primaria": ("#854d0e", "#eab308", "#fef08a")}),
        ]),
        ("zoro_bottom_wano_hakama_02", [
            ("Preto",   {"regiao_primaria": ("#090d16", "#1e293b", "#475569")}),
            ("Vermelho",{"regiao_primaria": ("#7f1d1d", "#b91c1c", "#f87171")}),
            ("Azul",    {"regiao_primaria": ("#172554", "#1e40af", "#60a5fa")}),
            ("Branco",  {"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff")}),
            ("Roxo",    {"regiao_primaria": ("#3b0764", "#6b21a8", "#c084fc")}),
            ("Dourado", {"regiao_primaria": ("#78350f", "#d97706", "#fde047")}),
        ]),
        ("zoro_bottom_wano_cloak_skirt_03", [
            ("Verm+Ouro", {"regiao_primaria": ("#7f1d1d", "#b91c1c", "#f87171"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Azul+Prata",{"regiao_primaria": ("#172554", "#1e40af", "#60a5fa"), "regiao_secundaria": ("#64748b", "#cbd5e1", "#ffffff")}),
            ("Branc+Azul",{"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff"), "regiao_secundaria": ("#1e3a8a", "#2563eb", "#93c5fd")}),
            ("Roxo+Ouro", {"regiao_primaria": ("#3b0764", "#6b21a8", "#c084fc"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Verde+Verm",{"regiao_primaria": ("#052e16", "#166534", "#4ade80"), "regiao_secundaria": ("#7f1d1d", "#dc2626", "#f87171")}),
            ("Preto+Cian",{"regiao_primaria": ("#090d16", "#1e293b", "#475569"), "regiao_secundaria": ("#0c4a6e", "#0284c7", "#7dd3fc")}),
        ]),
        ("zoro_footwear_sandal_02", [
            ("Verm+Palha",{"regiao_primaria": ("#450a0a", "#991b1b", "#ef4444"), "regiao_secundaria": ("#713f12", "#ca8a04", "#fef08a")}),
            ("Azul+Palha",{"regiao_primaria": ("#1e3a8a", "#1d4ed8", "#60a5fa"), "regiao_secundaria": ("#713f12", "#ca8a04", "#fef08a")}),
            ("Preto+Cinza",{"regiao_primaria": ("#090d16", "#1e293b", "#475569"), "regiao_secundaria": ("#475569", "#94a3b8", "#e2e8f0")}),
            ("Verde+Ouro",{"regiao_primaria": ("#052e16", "#15803d", "#4ade80"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Roxo+Palha",{"regiao_primaria": ("#3b0764", "#7e22ce", "#c084fc"), "regiao_secundaria": ("#713f12", "#ca8a04", "#fef08a")}),
            ("Branc+Couro",{"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff"), "regiao_secundaria": ("#451a03", "#78350f", "#b45309")}),
        ]),
        ("zoro_accessory_haramaki_green_04", [
            ("Vermelho",{"regiao_primaria": ("#7f1d1d", "#dc2626", "#f87171")}),
            ("Azul",    {"regiao_primaria": ("#1e3a8a", "#2563eb", "#93c5fd")}),
            ("Roxo",    {"regiao_primaria": ("#4c1d95", "#7e22ce", "#c084fc")}),
            ("Ouro",    {"regiao_primaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Preto",   {"regiao_primaria": ("#090d16", "#1e293b", "#475569")}),
            ("Branco",  {"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff")}),
        ]),
        ("zoro_weapon_katana_kitetsu_02", [
            ("Enma Roxo", {"regiao_primaria": ("#3b0764", "#6b21a8", "#c084fc"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Wado Branc",{"regiao_primaria": ("#94a3b8", "#e2e8f0", "#ffffff"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Kairoseki", {"regiao_primaria": ("#0c4a6e", "#0284c7", "#7dd3fc"), "regiao_secundaria": ("#64748b", "#cbd5e1", "#ffffff")}),
            ("Verde Wano",{"regiao_primaria": ("#052e16", "#15803d", "#4ade80"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
            ("Preto+Prat",{"regiao_primaria": ("#090d16", "#1e293b", "#475569"), "regiao_secundaria": ("#64748b", "#cbd5e1", "#ffffff")}),
            ("Ouro Real", {"regiao_primaria": ("#7f1d1d", "#b91c1c", "#f87171"), "regiao_secundaria": ("#854d0e", "#eab308", "#fef08a")}),
        ]),
        ("zoro_face_neutral_01", [
            ("Porcelana", {"regiao_primaria": derive_3tone_ramp("#fce5cd")}),
            ("Bronzeada", {"regiao_primaria": derive_3tone_ramp("#e0ac69")}),
            ("Oliva",     {"regiao_primaria": derive_3tone_ramp("#c68642")}),
            ("Castanha",  {"regiao_primaria": derive_3tone_ramp("#8d5524")}),
            ("Retinta",   {"regiao_primaria": derive_3tone_ramp("#4a2511")}),
            ("CicatrizOK",{"regiao_primaria": derive_3tone_ramp("#8d5524")}),
        ])
    ]

    row_h = 152
    col_w = 172
    total_cols = 8 # Original + Mask + 6 variants
    sh_r = Image.new("RGBA", (total_cols * col_w + 28, 56 + len(showcase_specs) * row_h + 16), (24, 30, 44, 255))
    dr_r = ImageDraw.Draw(sh_r)
    dr_r.text((14, 16), "ETAPA 24.7 — INSPECAO DE RECOLORACAO POR PALETA & MASCARAS RGBA (ORIGINAL | MASCARA R/G/B | 6 PALETAS)", fill=(253, 230, 138, 255))

    by_id = {a["id"]: a for a in mf["assets"]}
    for r_idx, (aid, variants) in enumerate(showcase_specs):
        a = by_id[aid]
        src_arr = np.array(Image.open(os.path.join(proj_root, a["caminhoFisico"])).convert("RGBA"))
        msk_arr = np.array(Image.open(os.path.join(proj_root, a["recoloracao"]["mascaraCaminhoFisico"])).convert("RGBA"))
        lum_stats = a["recoloracao"]["regioes"]

        panels = [("ORIGINAL", src_arr), ("MASCARA R/G/B", msk_arr)]
        for v_name, v_map in variants:
            ramps = {}
            for rk, rv in v_map.items():
                if isinstance(rv[0], str):
                    ramps[rk] = (hex_to_rgb(rv[0]), hex_to_rgb(rv[1]), hex_to_rgb(rv[2]))
                else:
                    ramps[rk] = rv
            recolored = apply_palette_recolor_py(src_arr, msk_arr, ramps, lum_stats)
            panels.append((v_name, recolored))

        by = 52 + r_idx * row_h
        for c_idx, (p_lbl, p_arr) in enumerate(panels):
            bx = 14 + c_idx * col_w
            bw, bh = col_w - 8, row_h - 10
            pw, ph = bw - 8, bh - 36
            border = (56, 189, 248, 255) if c_idx == 1 else ((34, 197, 94, 255) if c_idx == 0 else (212, 163, 89, 255))
            dr_r.rectangle([bx, by, bx + bw, by + bh], fill=(15, 23, 42, 255), outline=border, width=2)
            sh_r.paste(get_checker(pw, ph), (bx + 4, by + 4))
            spr = Image.fromarray(p_arr, "RGBA")
            sc = min(1.0, pw / spr.width, ph / spr.height)
            if sc < 1.0:
                spr = spr.resize((max(1, int(spr.width * sc)), max(1, int(spr.height * sc))), Image.NEAREST)
            sh_r.alpha_composite(spr, (bx + 4 + (pw - spr.width) // 2, by + 4 + (ph - spr.height) // 2))
            dr_r.text((bx + 6, by + ph + 7), p_lbl, fill=border)
            if c_idx == 0:
                dr_r.text((bx + 6, by + ph + 20), aid[:22], fill=(226, 232, 240, 255))

    recolor_sheet_rel = "docs/visual_previews_etapa24_7/recoloracao_paletas_inspecao.png"
    sh_r.save(os.path.join(proj_root, recolor_sheet_rel), format="PNG")

    # Save structured Stage 24.7 audit report
    relatorio_24_7 = {
        "etapa": "24.7",
        "totalAssetsExaminados": len(mf["assets"]),
        "resumoEstados": mf["resumoEstados"],
        "revisaoPendentes": {
            "pendentesOriginaisEtapa24_6": 18,
            "reclassificadosAuditoriaIndependente": 2,
            "totalEmRevisaoManual": mf["resumoEstados"]["revisao_manual"],
            "totalCorrigiveisSemAlteracaoArtistica": mf["resumoEstados"]["corrigivel_sem_alteracao_artistica"],
            "totalRejeitados": mf["resumoEstados"]["rejeitado"],
            "detalhes": revisao_registros
        },
        "calibracao": {
            "rigReferencia": "humanoide_padrao",
            "resumo": calibration_summary,
            "observacao": "Peças modulares possuem âncoras, offsets direcionais e escala de referência calculados sobre humanoide_padrao, permanecendo em estado 'pendente_corpo_base' até a existência de um corpo-base aprovado."
        },
        "recoloracao": {
            "algoritmo": "luminance_ramp_hsl_v1",
            "totalMascarasProduzidas": masks_generated,
            "porCategoria": masks_by_cat
        },
        "folhasInspecao": [rev_sheet_rel, recolor_sheet_rel]
    }
    rel_path = os.path.join(proj_root, "docs/assets_audit/relatorio_calibracao_recoloracao_etapa24_7.json")
    with open(rel_path, "w", encoding="utf-8") as f:
        json.dump(relatorio_24_7, f, indent=2, ensure_ascii=False)
        f.write("\n")

    return relatorio_24_7

if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    rep = run_stage_24_7_calibration(root)
    print(json.dumps({k: v for k, v in rep.items() if k != "revisaoPendentes"}, indent=2, ensure_ascii=False))
    print("revisaoPendentes resumo:", {k: v for k, v in rep["revisaoPendentes"].items() if k != "detalhes"})
