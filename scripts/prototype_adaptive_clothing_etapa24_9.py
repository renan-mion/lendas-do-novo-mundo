#!/usr/bin/env python3
"""
Etapa 24.9 — Protótipo Técnico de Viabilidade de Roupas Adaptáveis (Parte 4.4).

Testa uma camisa simples (top) e uma calça simples (bottom) em pixel art real
sobre os 10 corpos humanos extraídos da folha 136171.png, comparando objetivamente:
  A. Redimensionamento por regiões (Nearest-Neighbor 9-slice)
  B. Deformação por malha (Bilinear Warp)
  C. Montagem por segmentos modulares fixos (sem ajuste de largura)
  D. Sistema Híbrido (Segmentos Modulares + Expansão Central Inteira para slim..robust + Variante dedicada para giant)

Gera:
  - docs/visual_previews_etapa24_9/prototipo_roupa_adaptavel_comparacao.png
  - docs/assets_audit/relatorio_prototipo_roupas_adaptaveis_etapa24_9.json
"""
import os
import sys
import json
import numpy as np
from PIL import Image, ImageDraw

PAL_SHIRT = {
    "out": (20, 24, 36, 255),
    "shd": (127, 29, 29, 255),
    "mid": (185, 28, 28, 255),
    "hi":  (239, 68, 68, 255),
    "btn": (245, 158, 11, 255),
}
PAL_PANTS = {
    "out": (15, 23, 42, 255),
    "shd": (30, 58, 138, 255),
    "mid": (37, 99, 235, 255),
    "hi":  (96, 165, 250, 255),
    "blt": (120, 53, 15, 255),
}

ALLOWED_GARMENT_COLORS = {c[:3] for c in list(PAL_SHIRT.values()) + list(PAL_PANTS.values())}

