#!/usr/bin/env python3
"""
Etapa 24.10 — Gerador de Corpos-Base Humanos Padronizados (v2) em 96x96 HD Pixel Art.
"""
import os, sys, json, math, hashlib
import numpy as np
from PIL import Image, ImageDraw

CANVAS_W = 96
CANVAS_H = 96
FEET_Y = 88
CENTER_X = 48

SKIN = {
    "out":  (38, 22, 16, 255),
    "deep": (152, 86, 54, 255),
    "shd":  (196, 122, 82, 255),
    "mid":  (230, 163, 116, 255),
    "hi":   (248, 200, 162, 255),
}

MODEL_SPECS = {
    ("male", "slim"): dict(
        sys_fmt="esguio", rig_id="humanoide_hd_96", label="Masculino Magro",
        height=64, head_rx=10, head_ry=10, neck_w=6, neck_h=3,
        shld_w=20, chest_w=16, waist_w=13, hip_w=15, torso_h=21,
        arm_w=4, arm_len=21, leg_w=5, leg_gap=2, side_chest_w=11, side_hip_w=11,
        bust_curve=0, muscle_def=0, belly_round=0
    ),
    ("male", "normal"): dict(
        sys_fmt="padrao", rig_id="humanoide_hd_96", label="Masculino Normal",
        height=68, head_rx=11, head_ry=11, neck_w=8, neck_h=3,
        shld_w=26, chest_w=20, waist_w=17, hip_w=19, torso_h=22,
        arm_w=6, arm_len=23, leg_w=7, leg_gap=2, side_chest_w=14, side_hip_w=13,
        bust_curve=0, muscle_def=0, belly_round=0
    ),
    ("male", "athletic"): dict(
        sys_fmt="agil", rig_id="humanoide_hd_96", label="Masculino Atlético",
        height=70, head_rx=11, head_ry=11, neck_w=9, neck_h=3,
        shld_w=34, chest_w=26, waist_w=17, hip_w=20, torso_h=23,
        arm_w=8, arm_len=24, leg_w=8, leg_gap=2, side_chest_w=17, side_hip_w=14,
        bust_curve=0, muscle_def=2, belly_round=0
    ),
    ("male", "robust"): dict(
        sys_fmt="robusto", rig_id="humanoide_hd_96", label="Masculino Robusto",
        height=70, head_rx=11, head_ry=11, neck_w=11, neck_h=3,
        shld_w=36, chest_w=30, waist_w=30, hip_w=29, torso_h=24,
        arm_w=9, arm_len=24, leg_w=10, leg_gap=2, side_chest_w=21, side_hip_w=20,
        bust_curve=0, muscle_def=0, belly_round=2
    ),
    ("male", "giant"): dict(
        sys_fmt="alongado", rig_id="chefe_gigante", label="Masculino Gigante",
        height=80, head_rx=13, head_ry=13, neck_w=14, neck_h=4,
        shld_w=48, chest_w=38, waist_w=32, hip_w=35, torso_h=27,
        arm_w=12, arm_len=28, leg_w=13, leg_gap=3, side_chest_w=25, side_hip_w=22,
        bust_curve=0, muscle_def=2, belly_round=1
    ),
    ("female", "slim"): dict(
        sys_fmt="esguio", rig_id="humanoide_hd_96", label="Feminino Magra",
        height=62, head_rx=10, head_ry=10, neck_w=5, neck_h=3,
        shld_w=17, chest_w=15, waist_w=10, hip_w=17, torso_h=20,
        arm_w=4, arm_len=20, leg_w=5, leg_gap=2, side_chest_w=12, side_hip_w=12,
        bust_curve=1, muscle_def=0, belly_round=0
    ),
    ("female", "normal"): dict(
        sys_fmt="padrao", rig_id="humanoide_hd_96", label="Feminino Normal",
        height=66, head_rx=10, head_ry=11, neck_w=6, neck_h=3,
        shld_w=22, chest_w=19, waist_w=13, hip_w=21, torso_h=21,
        arm_w=5, arm_len=21, leg_w=6, leg_gap=2, side_chest_w=14, side_hip_w=14,
        bust_curve=2, muscle_def=0, belly_round=0
    ),
    ("female", "athletic"): dict(
        sys_fmt="agil", rig_id="humanoide_hd_96", label="Feminino Atlética",
        height=68, head_rx=11, head_ry=11, neck_w=7, neck_h=3,
        shld_w=27, chest_w=22, waist_w=15, hip_w=23, torso_h=22,
        arm_w=6, arm_len=22, leg_w=8, leg_gap=2, side_chest_w=15, side_hip_w=15,
        bust_curve=2, muscle_def=1, belly_round=0
    ),
    ("female", "robust"): dict(
        sys_fmt="robusto", rig_id="humanoide_hd_96", label="Feminino Robusta",
        height=68, head_rx=11, head_ry=11, neck_w=9, neck_h=3,
        shld_w=30, chest_w=28, waist_w=24, hip_w=31, torso_h=23,
        arm_w=8, arm_len=22, leg_w=10, leg_gap=2, side_chest_w=20, side_hip_w=21,
        bust_curve=3, muscle_def=0, belly_round=1
    ),
    ("female", "giant"): dict(
        sys_fmt="alongado", rig_id="chefe_gigante", label="Feminino Gigante",
        height=78, head_rx=12, head_ry=13, neck_w=11, neck_h=4,
        shld_w=40, chest_w=36, waist_w=30, hip_w=40, torso_h=26,
        arm_w=10, arm_len=26, leg_w=12, leg_gap=3, side_chest_w=25, side_hip_w=26,
        bust_curve=4, muscle_def=1, belly_round=1
    ),
}

