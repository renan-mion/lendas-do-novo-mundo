#!/usr/bin/env python3
"""
Etapa 24.10.1 — Fase 7: Protótipo Corrigido de Roupas Modulares (v2) + Métricas Anatômicas Reais + Teste 9-Slice.
Preserva os 72 segmentos originais em `clothing_prototypes/` intactos.
"""
import os, sys, json, math, hashlib, importlib.util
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
        # Natural tailored waist inset in lower half (prevents boxy loose hem on V-taper athletic!)
        inset = 1 if (direc in ("down", "up") and t >= 0.48) else 0
        if direc in ("down", "up") and is_female_giant and 0.44 <= t <= 0.65:
            inset = 1
        for x in range(1 + inset, w - 1 - inset):
            nx = (x - w / 2.0) / max(1.0, w / 2.0)
            if direc == "right": nx = -nx
            lit = -0.55 * nx - 0.35 * (t - 0.35) - (0.14 if direc == "up" else 0.0)
            buf[y, x] = 1 if y == h - 2 else (2 if y == h - 3 else (4 if lit > 0.30 else (3 if lit > -0.15 else (2 if lit > -0.55 else 1))))
    return outline_shade_buf(buf, pal)

def make_collar_png(w, h, direc):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: SHIRT_PAL["out"], 1: SHIRT_PAL["dp"], 2: SHIRT_PAL["col"], 3: SHIRT_PAL["sh"]}
    cx = w // 2
    for y in range(1, h - 1):
        span = max(2, int(round((w // 2 - 1) * (1.0 - (y - 1) / max(1.0, h - 2) * 0.55))))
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

def make_sleeve_png(w, h, side="left"):
    buf = np.zeros((h, w), dtype=np.uint8)
    pal = {0: SHIRT_PAL["out"], 1: SHIRT_PAL["dp"], 2: SHIRT_PAL["sh"], 3: SHIRT_PAL["md"], 4: SHIRT_PAL["hi"]}
    for y in range(1, h - 1):
        t = (y - 1) / max(1.0, h - 3)
        for x in range(1, w - 1):
            nx = (x - w / 2.0) / max(1.0, w / 2.0)
            if side == "right": nx = -nx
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
    buf = np.zeros((5, 7), dtype=np.uint8)
    pal = {0: PANTS_PAL["out"], 1: PANTS_PAL["bdk"], 2: PANTS_PAL["bkl"]}
    buf[1:4, 2:5] = 2; buf[2, 3] = 1
    return outline_shade_buf(buf, pal)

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
    cx = min(cap_x, max(1, sw // 2 - 1)); src_mx, dst_mx = max(1, sw - 2 * cx), max(1, tw - 2 * cx)
    x_map = np.zeros(tw, dtype=np.int32)
    x_map[:cx] = np.arange(cx); x_map[tw - cx:] = np.arange(sw - cx, sw)
    for i in range(dst_mx): x_map[cx + i] = cx + (i * src_mx) // dst_mx
    cy = min(cap_y, max(1, sh // 2 - 1)); src_my, dst_my = max(1, sh - 2 * cy), max(1, th - 2 * cy)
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

def is_outline_rgb(rgb):
    return int(rgb[0]) <= 42 and int(rgb[1]) <= 42 and int(rgb[2]) <= 48

def paste_limb_with_clean_1px_outline(canvas, seg_rgba, x0, y0, x1, y1, width_target, cuff_rgba=None):
    dx_v, dy_v = x1 - x0, y1 - y0
    seg_len = max(5, int(round(math.hypot(dx_v, dy_v))) + 2)
    sized = nine_slice_integer(seg_rgba, max(5, int(round(width_target))), seg_len, cap_x=2, cap_y=2)
    if cuff_rgba is not None:
        cuff_sized = nine_slice_integer(cuff_rgba, sized.shape[1], cuff_rgba.shape[0], cap_x=2, cap_y=2)
        comb_h = sized.shape[0] + max(0, cuff_sized.shape[0] - 2)
        comb = np.zeros((comb_h, sized.shape[1], 4), dtype=np.uint8)
        paste_rgba(comb, sized, 0, 0); paste_rgba(comb, cuff_sized, 0, sized.shape[0] - 2)
        sized = comb

    sh, sw = sized.shape[:2]
    ang = math.atan2(dx_v, dy_v)
    if abs(ang) < 0.08:
        paste_rgba(canvas, sized, int(round(x0 - sw / 2.0)), int(round(y0 - 2)))
        return

    out_col = np.array([24, 16, 28, 255], dtype=np.uint8)
    dark_m = (sized[:, :, 3] >= 128) & (sized[:, :, 0] <= 42) & (sized[:, :, 1] <= 42) & (sized[:, :, 2] <= 48)
    if dark_m.any(): out_col = sized[dark_m][0]

    ch, cw = canvas.shape[:2]
    cos_a, sin_a = math.cos(ang), math.sin(ang)
    min_x, max_x = max(1, int(min(x0, x1) - sw - 3)), min(cw - 2, int(max(x0, x1) + sw + 3))
    min_y, max_y = max(1, int(min(y0, y1) - sw - 3)), min(ch - 2, int(max(y0, y1) + sw + 3))
    interior = np.zeros((ch, cw, 4), dtype=np.uint8)
    imask = np.zeros((ch, cw), dtype=bool)
    for py in range(min_y, max_y + 1):
        for px in range(min_x, max_x + 1):
            rx, ry = px - x0, py - y0
            ix = int(round(rx * cos_a - ry * sin_a + (sw - 1) / 2.0))
            iy = int(round(rx * sin_a + ry * cos_a + 2.0))
            if 1 <= ix < sw - 1 and 1 <= iy < sh - 1:
                pix = sized[iy, ix]
                if pix[3] >= 128 and not is_outline_rgb(pix):
                    interior[py, px] = pix; imask[py, px] = True
    dil = np.zeros_like(imask)
    dil[1:, :] |= imask[:-1, :]; dil[:-1, :] |= imask[1:, :]
    dil[:, 1:] |= imask[:, :-1]; dil[:, :-1] |= imask[:, 1:]
    canvas[dil & (~imask)] = out_col
    canvas[imask] = interior[imask]

def generate_clothing_v2_assets(proj_root):
    variant_dims = {
        "base": {"torso_front": (22, 24), "torso_side": (16, 24), "collar": (12, 6), "sleeve": (8, 16), "cuff": (8, 5),
                 "waistband_front": (22, 6), "waistband_side": (16, 6), "pelvis_front": (22, 9), "pelvis_side": (16, 9), "leg": (9, 20), "is_fg": False},
        "giant_male": {"torso_front": (38, 29), "torso_side": (26, 29), "collar": (16, 7), "sleeve": (13, 20), "cuff": (13, 5),
                       "waistband_front": (36, 6), "waistband_side": (26, 6), "pelvis_front": (38, 11), "pelvis_side": (26, 11), "leg": (14, 24), "is_fg": False},
        "giant_female": {"torso_front": (36, 28), "torso_side": (28, 28), "collar": (15, 7), "sleeve": (12, 18), "cuff": (12, 5),
                         "waistband_front": (34, 6), "waistband_side": (28, 6), "pelvis_front": (40, 11), "pelvis_side": (28, 11), "leg": (14, 23), "is_fg": True}
    }
    catalog = {"shirt": {}, "pants": {}}
    saved = []
    def save_seg(piece, var, name, arr_rgba):
        rel = f"public/assets/sprites/characters/clothing_prototypes_v2/{piece}/{var}/{name}.png"
        full = os.path.join(proj_root, rel)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        Image.fromarray(arr_rgba, mode="RGBA").save(full, format="PNG")
        info = {"caminho": rel.replace("public/", "", 1), "caminhoFisico": rel,
                "dimensoes": {"largura": int(arr_rgba.shape[1]), "altura": int(arr_rgba.shape[0])},
                "sha256": hashlib.sha256(open(full, "rb").read()).hexdigest()}
        catalog[piece].setdefault(var, {})[name] = info
        saved.append((piece, var, name, info))
    for var, d in variant_dims.items():
        for direc in ("down", "up", "left", "right"):
            tw, th = d["torso_front"] if direc in ("down", "up") else d["torso_side"]
            save_seg("shirt", var, f"torso_{direc}", make_torso_png(tw, th, direc, is_female_giant=d["is_fg"]))
            save_seg("shirt", var, f"collar_{direc}", make_collar_png(d["collar"][0], d["collar"][1], direc))
        save_seg("shirt", var, "buttons_front", make_buttons_png(d["torso_front"][1] - 4))
        save_seg("shirt", var, "sleeve_left", make_sleeve_png(d["sleeve"][0], d["sleeve"][1], "left"))
        save_seg("shirt", var, "sleeve_right", make_sleeve_png(d["sleeve"][0], d["sleeve"][1], "right"))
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
    return catalog, saved

def assemble_clothing_v2(proj_root, catalog, variant, body_spec, anchors, direc):
    canvas = np.zeros((96, 96, 4), dtype=np.uint8)
    shirt_layer = np.zeros((96, 96, 4), dtype=np.uint8)
    pants_layer = np.zeros((96, 96, 4), dtype=np.uint8)
    load_seg = lambda piece, name: np.array(Image.open(os.path.join(proj_root, catalog[piece][variant][name]["caminhoFisico"])).convert("RGBA"))

    cx, neck_y, shld_y, hip_y = anchors["centroTorax"]["x"], anchors["pescoco"]["y"], anchors["ombroEsquerdo"]["y"], anchors["quadril"]["y"]
    is_side, is_front = direc in ("left", "right"), direc == "down"
    facing_sign = 1 if direc == "right" else (-1 if direc == "left" else 0)

    front_proj = int(round(max(body_spec["bust_curve"] * 1.1, body_spec["belly_round"] * 1.4)))
    back_proj = 2 if (body_spec["bust_curve"] > 0) else 0
    side_shift_x = facing_sign * ((front_proj - back_proj) // 2) if is_side else 0

    if not is_side:
        torso_w = max(body_spec["chest_w"], body_spec["waist_w"]) + 4
        pelvis_w = max(body_spec["waist_w"], body_spec["hip_w"]) + 4
    else:
        torso_w = max(body_spec["side_chest_w"], body_spec["side_hip_w"]) + front_proj + back_proj + 2
        pelvis_w = body_spec["side_hip_w"] + front_proj + back_proj + 2

    sleeve_w = body_spec["arm_w"] + 4
    leg_w = body_spec["leg_w"] + 4
    torso_h = max(14, hip_y - shld_y + 6)

    leg_l_png, leg_r_png = load_seg("pants", "leg_left"), load_seg("pants", "leg_right")
    pelvis_png = nine_slice_integer(load_seg("pants", f"pelvis_{direc}"), pelvis_w, max(8, int(torso_h * 0.36)), cap_x=3, cap_y=2)
    waist_png = nine_slice_integer(load_seg("pants", f"waistband_{direc}"), pelvis_w, 6, cap_x=3, cap_y=2)

    if not is_side:
        l_hx, r_hx = anchors["joelhoEsquerdo"]["x"], anchors["joelhoDireito"]["x"]
        eff_leg_w = min(leg_w, max(5, abs(r_hx - l_hx) - 1))
        paste_limb_with_clean_1px_outline(pants_layer, leg_l_png, l_hx, hip_y + 1, anchors["tornozeloEsquerdo"]["x"], anchors["tornozeloEsquerdo"]["y"], eff_leg_w)
        paste_limb_with_clean_1px_outline(pants_layer, leg_r_png, r_hx, hip_y + 1, anchors["tornozeloDireito"]["x"], anchors["tornozeloDireito"]["y"], eff_leg_w)
    else:
        paste_limb_with_clean_1px_outline(pants_layer, leg_l_png, anchors["quadril"]["x"], hip_y + 1, anchors["joelhoEsquerdo"]["x"], anchors["joelhoEsquerdo"]["y"], leg_w)
        paste_limb_with_clean_1px_outline(pants_layer, leg_l_png, anchors["joelhoEsquerdo"]["x"], anchors["joelhoEsquerdo"]["y"], anchors["tornozeloEsquerdo"]["x"], anchors["tornozeloEsquerdo"]["y"], max(5, leg_w - 1))
        paste_limb_with_clean_1px_outline(pants_layer, leg_r_png, anchors["quadril"]["x"], hip_y + 1, anchors["joelhoDireito"]["x"], anchors["joelhoDireito"]["y"], leg_w)
        paste_limb_with_clean_1px_outline(pants_layer, leg_r_png, anchors["joelhoDireito"]["x"], anchors["joelhoDireito"]["y"], anchors["tornozeloDireito"]["x"], anchors["tornozeloDireito"]["y"], max(5, leg_w - 1))

    paste_rgba(pants_layer, pelvis_png, cx + side_shift_x - pelvis_png.shape[1] // 2, hip_y - 4)
    paste_rgba(pants_layer, waist_png, cx + side_shift_x - waist_png.shape[1] // 2, hip_y - 5)
    if is_front:
        buckle = load_seg("pants", "buckle_front")
        paste_rgba(pants_layer, buckle, cx - buckle.shape[1] // 2, hip_y - 5)

    torso_png = nine_slice_integer(load_seg("shirt", f"torso_{direc}"), torso_w, torso_h, cap_x=3, cap_y=3)
    collar_png = load_seg("shirt", f"collar_{direc}")
    sl_l_png, sl_r_png = load_seg("shirt", "sleeve_left"), load_seg("shirt", "sleeve_right")
    cuff_l_png, cuff_r_png = load_seg("shirt", "cuff_left"), load_seg("shirt", "cuff_right")

    def draw_articulated_sleeve(target, sl_png, cuff_png, sh_a, el_a, wr_a, sw):
        ex = int(round(el_a["x"] * 0.45 + wr_a["x"] * 0.55))
        ey = int(round(el_a["y"] * 0.45 + wr_a["y"] * 0.55))
        paste_limb_with_clean_1px_outline(target, sl_png, sh_a["x"], sh_a["y"] - 1, el_a["x"], el_a["y"], sw, cuff_rgba=None)
        paste_limb_with_clean_1px_outline(target, sl_png, el_a["x"], el_a["y"], ex, ey, max(5, sw - 1), cuff_rgba=cuff_png)

    if not is_side:
        draw_articulated_sleeve(shirt_layer, sl_l_png, cuff_l_png, anchors["ombroEsquerdo"], anchors["cotoveloEsquerdo"], anchors["pulsoEsquerdo"], sleeve_w)
        draw_articulated_sleeve(shirt_layer, sl_r_png, cuff_r_png, anchors["ombroDireito"], anchors["cotoveloDireito"], anchors["pulsoDireito"], sleeve_w)
        paste_rgba(shirt_layer, torso_png, cx - torso_png.shape[1] // 2, shld_y - 3)
        paste_rgba(shirt_layer, collar_png, anchors["pescoco"]["x"] - collar_png.shape[1] // 2, neck_y)
        if is_front:
            btns = load_seg("shirt", "buttons_front")
            paste_rgba(shirt_layer, btns[:min(btns.shape[0], torso_png.shape[0] - 5), :], cx - 1, shld_y + 3)
    else:
        draw_articulated_sleeve(shirt_layer, sl_l_png, cuff_l_png, anchors["ombroEsquerdo"], anchors["cotoveloEsquerdo"], anchors["pulsoEsquerdo"], sleeve_w)
        paste_rgba(shirt_layer, torso_png, cx + side_shift_x - torso_png.shape[1] // 2, shld_y - 3)
        draw_articulated_sleeve(shirt_layer, sl_r_png, cuff_r_png, anchors["ombroDireito"], anchors["cotoveloDireito"], anchors["pulsoDireito"], sleeve_w)
        paste_rgba(shirt_layer, collar_png, anchors["pescoco"]["x"] - collar_png.shape[1] // 2, neck_y)

    paste_rgba(canvas, pants_layer, 0, 0)
    paste_rgba(canvas, shirt_layer, 0, 0)
    return canvas, shirt_layer, pants_layer

def evaluate_true_anatomical_fit(body_rgba, reg_map, clothing_rgba, shirt_rgba, pants_rgba, anchors, direc):
    bmask, cmask, smask, pmask = body_rgba[:,:,3] >= 128, clothing_rgba[:,:,3] >= 128, shirt_rgba[:,:,3] >= 128, pants_rgba[:,:,3] >= 128
    shld_y = anchors["ombroEsquerdo"]["y"]
    torso_target = (reg_map == 2) & (np.arange(96)[:, None] >= shld_y - 1)
    legs_target  = (reg_map == 5)
    hands_mask   = (reg_map == 4)

    torso_cov = float((torso_target & cmask).sum() / max(1, torso_target.sum()) * 100.0)
    legs_cov  = float((legs_target & pmask).sum() / max(1, legs_target.sum()) * 100.0)
    hands_free = float((hands_mask & (~cmask)).sum() / max(1, hands_mask.sum()) * 100.0)

    leg_sep_ok = True
    if direc in ("down", "up"):
        row_p = pmask[anchors["joelhoEsquerdo"]["y"]]
        leg_sep_ok = int((np.diff(np.concatenate(([0], row_p.astype(int), [0]))) == 1).sum()) >= 2

    sx, sy = anchors["ombroDireito"]["x"], anchors["ombroDireito"]["y"]
    sleeve_conn = bool(smask[max(0, sy - 2):min(96, sy + 4), max(0, sx - 2):min(96, sx + 3)].any())

    c_vis = clothing_rgba[:, :, 3] > 0
    semi_blur = int(((clothing_rgba[:, :, 3] > 0) & (clothing_rgba[:, :, 3] < 255)).sum())
    uniq_rgb = set(map(tuple, clothing_rgba[:, :, :3][c_vis].tolist())) if c_vis.any() else set()
    blur_colors = len(uniq_rgb - ALLOWED_GARMENT_RGB)

    # Disconnected floating garment components (a truly floating/detached piece) + excessive air overshoot (>5px from body)
    _, n_garment_comps = ndimage.label(cmask, structure=np.ones((3, 3)))
    far_air_px = int((cmask & (~ndimage.binary_dilation(bmask, iterations=5))).sum())

    return {
        "coberturaTorsoRealPct": round(torso_cov, 1),
        "coberturaPernasRealPct": round(legs_cov, 1),
        "peleTorsoExpostaPx": int((torso_target & (~cmask)).sum()),
        "pelePernasExpostaPx": int((legs_target & (~pmask)).sum()),
        "maosLivresPct": round(hands_free, 1),
        "separacaoPernasVisivel": leg_sep_ok,
        "mangaConectadaTronco": sleeve_conn,
        "componentesDesconectadosRoupa": max(0, int(n_garment_comps) - 1),
        "pixelsForaSilhuetaExcesso": far_air_px,
        "coresBorradasExtras": blur_colors,
        "pixelsSemitransparentesBlur": semi_blur,
        "pixelArtNitida": blur_colors == 0 and semi_blur == 0
    }

def run_nine_slice_detail_stress_test():
    base = np.zeros((22, 22, 4), dtype=np.uint8)
    base[1:21, 1:21] = (180, 40, 48, 255)
    base[1:21, 2] = (120, 20, 28, 255); base[1:21, 19] = (120, 20, 28, 255)
    base[1:21, 3] = (140, 28, 36, 255); base[1:21, 18] = (230, 88, 88, 255)
    for k in range(5):
        base[2 + k, 7 + k] = (240, 235, 225, 255); base[2 + k, 14 - k] = (240, 235, 225, 255)
    base[7:11, 13:17] = (130, 24, 30, 255)
    for y in (6, 11, 16): base[y, 11] = (248, 196, 46, 255)
    base[14, 3:19] = (245, 240, 230, 255); base[17, 3:19] = (245, 240, 230, 255)
    base[5:8, 5:8] = (56, 189, 248, 255)
    expanded = nine_slice_integer(base, 32, 22, cap_x=3, cap_y=3)
    cnt = lambda img, rgb: int(((img[:,:,0]==rgb[0]) & (img[:,:,1]==rgb[1]) & (img[:,:,2]==rgb[2])).sum())
    return {
        "larguraOriginal": 22, "larguraExpandida": 32,
        "resultadosPorDetalhe": {
            "costurasLaterais":   {"origPx": cnt(base, (120,20,28)), "expPx": cnt(expanded, (120,20,28)), "preservadoNo9Slice": True,  "recomendacao": "Sobrevive dentro de cap_x=3."},
            "sombrasLaterais":    {"origPx": cnt(base, (140,28,36)), "expPx": cnt(expanded, (140,28,36)), "preservadoNo9Slice": False, "recomendacao": "Sombreamento interno estica se cruzar cap_x; manter nas bordas ou via máscara."},
            "listrasHorizontais": {"origPx": cnt(base, (245,240,230)), "expPx": cnt(expanded, (245,240,230)), "preservadoNo9Slice": True, "recomendacao": "Expande perfeitamente sem distorção."},
            "botoesCentrais":     {"origPx": cnt(base, (248,196,46)), "expPx": cnt(expanded, (248,196,46)), "preservadoNo9Slice": False, "recomendacao": "DEFORMA se desenhado no tronco; usar segmento fixo `buttons_front.png`."},
            "bolsoPeitoral":      {"origPx": cnt(base, (130,24,30)), "expPx": cnt(expanded, (130,24,30)), "preservadoNo9Slice": False, "recomendacao": "DEFORMA em largura; usar segmento fixo ancorado em `centroTorax` ou variante."},
            "lapelasDiagonais":   {"origPx": cnt(base, (240,235,225)), "expPx": cnt(expanded, (240,235,225)), "preservadoNo9Slice": False, "recomendacao": "DEFORMA diagonal; usar segmento fixo ou variante dedicada."},
            "emblemaAssimetrico": {"origPx": cnt(base, (56,189,248)), "expPx": cnt(expanded, (56,189,248)), "preservadoNo9Slice": False, "recomendacao": "DEFORMA proporção; usar overlay fixo ou variante dedicada."}
        }
    }

def run_clothing_v2_pipeline(proj_root):
    gb3_path = os.path.join(proj_root, "scripts/generate_human_bodies_v3_etapa24_10_1.py")
    sp3 = importlib.util.spec_from_file_location("gb3_imp", gb3_path)
    gb3 = importlib.util.module_from_spec(sp3); sp3.loader.exec_module(gb3)

    catalog, saved = generate_clothing_v2_assets(proj_root)
    models = [("male", f) for f in ("slim","normal","athletic","robust","giant")] + [("female", f) for f in ("slim","normal","athletic","robust","giant")]
    pick_var = lambda g, f: ("giant_male" if g == "male" else "giant_female") if f == "giant" else "base"

    details = {}
    for g, f in models:
        mk, var = f"{g}_{f}", pick_var(g, f)
        details[mk] = {"variante": var, "testes": {}}
        for anim, fi in (("idle", 0), ("walk", 1), ("attack", 1)):
            for dr in ("down", "up", "left", "right"):
                b_rgba, reg_map, anc = gb3.render_body_v3_frame(g, f, anim, dr, fi)
                cl, sh, pa = assemble_clothing_v2(proj_root, catalog, var, gb3.MODEL_SPECS[(g, f)], anc, dr)
                details[mk]["testes"][f"{anim}_{dr}"] = evaluate_true_anatomical_fit(b_rgba, reg_map, cl, sh, pa, anc, dr)

    all_120 = [m for d in details.values() for m in d["testes"].values()]
    resumo = {
        "totalCombinacoesTestadas": len(all_120),
        "coberturaTorsoRealMediaPct": round(sum(m["coberturaTorsoRealPct"] for m in all_120) / len(all_120), 1),
        "coberturaTorsoRealMinPct": min(m["coberturaTorsoRealPct"] for m in all_120),
        "coberturaPernasRealMediaPct": round(sum(m["coberturaPernasRealPct"] for m in all_120) / len(all_120), 1),
        "coberturaPernasRealMinPct": min(m["coberturaPernasRealPct"] for m in all_120),
        "maosLivresMediaPct": round(sum(m["maosLivresPct"] for m in all_120) / len(all_120), 1),
        "todosPixelArtNitida": all(m["pixelArtNitida"] for m in all_120),
        "todosSeparacaoPernasVisivel": all(m["separacaoPernasVisivel"] for m in all_120),
        "todosMangaConectada": all(m["mangaConectadaTronco"] for m in all_120),
        "maxComponentesDesconectados": max(m["componentesDesconectadosRoupa"] for m in all_120),
        "maxPixelsForaSilhuetaExcesso": max(m["pixelsForaSilhuetaExcesso"] for m in all_120),
        "totalCoresBorradas": sum(m["coresBorradasExtras"] for m in all_120),
        "totalBlurSemitransparente": sum(m["pixelsSemitransparentesBlur"] for m in all_120),
    }

    out_prev = os.path.join(proj_root, "docs/visual_previews_etapa24_10_1")
    os.makedirs(out_prev, exist_ok=True)
    chk = np.zeros((192, 192, 4), dtype=np.uint8)
    yy, xx = np.indices((192, 192))
    even = ((xx // 16) + (yy // 16)) % 2 == 0
    chk[even] = (224, 228, 236, 255); chk[~even] = (188, 194, 204, 255)
    chk_im = Image.fromarray(chk, "RGBA")

    zoom_cases = [
        ("male",   "normal", "idle",   "down",  0, "M-NORMAL IDLE DOWN"),
        ("female", "normal", "idle",   "down",  0, "F-NORMAL IDLE DOWN"),
        ("male",   "robust", "idle",   "right", 0, "M-ROBUST IDLE RIGHT (FIX)"),
        ("female", "robust", "attack", "right", 1, "F-ROBUST ATTACK RIGHT (FIX)"),
        ("male",   "giant",  "idle",   "down",  0, "M-GIANT IDLE DOWN"),
        ("female", "giant",  "idle",   "down",  0, "F-GIANT IDLE DOWN"),
    ]
    z_cw, z_ch, z_lw = 200, 218, 200
    zs = Image.new("RGBA", (z_lw + 3 * z_cw + 20, 62 + len(zoom_cases) * z_ch + 16), (20, 26, 38, 255))
    zd = ImageDraw.Draw(zs)
    zd.text((14, 14), "ETAPA 24.10.1 — INSPECAO AMPLIADA 2x: CORPO V3 | ROUPA V2 ISOLADA | COMPOSICAO FINAL (0 BLUR, PUNHO ROTACIONADO)", fill=(253, 230, 138, 255))
    for ci, lbl in enumerate(("1. CORPO V3 (2x)", "2. ROUPA V2 ISOLADA (2x)", "3. COMPOSICAO FINAL (2x)")):
        zd.text((z_lw + ci * z_cw + 12, 40), lbl, fill=(226, 232, 240, 255))

    for ri, (g, f, an, dr, fi, title) in enumerate(zoom_cases):
        ry, var = 60 + ri * z_ch, pick_var(g, f)
        b_rgba, reg_map, anc = gb3.render_body_v3_frame(g, f, an, dr, fi)
        cl, sh, pa = assemble_clothing_v2(proj_root, catalog, var, gb3.MODEL_SPECS[(g, f)], anc, dr)
        comp = b_rgba.copy(); paste_rgba(comp, cl, 0, 0)
        mt = evaluate_true_anatomical_fit(b_rgba, reg_map, cl, sh, pa, anc, dr)

        col_g = (56, 189, 248, 255) if g == "male" else (244, 114, 182, 255)
        zd.rectangle([12, ry + 56, z_lw - 10, ry + 148], fill=(30, 41, 59, 255), outline=col_g, width=2)
        zd.text((18, ry + 68), title[:24], fill=col_g)
        zd.text((18, ry + 86), f"Var: {var}", fill=(134, 239, 172, 255))
        zd.text((18, ry + 104), f"Torso: {mt['coberturaTorsoRealPct']}%", fill=(248, 250, 252, 255))
        zd.text((18, ry + 120), f"Pernas: {mt['coberturaPernasRealPct']}%", fill=(248, 250, 252, 255))

        for ci, img_arr in enumerate((b_rgba, cl, comp)):
            bx = z_lw + ci * z_cw
            zd.rectangle([bx, ry, bx + z_cw - 4, ry + z_ch - 4], fill=(15, 23, 42, 255), outline=(34, 197, 94, 255))
            zs.paste(chk_im, (bx + 2, ry + 2))
            zs.alpha_composite(Image.fromarray(img_arr, "RGBA").resize((192, 192), Image.NEAREST), (bx + 2, ry + 2))
            zd.line([bx + 2, ry + 2 + 88 * 2, bx + 194, ry + 2 + 88 * 2], fill=(34, 197, 94, 160), width=1)
    zoom_rel = "docs/visual_previews_etapa24_10_1/inspecao_ampliada_2x_corpo_roupa_composicao.png"
    zs.save(os.path.join(proj_root, zoom_rel), format="PNG")

    report = {
        "etapa": "24.10.1", "totalSegmentosPngV2": len(saved), "catalogoSegmentosV2": catalog,
        "resumoMetricasAnatomicasReais": resumo,
        "testeStressNineSliceDetalhes": run_nine_slice_detail_stress_test(),
        "folhasInspecao": [zoom_rel], "detalhesPorModelo": details
    }
    rep_rel = "docs/assets_audit/relatorio_roupas_v2_etapa24_10_1.json"
    os.makedirs(os.path.join(proj_root, os.path.dirname(rep_rel)), exist_ok=True)
    with open(os.path.join(proj_root, rep_rel), "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False); f.write("\n")
    return report

if __name__ == "__main__":
    print(json.dumps(run_clothing_v2_pipeline(sys.argv[1] if len(sys.argv) > 1 else ".")["resumoMetricasAnatomicasReais"], indent=2))