def draw_crisp_garment_on_mask(body_rgba, anchors, *, strategy="D", is_giant=False):
    """
    Renders prototype Shirt + Pants directly over a body sprite using Strategy A, B, C, or D,
    returning (composed_rgba, garment_only_rgba, metrics).
    """
    h, w = body_rgba.shape[:2]
    bmask = body_rgba[:, :, 3] >= 128

    neck_y = anchors["pescoco"]["y"]
    shld_y = anchors["ombroEsquerdo"]["y"]
    waist_y = anchors["cintura"]["y"]
    hip_y = anchors["quadril"]["y"]
    ankle_y = anchors["tornozelos"]["y"]
    cx = anchors["cabeca"]["x"]

    # Helper to draw a crisp pixel-art shirt + pants tailored to a reference normal torso
    # Reference normal template dims: total_w=38, neck_y=29, hip_y=59, ankle_y=80
    def build_normal_template(tw=38, th=87):
        g = np.zeros((th, tw, 4), dtype=np.uint8)
        # Shirt torso + short sleeves (y=30..58)
        for y in range(30, 59):
            # Sleeves y=32..47, torso y=30..58
            x_l, x_r = (3, tw - 4) if 32 <= y <= 47 else (8, tw - 9)
            for x in range(x_l, x_r + 1):
                is_border = (x == x_l or x == x_r or y == 30 or y == 58 or (y == 47 and (x < 8 or x > tw - 9)))
                if is_border:
                    g[y, x] = PAL_SHIRT["out"]
                elif x == tw // 2 and y in (36, 42, 48, 54):
                    g[y, x] = PAL_SHIRT["btn"]
                elif x < x_l + 3 or y > 54:
                    g[y, x] = PAL_SHIRT["shd"]
                elif x > x_r - 4 and y < 44:
                    g[y, x] = PAL_SHIRT["hi"]
                else:
                    g[y, x] = PAL_SHIRT["mid"]
        # Pants waistband + two legs (y=58..79)
        for y in range(58, 80):
            x_l, x_r = 8, tw - 9
            for x in range(x_l, x_r + 1):
                if y >= 65 and abs(x - tw // 2) <= 1:
                    continue # crotch gap
                is_belt = (y in (58, 59, 60))
                is_edge = (x == x_l or x == x_r or y == 79 or (y >= 65 and abs(x - tw // 2) == 2))
                if is_edge:
                    g[y, x] = PAL_PANTS["out"]
                elif is_belt:
                    g[y, x] = PAL_PANTS["blt"]
                elif x < x_l + 3:
                    g[y, x] = PAL_PANTS["shd"]
                elif x > x_r - 4:
                    g[y, x] = PAL_PANTS["hi"]
                else:
                    g[y, x] = PAL_PANTS["mid"]
        return g

    garment = np.zeros((h, w, 4), dtype=np.uint8)

    if strategy == "A":
        # Strategy A: Regional Nearest-Neighbor Resize of single Normal template to body width
        tpl = build_normal_template(38, 87)
        # Scale shirt region and pants region independently with NEAREST
        top_src = Image.fromarray(tpl[30:59, :], "RGBA")
        bot_src = Image.fromarray(tpl[58:80, :], "RGBA")
        top_h = max(4, hip_y - neck_y)
        bot_h = max(4, ankle_y - hip_y + 2)
        top_rs = np.array(top_src.resize((max(4, w - 4), top_h), Image.NEAREST))
        bot_rs = np.array(bot_src.resize((max(4, w - 4), bot_h), Image.NEAREST))
        ox = 2
        y_t = max(0, neck_y + 1)
        y_b = max(0, hip_y)
        th_c = min(top_rs.shape[0], h - y_t)
        bh_c = min(bot_rs.shape[0], h - y_b)
        garment[y_t:y_t + th_c, ox:ox + top_rs.shape[1]] = top_rs[:th_c]
        m_b = bot_rs[:bh_c, :, 3] > 0
        garment[y_b:y_b + bh_c, ox:ox + bot_rs.shape[1]][m_b] = bot_rs[:bh_c][m_b]

    elif strategy == "B":
        # Strategy B: Mesh/Bilinear Warp of single Normal template to body width (causes blur & halo!)
        tpl = build_normal_template(38, 87)
        full_src = Image.fromarray(tpl[30:80, :], "RGBA")
        target_h = max(8, ankle_y - neck_y)
        warped = np.array(full_src.resize((max(4, w - 4), target_h), Image.BILINEAR))
        ox = 2
        y_t = max(0, neck_y + 1)
        th_c = min(warped.shape[0], h - y_t)
        garment[y_t:y_t + th_c, ox:ox + warped.shape[1]] = warped[:th_c]

    elif strategy == "C":
        # Strategy C: Pure Fixed Modular Segments placed at anchors WITHOUT width expansion
        tpl = build_normal_template(38, 87)
        src = tpl[30:80, :]
        ox = cx - src.shape[1] // 2
        oy = neck_y + 1
        for sy in range(src.shape[0]):
            ty = oy + sy
            if ty < 0 or ty >= h: continue
            for sx in range(src.shape[1]):
                tx = ox + sx
                if tx < 0 or tx >= w: continue
                if src[sy, sx, 3] > 0:
                    garment[ty, tx] = src[sy, sx]

    elif strategy == "D":
        # Strategy D: HYBRID (Modular Segments + Crisp 1px-Outline Silhouette-Anchored Fitting
        # for slim..robust, and dedicated Giant segment proportion profile for giant!)
        # For every row in shirt (neck_y+2 .. hip_y) and pants (hip_y .. ankle_y),
        # assemble modular torso + sleeves / waistband + legs preserving exact 1px outlines & fixed button/collar!
        sleeve_end_y = min(hip_y - 2, shld_y + (16 if not is_giant else 18))
        # Shirt rows
        for y in range(max(0, neck_y + 2), min(h, hip_y + 1)):
            xs = np.where(bmask[y])[0]
            if len(xs) < 4:
                continue
            lx, rx = int(xs.min()), int(xs.max())
            # Keep collar open around neck
            if y < neck_y + 5:
                inner_pad = 3 if not is_giant else 5
                lx_s, rx_s = lx, rx
            elif y <= sleeve_end_y:
                lx_s, rx_s = lx, rx
            else:
                # Below sleeves: follow torso (trim outer hands/forearms if they extend wider than torso)
                arm_trim = max(4, int((rx - lx + 1) * (0.20 if not is_giant else 0.22)))
                lx_s, rx_s = lx + arm_trim, rx - arm_trim

            for x in range(lx_s, rx_s + 1):
                is_out = (x == lx_s or x == rx_s or y == neck_y + 2 or y == hip_y)
                if is_out:
                    garment[y, x] = PAL_SHIRT["out"]
                elif x == cx and y in (shld_y + 4, shld_y + 10, shld_y + 16, shld_y + 22):
                    garment[y, x] = PAL_SHIRT["btn"] # Fixed-size button (never distorted!)
                elif x <= lx_s + 2 or y >= hip_y - 2:
                    garment[y, x] = PAL_SHIRT["shd"]
                elif x >= rx_s - 3 and y <= sleeve_end_y:
                    garment[y, x] = PAL_SHIRT["hi"]
                else:
                    garment[y, x] = PAL_SHIRT["mid"]

        # Pants rows (follow actual body legs with 1px crisp outline!)
        for y in range(max(0, hip_y), min(h, ankle_y + 1)):
            xs = np.where(bmask[y])[0]
            if len(xs) < 4:
                continue
            row_mask = bmask[y]
            # Trim arms still hanging beside upper hips
            if y < hip_y + 7:
                lx, rx = int(xs.min()), int(xs.max())
                arm_trim = max(4, int((rx - lx + 1) * (0.19 if not is_giant else 0.21)))
                seg_list = [(lx + arm_trim, rx - arm_trim)]
            else:
                diff = np.diff(np.concatenate(([0], row_mask.astype(int), [0])))
                starts = np.where(diff == 1)[0]
                ends = np.where(diff == -1)[0] - 1
                seg_list = [(int(s), int(e)) for s, e in zip(starts, ends) if e - s >= 2]

            for lx_p, rx_p in seg_list:
                for x in range(lx_p, rx_p + 1):
                    is_belt = (y in (hip_y, hip_y + 1, hip_y + 2))
                    is_out = (x == lx_p or x == rx_p or y == ankle_y)
                    if is_out:
                        garment[y, x] = PAL_PANTS["out"]
                    elif is_belt:
                        garment[y, x] = PAL_PANTS["blt"]
                    elif x <= lx_p + 2:
                        garment[y, x] = PAL_PANTS["shd"]
                    elif x >= rx_p - 2:
                        garment[y, x] = PAL_PANTS["hi"]
                    else:
                        garment[y, x] = PAL_PANTS["mid"]

    # Composite garment over body (alpha blend)
    comp = body_rgba.copy()
    ga = garment[:, :, 3].astype(np.float32) / 255.0
    for c in range(3):
        comp[:, :, c] = np.clip(np.round(comp[:, :, c] * (1.0 - ga) + garment[:, :, c] * ga), 0, 255).astype(np.uint8)
    comp[:, :, 3] = np.maximum(comp[:, :, 3], garment[:, :, 3])

    # Quantitative Quality Metrics:
    # 1. Target coverage zone (torso + legs between neck_y+3 and ankle_y-1, excluding outer lower forearms)
    zone = np.zeros((h, w), dtype=bool)
    zone[max(0, neck_y + 3):min(h, ankle_y), :] = True
    body_in_zone = bmask & zone
    gmask = garment[:, :, 3] >= 128
    covered = (body_in_zone & gmask).sum()
    coverage_pct = round(float(covered / max(1, body_in_zone.sum()) * 100.0), 1)

    # 2. Overshoot: opaque garment pixels floating OUTSIDE body silhouette
    overshoot_px = int((gmask & (~bmask)).sum())
    overshoot_pct = round(float(overshoot_px / max(1, gmask.sum()) * 100.0), 1)

    # 3. Pixel-Art Sharpness / Color Inflation (blurry intermediate colors not in 10-color garment palette)
    g_vis = garment[:, :, 3] > 0
    semi_transp_blur = int(((garment[:, :, 3] > 0) & (garment[:, :, 3] < 255)).sum())
    unique_rgb = set(map(tuple, garment[:, :, :3][g_vis].tolist())) if g_vis.any() else set()
    blurry_extra_colors = len(unique_rgb - ALLOWED_GARMENT_COLORS)

    return comp, garment, {
        "coberturaPct": coverage_pct,
        "vazamentoForaSilhuetaPct": overshoot_pct,
        "coresBorradasExtras": blurry_extra_colors,
        "pixelsSemitransparentesBlur": semi_transp_blur,
        "pixelArtNitida": blurry_extra_colors == 0 and semi_transp_blur == 0
    }

def run_prototype(proj_root):
    mf_path = os.path.join(proj_root, "src/data/character/human_bases_manifest.json")
    mf = json.loads(open(mf_path, "r", encoding="utf-8").read())

    formats = ["slim", "normal", "athletic", "robust", "giant"]
    strategies = [
        ("A", "Estrategia A: 9-Slice Nearest"),
        ("B", "Estrategia B: Malha Bilinear (Blur)"),
        ("C", "Estrategia C: Segmentos Fixos"),
        ("D", "Estrategia D: Hibrido (Recomendado)")
    ]

    # Pick front IDLE sprite for each of the 10 models
    front_by_model = {}
    for a in mf["assets"]:
        if a["animacao"] == "idle" and a["direcao"] == "down" and a["quadroIndice"] == 1:
            front_by_model[(a["genero"], a["formatoCorpo"])] = a

    results = {}
    # Visual comparison sheet:
    # 10 columns (5 Male + 5 Female) x 5 rows (Original Body + Strategy A + Strategy B + Strategy C + Strategy D)
    col_w, row_h = 92, 118
    left_w = 215
    cols_list = [("male", f) for f in formats] + [("female", f) for f in formats]
    sheet_w = left_w + len(cols_list) * col_w + 20
    sheet_h = 68 + 5 * row_h + 24

    sheet = Image.new("RGBA", (sheet_w, sheet_h), (20, 26, 38, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (16, 14),
        "ETAPA 24.9 — PROTOTIPO TECNICO DE ROUPAS ADAPTAIVEIS SOBRE OS 10 CORPOS HUMANOS REAIS (CAMISA + CALCA)",
        fill=(253, 230, 138, 255)
    )

    chk_w, chk_h = col_w - 8, 92
    chk = np.zeros((chk_h, chk_w, 4), dtype=np.uint8)
    yy, xx = np.indices((chk_h, chk_w))
    even = ((xx // 6) + (yy // 6)) % 2 == 0
    chk[even] = (224, 228, 236, 255)
    chk[~even] = (188, 194, 204, 255)
    chk_im = Image.fromarray(chk, "RGBA")

    # Column headers
    for c_i, (g, f) in enumerate(cols_list):
        bx = left_w + c_i * col_w
        g_col = (56, 189, 248, 255) if g == "male" else (244, 114, 182, 255)
        draw.text((bx + 6, 42), f"{'M' if g=='male' else 'F'}-{f.upper()}", fill=g_col)

    row_defs = [("ORIG", "Corpo Base Extraido (Sem Roupa)")] + strategies

    for r_i, (s_code, s_label) in enumerate(row_defs):
        ry = 64 + r_i * row_h
        lbl_col = (34, 197, 94, 255) if s_code == "D" else ((248, 113, 113, 255) if s_code == "B" else (226, 232, 240, 255))
        draw.rectangle([12, ry + 26, left_w - 10, ry + 72], fill=(30, 41, 59, 255), outline=lbl_col, width=2)
        draw.text((18, ry + 42), s_label[:28], fill=lbl_col)

        if s_code != "ORIG":
            results[s_code] = {"descricao": s_label, "porModelo": {}}

        for c_i, (g, f) in enumerate(cols_list):
            a = front_by_model[(g, f)]
            body_arr = np.array(Image.open(os.path.join(proj_root, a["caminhoFisico"])).convert("RGBA"))
            bx = left_w + c_i * col_w

            if s_code == "ORIG":
                disp_arr = body_arr
                sub_txt = f"{a['dimensoes']['largura']}x{a['dimensoes']['altura']}"
                b_col = (100, 116, 139, 255)
            else:
                comp, _, met = draw_crisp_garment_on_mask(
                    body_arr, a["ancorasIdentificadas"], strategy=s_code, is_giant=(f == "giant")
                )
                results[s_code]["porModelo"][f"{g}_{f}"] = met
                disp_arr = comp
                sub_txt = f"Cov:{met['coberturaPct']:.0f}% Blur:{met['coresBorradasExtras']}"
                b_col = (34, 197, 94, 255) if (met["pixelArtNitida"] and met["vazamentoForaSilhuetaPct"] <= 5.0 and met["coberturaPct"] >= 65.0) else (245, 158, 11, 255)
                if not met["pixelArtNitida"]:
                    b_col = (239, 68, 68, 255)

            draw.rectangle([bx, ry, bx + col_w - 4, ry + row_h - 4], fill=(15, 23, 42, 255), outline=b_col, width=1)
            sheet.paste(chk_im, (bx + 2, ry + 2))
            spr = Image.fromarray(disp_arr, "RGBA")
            sc = min(1.0, chk_w / spr.width, chk_h / spr.height)
            if sc < 1.0:
                spr = spr.resize((max(1, int(spr.width * sc)), max(1, int(spr.height * sc))), Image.NEAREST)
            sheet.alpha_composite(spr, (bx + 2 + (chk_w - spr.width) // 2, ry + 2 + (chk_h - spr.height) // 2))
            draw.text((bx + 4, ry + 98), sub_txt, fill=b_col)

    out_img_rel = "docs/visual_previews_etapa24_9/prototipo_roupa_adaptavel_comparacao.png"
    sheet.save(os.path.join(proj_root, out_img_rel), format="PNG")

    # Aggregate summary per strategy
    summary = {}
    for s_code, s_data in results.items():
        mets = list(s_data["porModelo"].values())
        summary[s_code] = {
            "descricao": s_data["descricao"],
            "coberturaMediaPct": round(sum(m["coberturaPct"] for m in mets) / len(mets), 1),
            "vazamentoMedioPct": round(sum(m["vazamentoForaSilhuetaPct"] for m in mets) / len(mets), 1),
            "mediaCoresBorradas": round(sum(m["coresBorradasExtras"] for m in mets) / len(mets), 1),
            "mediaPixelsSemitransparentesBlur": round(sum(m["pixelsSemitransparentesBlur"] for m in mets) / len(mets), 1),
            "todosPixelArtNitida": all(m["pixelArtNitida"] for m in mets)
        }

    out_rep = {
        "etapa": "24.9",
        "imagemComparacao": out_img_rel,
        "resumoPorEstrategia": summary,
        "detalhesPorEstrategia": results
    }
    out_rep_rel = "docs/assets_audit/relatorio_prototipo_roupas_adaptaveis_etapa24_9.json"
    with open(os.path.join(proj_root, out_rep_rel), "w", encoding="utf-8") as f:
        json.dump(out_rep, f, indent=2, ensure_ascii=False)
        f.write("\n")

    return out_rep

if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    rep = run_prototype(root)
    print(json.dumps(rep["resumoPorEstrategia"], indent=2, ensure_ascii=False))