ANIM_CYCLES = {"idle": 2, "walk": 4, "run": 4, "attack": 3, "damage": 2, "death": 2}

def fill_capsule(buf, x0, y0, x1, y1, radius, tone_mode="limb", light_side="left"):
    h, w = buf.shape
    dx, dy = x1 - x0, y1 - y0
    seg_len2 = max(1e-6, dx * dx + dy * dy)
    min_x = max(1, int(math.floor(min(x0, x1) - radius - 1)))
    max_x = min(w - 2, int(math.ceil(max(x0, x1) + radius + 1)))
    min_y = max(1, int(math.floor(min(y0, y1) - radius - 1)))
    max_y = min(h - 2, int(math.ceil(max(y0, y1) + radius + 1)))
    r2 = radius * radius
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            t = max(0.0, min(1.0, ((x - x0) * dx + (y - y0) * dy) / seg_len2))
            px, py = x0 + t * dx, y0 + t * dy
            if (x - px) ** 2 + (y - py) ** 2 <= r2:
                nx = (x - px) / max(1.0, radius)
                ny = (y - py) / max(1.0, radius)
                if light_side == "right": nx = -nx
                lit = -0.65 * nx - 0.55 * ny
                buf[y, x] = 4 if lit > 0.32 else (3 if lit > -0.18 else (2 if lit > -0.58 else 1))

def fill_ellipse(buf, cx, cy, rx, ry, is_back=False, light_side="left"):
    h, w = buf.shape
    min_x = max(1, int(math.floor(cx - rx - 1)))
    max_x = min(w - 2, int(math.ceil(cx + rx + 1)))
    min_y = max(1, int(math.floor(cy - ry - 1)))
    max_y = min(h - 2, int(math.ceil(cy + ry + 1)))
    for y in range(min_y, max_y + 1):
        for x in range(min_x, max_x + 1):
            nx, ny = (x - cx) / max(1.0, rx), (y - cy) / max(1.0, ry)
            if nx * nx + ny * ny <= 1.0:
                lx = -nx if light_side == "right" else nx
                lit = -0.55 * lx - 0.65 * ny - (0.18 if is_back else 0.0)
                buf[y, x] = 4 if lit > 0.36 else (3 if lit > -0.12 else (2 if lit > -0.58 else 1))

def add_1px_outline(buf):
    h, w = buf.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    fg = buf > 0
    out_mask = np.zeros_like(fg)
    out_mask[1:, :] |= fg[:-1, :]
    out_mask[:-1, :] |= fg[1:, :]
    out_mask[:, 1:] |= fg[:, :-1]
    out_mask[:, :-1] |= fg[:, 1:]
    out[out_mask & (~fg)] = SKIN["out"]
    out[buf == 1] = SKIN["deep"]
    out[buf == 2] = SKIN["shd"]
    out[buf == 3] = SKIN["mid"]
    out[buf == 4] = SKIN["hi"]
    return out

