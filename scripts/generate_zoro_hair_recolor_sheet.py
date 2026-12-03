#!/usr/bin/env python3
"""
Etapa 24.8 — Gera folha comparativa REAL de recoloração dos cabelos aprovados do Zoro Wano
utilizando exclusivamente os PNGs e máscaras RGBA reais da Etapa 24.6/24.7.
"""
import os, sys, json, importlib.util
import numpy as np
from PIL import Image, ImageDraw

def gerar_folha_comparativa_cabelos(proj_root):
    calib_path = os.path.join(proj_root, "scripts/calibrate_and_mask_zoro_assets.py")
    spec = importlib.util.spec_from_file_location("calib_24_7", calib_path)
    cmod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cmod)

    mf = json.loads(open(os.path.join(proj_root, "src/data/character/zoro_wano_extracted_manifest.json"), "r", encoding="utf-8").read())
    pal_doc = json.loads(open(os.path.join(proj_root, "src/data/character/palettes/recolor_palettes.json"), "r", encoding="utf-8").read())

    cabelos_aprovados = [
        a for a in mf["assets"]
        if a["categoria"] == "hair" and a["estadoValidacao"] == "aprovado" and a.get("recoloracao", {}).get("habilitada")
    ][:6]

    cores_demo = [
        ("Preto",    "cabelo_preto"),
        ("Castanho", "cabelo_castanho"),
        ("Loiro",    "cabelo_loiro"),
        ("Ruivo",    "cabelo_ruivo"),
        ("Vermelho", "cabelo_vermelho"),
        ("Azul",     "cabelo_azul"),
        ("Branco",   "cabelo_branco"),
    ]
    pal_by_id = {p["id"]: p for p in pal_doc["paletas"]["cabelo"]}

    cols = 2 + len(cores_demo)  # Original + Mask + 7 variations = 8 color versions total!
    col_w, row_h = 148, 148
    out_w = cols * col_w + 28
    out_h = 56 + len(cabelos_aprovados) * row_h + 16

    sheet = Image.new("RGBA", (out_w, out_h), (24, 30, 44, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (14, 16),
        f"ETAPA 24.8 — COMPARACAO REAL DE PALETAS EM CABELOS APROVADOS (ZORO WANO) | {len(cabelos_aprovados)} CABELOS x 8 CORES + MASCARA RGBA",
        fill=(253, 230, 138, 255)
    )

    checker_cache = {}
    def get_checker(w, h, sq=8):
        k = (w, h)
        if k not in checker_cache:
            c = np.zeros((h, w, 4), dtype=np.uint8)
            yy, xx = np.indices((h, w))
            even = ((xx // sq) + (yy // sq)) % 2 == 0
            c[even] = (220, 224, 232, 255)
            c[~even] = (182, 188, 198, 255)
            checker_cache[k] = Image.fromarray(c, "RGBA")
        return checker_cache[k]

    for r_i, asset in enumerate(cabelos_aprovados):
        src_arr = np.array(Image.open(os.path.join(proj_root, asset["caminhoFisico"])).convert("RGBA"))
        msk_arr = np.array(Image.open(os.path.join(proj_root, asset["recoloracao"]["mascaraCaminhoFisico"])).convert("RGBA"))
        lum_stats = asset["recoloracao"]["regioes"]

        panels = [("Verde Orig.", src_arr), ("Mascara RGBA", msk_arr)]
        for lbl, pid in cores_demo:
            p = pal_by_id[pid]
            ramp = {
                "regiao_primaria": (
                    cmod.hex_to_rgb(p["sombra"]),
                    cmod.hex_to_rgb(p["corPrincipal"]),
                    cmod.hex_to_rgb(p["iluminacao"])
                )
            }
            recol = cmod.apply_palette_recolor_py(src_arr, msk_arr, ramp, lum_stats)
            panels.append((lbl, recol))

        by = 52 + r_i * row_h
        for c_i, (lbl, p_arr) in enumerate(panels):
            bx = 14 + c_i * col_w
            bw, bh = col_w - 8, row_h - 10
            pw, ph = bw - 8, bh - 34
            border = (56, 189, 248, 255) if c_i == 1 else ((34, 197, 94, 255) if c_i == 0 else (212, 163, 89, 255))
            draw.rectangle([bx, by, bx + bw, by + bh], fill=(15, 23, 42, 255), outline=border, width=2)
            sheet.paste(get_checker(pw, ph), (bx + 4, by + 4))
            spr = Image.fromarray(p_arr, "RGBA")
            sc = min(1.0, pw / spr.width, ph / spr.height)
            if sc < 1.0:
                spr = spr.resize((max(1, int(spr.width * sc)), max(1, int(spr.height * sc))), Image.NEAREST)
            sheet.alpha_composite(spr, (bx + 4 + (pw - spr.width) // 2, by + 4 + (ph - spr.height) // 2))
            draw.text((bx + 6, by + ph + 7), lbl, fill=border)
            if c_i == 0:
                draw.text((bx + 6, by + ph + 19), asset["id"][:19], fill=(226, 232, 240, 255))

    out_rel = "docs/visual_previews_etapa24_8/zoro_cabelos_comparacao_paletas.png"
    out_full = os.path.join(proj_root, out_rel)
    os.makedirs(os.path.dirname(out_full), exist_ok=True)
    sheet.save(out_full, format="PNG")
    return out_rel, sheet.size, len(cabelos_aprovados), 1 + len(cores_demo)

if __name__ == "__main__":
    root = sys.argv[1] if len(sys.argv) > 1 else "."
    print(gerar_folha_comparativa_cabelos(root))