def render_body_frame(gender, fmt, anim, direc, frame_idx):
    sp = MODEL_SPECS[(gender, fmt)]
    H = sp["height"]
    head_rx, head_ry = sp["head_rx"], sp["head_ry"]
    neck_h, torso_h = sp["neck_h"], sp["torso_h"]
    leg_h = max(14, H - (head_ry * 2) - neck_h - torso_h)

    bob_y = lean_x = l_leg_dx = r_leg_dx = l_leg_dy = r_leg_dy = l_arm_swing = r_arm_swing = r_arm_attack_ext = attack_lift = 0
    if anim == "idle":
        bob_y = -1 if frame_idx == 1 else 0
    elif anim == "walk":
        if frame_idx == 1:
            bob_y = -1; l_leg_dx = -3; r_leg_dx = 3; l_leg_dy = -2; l_arm_swing = 4; r_arm_swing = -4
        elif frame_idx == 3:
            bob_y = -1; l_leg_dx = 3; r_leg_dx = -3; r_leg_dy = -2; l_arm_swing = -4; r_arm_swing = 4
    elif anim == "run":
        lean_x = 2 if direc == "right" else (-2 if direc == "left" else 0)
        if frame_idx == 0:
            l_leg_dx = -5; r_leg_dx = 5; l_leg_dy = -3; l_arm_swing = 6; r_arm_swing = -6
        elif frame_idx == 1:
            bob_y = -2; l_leg_dx = -2; r_leg_dx = 2; r_leg_dy = -3; l_arm_swing = 3; r_arm_swing = -3
        elif frame_idx == 2:
            l_leg_dx = 5; r_leg_dx = -5; r_leg_dy = -3; l_arm_swing = -6; r_arm_swing = 6
        elif frame_idx == 3:
            bob_y = -2; l_leg_dx = 2; r_leg_dx = -2; l_leg_dy = -3; l_arm_swing = -3; r_arm_swing = 3
    elif anim == "attack":
        if frame_idx == 0:
            bob_y = 1; lean_x = -2 if direc != "left" else 2; r_arm_attack_ext = -4; attack_lift = -4; l_leg_dx = -2; r_leg_dx = 2
        elif frame_idx == 1:
            bob_y = 1; lean_x = 3 if direc == "right" else (-3 if direc == "left" else 0); r_arm_attack_ext = 11; attack_lift = -2; l_leg_dx = -4; r_leg_dx = 4
        elif frame_idx == 2:
            r_arm_attack_ext = 5; attack_lift = 1; l_leg_dx = -2; r_leg_dx = 2
    elif anim == "damage":
        if frame_idx == 0:
            bob_y = 1; lean_x = -3 if direc != "left" else 3; l_arm_swing = -4; r_arm_swing = -4
        else:
            bob_y = 1; lean_x = -1 if direc != "left" else 1; l_arm_swing = -2; r_arm_swing = -2

    buf = np.zeros((CANVAS_H, CANVAS_W), dtype=np.uint8)
    if anim == "death":
        cx = CENTER_X
        if frame_idx == 0:
            ground_y = FEET_Y
            hip_y = ground_y - max(10, leg_h // 2)
            shld_y = hip_y - int(torso_h * 0.72)
            head_y = shld_y - head_ry - 1
            fill_capsule(buf, cx - sp["hip_w"]//3, hip_y, cx - sp["hip_w"]//2 - 3, ground_y - 2, max(2.2, sp["leg_w"]/2.0))
            fill_capsule(buf, cx + sp["hip_w"]//3, hip_y, cx + sp["hip_w"]//2 + 3, ground_y - 2, max(2.2, sp["leg_w"]/2.0))
            fill_ellipse(buf, cx, (shld_y + hip_y)//2, sp["chest_w"]/2.0, torso_h*0.42)
            fill_capsule(buf, cx - sp["shld_w"]//2, shld_y + 2, cx - sp["shld_w"]//2 - 4, ground_y - 3, max(2.0, sp["arm_w"]/2.0))
            fill_capsule(buf, cx + sp["shld_w"]//2, shld_y + 2, cx + sp["shld_w"]//2 + 4, ground_y - 3, max(2.0, sp["arm_w"]/2.0))
            fill_ellipse(buf, cx, head_y, head_rx, head_ry, is_back=(direc == "up"))
            return add_1px_outline(buf), {
                "cabeca": {"x": cx, "y": head_y}, "pescoco": {"x": cx, "y": shld_y - 2},
                "ombroEsquerdo": {"x": cx - sp["shld_w"]//2, "y": shld_y}, "ombroDireito": {"x": cx + sp["shld_w"]//2, "y": shld_y},
                "cotoveloEsquerdo": {"x": cx - sp["shld_w"]//2 - 2, "y": (shld_y + ground_y)//2}, "cotoveloDireito": {"x": cx + sp["shld_w"]//2 + 2, "y": (shld_y + ground_y)//2},
                "pulsoEsquerdo": {"x": cx - sp["shld_w"]//2 - 4, "y": ground_y - 3}, "pulsoDireito": {"x": cx + sp["shld_w"]//2 + 4, "y": ground_y - 3},
                "centroTorax": {"x": cx, "y": (shld_y + hip_y)//2}, "cintura": {"x": cx, "y": hip_y - 3}, "quadril": {"x": cx, "y": hip_y},
                "joelhoEsquerdo": {"x": cx - sp["hip_w"]//2, "y": ground_y - 5}, "joelhoDireito": {"x": cx + sp["hip_w"]//2, "y": ground_y - 5},
                "tornozeloEsquerdo": {"x": cx - sp["hip_w"]//2 - 3, "y": ground_y - 2}, "tornozeloDireito": {"x": cx + sp["hip_w"]//2 + 3, "y": ground_y - 2},
                "pes": {"x": cx, "y": FEET_Y}
            }
        else:
            gy = FEET_Y - 6
            flip = -1 if direc == "right" else 1
            head_x = cx - flip * int(H * 0.30)
            torso_x = cx - flip * int(H * 0.05)
            foot_x = cx + flip * int(H * 0.34)
            fill_capsule(buf, torso_x, gy + 1, foot_x, gy + 3, max(2.2, sp["leg_w"]/2.0))
            fill_capsule(buf, torso_x, gy - 2, foot_x - flip * 2, gy, max(2.2, sp["leg_w"]/2.0))
            fill_ellipse(buf, torso_x, gy, torso_h * 0.55, max(4.5, sp["side_chest_w"] * 0.42))
            fill_capsule(buf, torso_x - flip * 6, gy + 2, torso_x + flip * 6, gy + 5, max(2.0, sp["arm_w"]/2.0))
            fill_ellipse(buf, head_x, gy - 1, head_ry * 0.92, head_rx * 0.88, is_back=(direc == "up"))
            return add_1px_outline(buf), {
                "cabeca": {"x": int(head_x), "y": gy - 1}, "pescoco": {"x": int((head_x + torso_x)//2), "y": gy},
                "ombroEsquerdo": {"x": int(torso_x - flip * 6), "y": gy - 2}, "ombroDireito": {"x": int(torso_x - flip * 6), "y": gy + 2},
                "cotoveloEsquerdo": {"x": int(torso_x), "y": gy + 3}, "cotoveloDireito": {"x": int(torso_x), "y": gy + 4},
                "pulsoEsquerdo": {"x": int(torso_x + flip * 6), "y": gy + 5}, "pulsoDireito": {"x": int(torso_x + flip * 6), "y": gy + 5},
                "centroTorax": {"x": int(torso_x), "y": gy}, "cintura": {"x": int(torso_x + flip * 6), "y": gy}, "quadril": {"x": int(torso_x + flip * 10), "y": gy},
                "joelhoEsquerdo": {"x": int((torso_x + foot_x)//2), "y": gy + 1}, "joelhoDireito": {"x": int((torso_x + foot_x)//2), "y": gy - 1},
                "tornozeloEsquerdo": {"x": int(foot_x), "y": gy + 2}, "tornozeloDireito": {"x": int(foot_x), "y": gy},
                "pes": {"x": cx, "y": FEET_Y}
            }

    ankle_y = FEET_Y - 2
    hip_y = ankle_y - leg_h + bob_y
    waist_y = hip_y - int(torso_h * 0.34)
    chest_y = hip_y - int(torso_h * 0.68)
    shld_y = hip_y - torso_h + 2
    neck_y = shld_y - neck_h
    head_cy = neck_y - head_ry + 1

    cx = CENTER_X + lean_x
    is_side = direc in ("left", "right")
    is_back = direc == "up"
    facing_sign = 1 if direc == "right" else -1
    light_side = "right" if direc == "right" else "left"
    arm_r = max(2.0, sp["arm_w"] / 2.0)
    leg_r = max(2.3, sp["leg_w"] / 2.0)

    if not is_side:
        leg_sep = max(3, int(round(sp["leg_w"] * 0.52 + sp["leg_gap"] * 0.5)))
        l_hip_x, r_hip_x = cx - leg_sep, cx + leg_sep
        l_knee_x, r_knee_x = l_hip_x + (l_leg_dx // 2), r_hip_x + (r_leg_dx // 2)
        l_knee_y, r_knee_y = (hip_y + ankle_y) // 2 + (l_leg_dy // 2), (hip_y + ankle_y) // 2 + (r_leg_dy // 2)
        l_ank_x, r_ank_x = l_hip_x + (l_leg_dx // 2), r_hip_x + (r_leg_dx // 2)
        l_ank_y, r_ank_y = ankle_y + l_leg_dy, ankle_y + r_leg_dy

        l_sh_x, r_sh_x = cx - sp["shld_w"] // 2, cx + sp["shld_w"] // 2
        l_elb_x, l_elb_y = l_sh_x - 1, shld_y + sp["arm_len"] // 2 + (l_arm_swing // 2)
        l_wrs_x, l_wrs_y = l_sh_x - 2, shld_y + sp["arm_len"] + l_arm_swing
        r_elb_x, r_elb_y = r_sh_x + 1 + (r_arm_attack_ext // 2), shld_y + sp["arm_len"] // 2 + (r_arm_swing // 2) + (attack_lift // 2)
        r_wrs_x, r_wrs_y = r_sh_x + 2 + r_arm_attack_ext, shld_y + sp["arm_len"] + r_arm_swing + attack_lift

        fill_capsule(buf, l_hip_x, hip_y, l_knee_x, l_knee_y, leg_r, light_side=light_side)
        fill_capsule(buf, l_knee_x, l_knee_y, l_ank_x, l_ank_y, max(2.0, leg_r * 0.88), light_side=light_side)
        fill_ellipse(buf, l_ank_x - 1, l_ank_y + 1, leg_r * 1.05, 2.5, light_side=light_side)
        fill_capsule(buf, r_hip_x, hip_y, r_knee_x, r_knee_y, leg_r, light_side=light_side)
        fill_capsule(buf, r_knee_x, r_knee_y, r_ank_x, r_ank_y, max(2.0, leg_r * 0.88), light_side=light_side)
        fill_ellipse(buf, r_ank_x + 1, r_ank_y + 1, leg_r * 1.05, 2.5, light_side=light_side)

        fill_capsule(buf, l_sh_x, shld_y + 1, l_elb_x, l_elb_y, arm_r, light_side=light_side)
        fill_capsule(buf, l_elb_x, l_elb_y, l_wrs_x, l_wrs_y, max(1.8, arm_r * 0.86), light_side=light_side)
        fill_capsule(buf, r_sh_x, shld_y + 1, r_elb_x, r_elb_y, arm_r, light_side=light_side)
        fill_capsule(buf, r_elb_x, r_elb_y, r_wrs_x, r_wrs_y, max(1.8, arm_r * 0.86), light_side=light_side)

        for y in range(shld_y - 1, hip_y + 4):
            t = (y - shld_y) / max(1.0, (hip_y - shld_y))
            if t < 0.0: hw = sp["shld_w"] * 0.36
            elif t < 0.35:
                u = t / 0.35; hw = (sp["shld_w"] * 0.45) * (1 - u) + (sp["chest_w"] * 0.50) * u
            elif t < 0.68:
                u = (t - 0.35) / 0.33; hw = (sp["chest_w"] * 0.50) * (1 - u) + (sp["waist_w"] * 0.50) * u
            else:
                u = min(1.0, (t - 0.68) / 0.32); hw = (sp["waist_w"] * 0.50) * (1 - u) + (sp["hip_w"] * 0.50) * u
                if t > 1.0: hw *= max(0.55, 1.0 - (t - 1.0) * 1.4)
            for x in range(max(1, int(round(cx - hw))), min(CANVAS_W - 2, int(round(cx + hw))) + 1):
                nx = (x - cx) / max(1.0, hw)
                lit = -0.55 * nx - 0.35 * (t - 0.35) - (0.12 if is_back else 0.0)
                buf[y, x] = 4 if lit > 0.32 else (3 if lit > -0.15 else (2 if lit > -0.55 else 1))

        if not is_back:
            if sp["bust_curve"] > 0:
                by, br = chest_y + 2, max(2, sp["chest_w"] // 6)
                for sx in (-1, 1):
                    bx = cx + sx * max(2, sp["chest_w"] // 4)
                    for dx_b in range(-br, br + 1):
                        if 1 <= bx + dx_b < CANVAS_W - 1 and buf[by + 1, bx + dx_b] > 0: buf[by + 1, bx + dx_b] = 2
                        if 1 <= bx + dx_b < CANVAS_W - 1 and buf[by - 1, bx + dx_b] > 0: buf[by - 1, bx + dx_b] = 4
            elif sp["muscle_def"] > 0:
                for dx_m in range(-sp["chest_w"] // 3, sp["chest_w"] // 3 + 1):
                    if abs(dx_m) > 1 and buf[chest_y + 2, cx + dx_m] > 0: buf[chest_y + 2, cx + dx_m] = 2
                for y_ab in range(chest_y + 3, waist_y + 3):
                    if buf[y_ab, cx] > 0: buf[y_ab, cx] = 2
            elif sp["belly_round"] > 0:
                for dx_r in range(-sp["waist_w"] // 4, sp["waist_w"] // 4 + 1):
                    if buf[waist_y + 2, cx + dx_r] > 0: buf[waist_y + 2, cx + dx_r] = 2
            if sp["muscle_def"] >= 2:
                fill_ellipse(buf, l_sh_x + 1, shld_y + 1, arm_r * 1.05, arm_r * 0.95, light_side=light_side)
                fill_ellipse(buf, r_sh_x - 1, shld_y + 1, arm_r * 1.05, arm_r * 0.95, light_side=light_side)
        else:
            for y_sp in range(shld_y + 2, waist_y + 2):
                if buf[y_sp, cx] > 0: buf[y_sp, cx] = 2

        fill_capsule(buf, cx, neck_y - 1, cx, shld_y + 1, max(2.2, sp["neck_w"] / 2.0), light_side=light_side)
        fill_ellipse(buf, cx - head_rx, head_cy + 1, 2.0, 3.0, is_back=is_back, light_side=light_side)
        fill_ellipse(buf, cx + head_rx, head_cy + 1, 2.0, 3.0, is_back=is_back, light_side=light_side)
        fill_ellipse(buf, cx, head_cy, head_rx, head_ry, is_back=is_back, light_side=light_side)

        anchors = {
            "cabeca": {"x": int(cx), "y": int(head_cy)}, "pescoco": {"x": int(cx), "y": int(neck_y)},
            "ombroEsquerdo": {"x": int(l_sh_x), "y": int(shld_y)}, "ombroDireito": {"x": int(r_sh_x), "y": int(shld_y)},
            "cotoveloEsquerdo": {"x": int(l_elb_x), "y": int(l_elb_y)}, "cotoveloDireito": {"x": int(r_elb_x), "y": int(r_elb_y)},
            "pulsoEsquerdo": {"x": int(l_wrs_x), "y": int(l_wrs_y)}, "pulsoDireito": {"x": int(r_wrs_x), "y": int(r_wrs_y)},
            "centroTorax": {"x": int(cx), "y": int(chest_y)}, "cintura": {"x": int(cx), "y": int(waist_y)},
            "quadril": {"x": int(cx), "y": int(hip_y)},
            "joelhoEsquerdo": {"x": int(l_knee_x), "y": int(l_knee_y)}, "joelhoDireito": {"x": int(r_knee_x), "y": int(r_knee_y)},
            "tornozeloEsquerdo": {"x": int(l_ank_x), "y": int(l_ank_y)}, "tornozeloDireito": {"x": int(r_ank_x), "y": int(r_ank_y)},
            "pes": {"x": int(CENTER_X), "y": int(FEET_Y)}
        }
    else:
        back_leg_x, front_leg_x = cx - facing_sign * (1 + l_leg_dx), cx + facing_sign * (1 + r_leg_dx)
        back_knee_x, front_knee_x = cx - facing_sign * (l_leg_dx // 2), cx + facing_sign * (r_leg_dx // 2 + 1)
        back_knee_y, front_knee_y = (hip_y + ankle_y) // 2 + (l_leg_dy // 2), (hip_y + ankle_y) // 2 + (r_leg_dy // 2)
        back_ank_y, front_ank_y = ankle_y + l_leg_dy, ankle_y + r_leg_dy

        sh_x = cx
        back_elb_x, back_elb_y = sh_x + facing_sign * (l_arm_swing // 2), shld_y + sp["arm_len"] // 2
        back_wrs_x, back_wrs_y = sh_x + facing_sign * l_arm_swing, shld_y + sp["arm_len"]
        front_elb_x, front_elb_y = sh_x + facing_sign * ((r_arm_swing // 2) + (r_arm_attack_ext // 2)), shld_y + sp["arm_len"] // 2 + (attack_lift // 2)
        front_wrs_x, front_wrs_y = sh_x + facing_sign * (r_arm_swing + r_arm_attack_ext), shld_y + sp["arm_len"] + attack_lift

        fill_capsule(buf, sh_x, shld_y + 1, back_elb_x, back_elb_y, max(1.8, arm_r * 0.9), light_side=light_side)
        fill_capsule(buf, back_elb_x, back_elb_y, back_wrs_x, back_wrs_y, max(1.7, arm_r * 0.8), light_side=light_side)
        fill_capsule(buf, cx, hip_y, back_knee_x, back_knee_y, leg_r * 0.95, light_side=light_side)
        fill_capsule(buf, back_knee_x, back_knee_y, back_leg_x, back_ank_y, max(2.0, leg_r * 0.85), light_side=light_side)
        fill_ellipse(buf, back_leg_x + facing_sign * 2, back_ank_y + 1, leg_r * 1.15, 2.5, light_side=light_side)

        for y in range(shld_y - 1, hip_y + 4):
            t = (y - shld_y) / max(1.0, (hip_y - shld_y))
            hw = sp["side_chest_w"] * 0.50 if t < 0.5 else sp["side_hip_w"] * 0.50
            front_ext = (sp["bust_curve"] * 1.0 + sp["muscle_def"] * 0.6 if 0.15 <= t <= 0.50 else 0.0) + (sp["belly_round"] * 1.3 if 0.45 <= t <= 0.85 else 0.0)
            back_ext = 1.5 if (0.65 <= t <= 1.0 and gender == "female") else 0.0
            xf, xb = cx + facing_sign * (hw + front_ext), cx - facing_sign * (hw + back_ext)
            for x in range(max(1, int(round(min(xf, xb)))), min(CANVAS_W - 2, int(round(max(xf, xb)))) + 1):
                nx = (x - cx) / max(1.0, hw)
                lit = (0.60 * nx if direc == "right" else -0.60 * nx) - 0.30 * (t - 0.35)
                buf[y, x] = 4 if lit > 0.30 else (3 if lit > -0.15 else (2 if lit > -0.55 else 1))

        fill_capsule(buf, cx, hip_y, front_knee_x, front_knee_y, leg_r, light_side=light_side)
        fill_capsule(buf, front_knee_x, front_knee_y, front_leg_x, front_ank_y, max(2.0, leg_r * 0.88), light_side=light_side)
        fill_ellipse(buf, front_leg_x + facing_sign * 2, front_ank_y + 1, leg_r * 1.15, 2.5, light_side=light_side)
        fill_capsule(buf, cx, neck_y - 1, cx, shld_y + 1, max(2.2, sp["neck_w"] * 0.45), light_side=light_side)
        fill_ellipse(buf, cx, head_cy, head_rx * 0.92, head_ry, light_side=light_side)
        fill_ellipse(buf, cx + facing_sign * (head_rx * 0.85), head_cy + 1, 2.2, 2.4, light_side=light_side)
        fill_capsule(buf, sh_x, shld_y + 1, front_elb_x, front_elb_y, arm_r, light_side=light_side)
        fill_capsule(buf, front_elb_x, front_elb_y, front_wrs_x, front_wrs_y, max(1.8, arm_r * 0.86), light_side=light_side)

        anchors = {
            "cabeca": {"x": int(cx), "y": int(head_cy)}, "pescoco": {"x": int(cx), "y": int(neck_y)},
            "ombroEsquerdo": {"x": int(sh_x), "y": int(shld_y)}, "ombroDireito": {"x": int(sh_x), "y": int(shld_y)},
            "cotoveloEsquerdo": {"x": int(back_elb_x), "y": int(back_elb_y)}, "cotoveloDireito": {"x": int(front_elb_x), "y": int(front_elb_y)},
            "pulsoEsquerdo": {"x": int(back_wrs_x), "y": int(back_wrs_y)}, "pulsoDireito": {"x": int(front_wrs_x), "y": int(front_wrs_y)},
            "centroTorax": {"x": int(cx), "y": int(chest_y)}, "cintura": {"x": int(cx), "y": int(waist_y)},
            "quadril": {"x": int(cx), "y": int(hip_y)},
            "joelhoEsquerdo": {"x": int(back_knee_x), "y": int(back_knee_y)}, "joelhoDireito": {"x": int(front_knee_x), "y": int(front_knee_y)},
            "tornozeloEsquerdo": {"x": int(back_leg_x), "y": int(back_ank_y)}, "tornozeloDireito": {"x": int(front_leg_x), "y": int(front_ank_y)},
            "pes": {"x": int(CENTER_X), "y": int(FEET_Y)}
        }

    return add_1px_outline(buf), anchors

def generate_all_standardized_bodies(proj_root):
    base_rel = "public/assets/sprites/characters/human_bases_v2"
    entries = []
    height_audit = {}
    for (gender, fmt), sp in MODEL_SPECS.items():
        mk = f"{gender}_{fmt}"
        height_audit[mk] = {}
        for anim, n_frames in ANIM_CYCLES.items():
            heights_anim = []
            for direc in ("down", "up", "left", "right"):
                rel_dir = f"{base_rel}/{gender}/{fmt}/{anim}/{direc}"
                os.makedirs(os.path.join(proj_root, rel_dir), exist_ok=True)
                for f_idx in range(n_frames):
                    rgba, anchors = render_body_frame(gender, fmt, anim, direc, f_idx)
                    fn = f"body_v2_{gender}_{fmt}_{anim}_{direc}_{f_idx+1:02d}.png"
                    rel_fisico = f"{rel_dir}/{fn}"
                    full_p = os.path.join(proj_root, rel_fisico)
                    Image.fromarray(rgba, mode="RGBA").save(full_p, format="PNG")
                    ys, xs = np.where(rgba[:, :, 3] > 0)
                    area_box = {"x": int(xs.min()), "y": int(ys.min()), "largura": int(xs.max() - xs.min() + 1), "altura": int(ys.max() - ys.min() + 1)}
                    margins = {"esquerda": int(xs.min()), "direita": CANVAS_W - 1 - int(xs.max()), "superior": int(ys.min()), "inferior": CANVAS_H - 1 - int(ys.max())}
                    heights_anim.append(area_box["altura"])
                    entries.append({
                        "id": f"human_base_v2_{gender}_{fmt}_{anim}_{direc}_{f_idx+1:02d}",
                        "genero": gender, "formatoCorpo": fmt, "formatoSistemaCorrespondente": sp["sys_fmt"],
                        "animacao": anim, "direcao": direc, "quadroIndice": f_idx + 1, "totalQuadrosCiclo": n_frames,
                        "caminho": rel_fisico.replace("public/", "", 1), "caminhoFisico": rel_fisico,
                        "dimensoes": {"largura": CANVAS_W, "altura": CANVAS_H}, "areaOcupada": area_box, "margemTransparente": margins,
                        "ancoraFisica": {"x": 0.5, "y": round(FEET_Y / CANVAS_H, 4), "linhaPesPx": FEET_Y},
                        "ancorasAnatomicas": anchors, "rigCompativel": sp["rig_id"],
                        "cabecaLisaSemTracosFaciais": True, "costasSemRosto": True, "disponivelParaJogo": False,
                        "estadoValidacao": "aprovado_prototipo", "sha256": hashlib.sha256(open(full_p, "rb").read()).hexdigest()
                    })
            height_audit[mk][anim] = {"minAltura": min(heights_anim), "maxAltura": max(heights_anim)}

    manifest = {
        "versao": 2, "etapa": "24.10",
        "descricao": "Biblioteca padronizada de corpos-base humanos (v2) em 96x96 HD Pixel Art com cabeças lisas, costas limpas, 10 anatomias distintas, 4 direções reais, ciclos multi-frame e 16 âncoras anatômicas por quadro.",
        "canvasPadrao": {"largura": CANVAS_W, "altura": CANVAS_H, "linhaPesPx": FEET_Y, "ancoraFisica": {"x": 0.5, "y": round(FEET_Y / CANVAS_H, 4)}},
        "originaisPreservadosEm": "public/assets/sprites/characters/human_bases/",
        "totalModelos": len(MODEL_SPECS), "totalAssets": len(entries), "ciclosPorAnimacao": ANIM_CYCLES,
        "auditoriaAlturaPorModelo": height_audit,
        "especificacoesAnatomicas": {f"{g}_{f}": sp for (g, f), sp in MODEL_SPECS.items()},
        "assets": entries
    }
    mf_rel = "src/data/character/human_bases_v2_manifest.json"
    with open(os.path.join(proj_root, mf_rel), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False); f.write("\n")

    out_prev = os.path.join(proj_root, "docs/visual_previews_etapa24_10")
    os.makedirs(out_prev, exist_ok=True)
    by_key = {(e["genero"], e["formatoCorpo"], e["animacao"], e["direcao"], e["quadroIndice"]): e for e in entries}
    cols_spec = [("idle","down",1,"IDLE D"),("idle","up",1,"IDLE U"),("idle","left",1,"IDLE L"),("idle","right",1,"IDLE R"),
                 ("walk","down",2,"WALK D2"),("walk","right",2,"WALK R2"),("attack","down",2,"ATK D2"),("attack","right",2,"ATK R2"),
                 ("damage","down",1,"DMG D1"),("death","down",2,"DEATH 2")]
    cw, ch, lw = 104, 118, 156
    models_order = [("male", f) for f in ("slim","normal","athletic","robust","giant")] + [("female", f) for f in ("slim","normal","athletic","robust","giant")]
    sheet = Image.new("RGBA", (lw + len(cols_spec)*cw + 20, 64 + len(models_order)*ch + 16), (20, 26, 38, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text((14, 14), f"ETAPA 24.10 — CORPOS HUMANOS PADRONIZADOS V2 (96x96 | PES Y=88 | CABECAS LISAS | COSTAS LIMPAS | 10 MODELOS | {len(entries)} PNGs)", fill=(253, 230, 138, 255))
    chk = np.zeros((96, 96, 4), dtype=np.uint8)
    yy, xx = np.indices((96, 96))
    even = ((xx // 8) + (yy // 8)) % 2 == 0
    chk[even] = (224, 228, 236, 255); chk[~even] = (188, 194, 204, 255)
    chk_im = Image.fromarray(chk, "RGBA")
    for ci, (_, _, _, lbl) in enumerate(cols_spec): draw.text((lw + ci*cw + 14, 42), lbl, fill=(226, 232, 240, 255))
    for ri, (g, f) in enumerate(models_order):
        ry = 62 + ri*ch
        col_g = (56, 189, 248, 255) if g == "male" else (244, 114, 182, 255)
        draw.rectangle([12, ry + 26, lw - 10, ry + 74], fill=(30, 41, 59, 255), outline=col_g, width=2)
        draw.text((18, ry + 36), f"{g.upper()} {f.upper()}", fill=col_g)
        sp = MODEL_SPECS[(g, f)]
        draw.text((18, ry + 52), f"H={sp['height']} Sh={sp['shld_w']} W={sp['waist_w']}", fill=(203, 213, 225, 255))
        for ci, (an, dr, fi, _) in enumerate(cols_spec):
            e = by_key[(g, f, an, dr, fi)]
            bx = lw + ci*cw
            draw.rectangle([bx, ry, bx + cw - 4, ry + ch - 4], fill=(15, 23, 42, 255), outline=(71, 85, 105, 255))
            sheet.paste(chk_im, (bx + 2, ry + 2))
            sheet.alpha_composite(Image.open(os.path.join(proj_root, e["caminhoFisico"])).convert("RGBA"), (bx + 2, ry + 2))
            draw.line([bx + 2, ry + 2 + FEET_Y, bx + 98, ry + 2 + FEET_Y], fill=(34, 197, 94, 140), width=1)
            draw.text((bx + 4, ry + 100), f"h={e['areaOcupada']['altura']}px", fill=(148, 163, 184, 255))
    insp_rel = "docs/visual_previews_etapa24_10/corpos_padronizados_v2_inspecao.png"
    sheet.save(os.path.join(proj_root, insp_rel), format="PNG")

    # Scale comparison sheet (Humans vs Zoro Wano)
    zoro_idle_path = os.path.join(proj_root, "public/assets/sprites/characters/zoro_wano/animations/idle/zoro_idle_baixo_01.png")
    raw_norm_path = os.path.join(proj_root, "public/assets/sprites/characters/human_bases/male/normal/idle/down/body_human_male_normal_idle_down_01.png")
    v2_paths = [("M-Slim v2", by_key[("male","slim","idle","down",1)]["caminhoFisico"]),
                ("M-Normal v2", by_key[("male","normal","idle","down",1)]["caminhoFisico"]),
                ("M-Athletic v2", by_key[("male","athletic","idle","down",1)]["caminhoFisico"]),
                ("M-Robust v2", by_key[("male","robust","idle","down",1)]["caminhoFisico"]),
                ("M-Giant v2", by_key[("male","giant","idle","down",1)]["caminhoFisico"]),
                ("F-Normal v2", by_key[("female","normal","idle","down",1)]["caminhoFisico"]),
                ("F-Giant v2", by_key[("female","giant","idle","down",1)]["caminhoFisico"])]
    sc_w, sc_h = 1340, 460
    sc_im = Image.new("RGBA", (sc_w, sc_h), (20, 26, 38, 255))
    sc_dr = ImageDraw.Draw(sc_im)
    sc_dr.text((16, 14), "ETAPA 24.10 — COMPARACAO DE ESCALA VISUAL: CORPOS HUMANOS (24.9 & 24.10 V2 96x96) VS ZORO WANO (144x144)", fill=(253, 230, 138, 255))
    sc_dr.text((16, 46), "1) RESOLUCAO NATIVA 1:1 (PES ALINHADOS EM Y=214) — 24.9 (~83px), 24.10 v2 (62-80px em 96x96) e Zoro (~129px em 144x144)", fill=(148, 163, 184, 255))
    sc_dr.rectangle([16, 68, sc_w - 16, 234], fill=(15, 23, 42, 255), outline=(71, 85, 105, 255))
    for gx in range(16, sc_w - 16, 32): sc_dr.line([gx, 68, gx, 234], fill=(30, 41, 59, 255))
    for gy in range(68, 234, 32): sc_dr.line([16, gy, sc_w - 16, gy], fill=(30, 41, 59, 255))
    sc_dr.line([16, 214, sc_w - 16, 214], fill=(34, 197, 94, 255), width=2)
    cur_x = 34
    for lbl, fpath, pes_y in [("24.9 Raw Norm", raw_norm_path, 85)] + [(l, os.path.join(proj_root, p), FEET_Y) for l, p in v2_paths] + [("Zoro Wano 144", zoro_idle_path, 138)]:
        spr = Image.open(fpath).convert("RGBA")
        sc_im.alpha_composite(spr, (cur_x, 214 - pes_y))
        sc_dr.text((cur_x + 4, 218), lbl, fill=(226, 232, 240, 255))
        cur_x += max(118, spr.width + 18)

    sc_dr.text((16, 252), "2) ESCALA DE MUNDO (TILES 32x32 px | ZOOM 2x) — Rig 96x96 @ 0.52x (Humanos 33-42px) vs Zoro @ 0.30x (39px)", fill=(56, 189, 248, 255))
    sc_dr.rectangle([16, 274, sc_w - 16, 444], fill=(15, 23, 42, 255), outline=(56, 189, 248, 255))
    for gx in range(16, sc_w - 16, 64): sc_dr.line([gx, 274, gx, 444], fill=(30, 58, 95, 255))
    for gy in range(274, 444, 64): sc_dr.line([16, gy, sc_w - 16, gy], fill=(30, 58, 95, 255))
    sc_dr.line([16, 418, sc_w - 16, 418], fill=(34, 197, 94, 255), width=2)
    cur_x = 36
    for lbl, p in v2_paths:
        sc_im.alpha_composite(Image.open(os.path.join(proj_root, p)).convert("RGBA"), (cur_x, 418 - FEET_Y))
        sc_dr.text((cur_x + 4, 424), f"{lbl} (0.52x)", fill=(134, 239, 172, 255))
        cur_x += 136
    zoro_spr = Image.open(zoro_idle_path).convert("RGBA")
    z_w = int(round(144 * 0.60))
    sc_im.alpha_composite(zoro_spr.resize((z_w, z_w), Image.NEAREST), (cur_x + 12, 418 - int(round(138 * 0.60))))
    sc_dr.text((cur_x + 4, 424), "Zoro ref (0.30x)", fill=(253, 230, 138, 255))
    scale_rel = "docs/visual_previews_etapa24_10/escala_humanos_vs_zoro.png"
    sc_im.save(os.path.join(proj_root, scale_rel), format="PNG")
    return {"totalAssets": len(entries), "manifesto": mf_rel, "inspecao": insp_rel, "escala": scale_rel}

if __name__ == "__main__":
    print(generate_all_standardized_bodies(sys.argv[1] if len(sys.argv) > 1 else "."))
