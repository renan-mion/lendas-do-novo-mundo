#!/usr/bin/env python3
"""
Etapa 24.10.1 — Fase 6: Corpos-Base Humanos Corrigidos (v3) em 96x96 HD Pixel Art.
Preserva human_bases/ (24.9) e human_bases_v2/ (24.10) intactos.
"""
import os, sys, json, math, hashlib
import numpy as np
from PIL import Image, ImageDraw

CANVAS_W = 96
CANVAS_H = 96
FEET_Y = 88
SOLE_Y = 87
CENTER_X = 48

REG_EMPTY, REG_HEAD, REG_TORSO, REG_ARMS, REG_HANDS, REG_LEGS, REG_FEET = 0, 1, 2, 3, 4, 5, 6

SKIN = {
    "out":  (36, 20, 14, 255),
    "deep": (156, 92, 58, 255),
    "shd":  (188, 118, 78, 255),
    "mid":  (226, 158, 110, 255),
    "hi":   (245, 194, 154, 255),
    "spec": (253, 220, 190, 255),
}

MODEL_SPECS = {
    ("male", "slim"): dict(
        sys_fmt="esguio", rig_id="humanoide_hd_96", label="Masculino Magro",
        height=64, head_rx=9, head_ry=10, neck_w=6, neck_h=4,
        shld_w=20, chest_w=16, waist_w=13, hip_w=15, torso_h=21,
        arm_w=4, arm_len=20, leg_w=5, leg_gap=3, side_chest_w=11, side_hip_w=11,
        bust_curve=0, muscle_def=0, belly_round=0
    ),
    ("male", "normal"): dict(
        sys_fmt="padrao", rig_id="humanoide_hd_96", label="Masculino Normal",
        height=68, head_rx=10, head_ry=10, neck_w=7, neck_h=4,
        shld_w=25, chest_w=20, waist_w=17, hip_w=19, torso_h=22,
        arm_w=5, arm_len=22, leg_w=6, leg_gap=3, side_chest_w=13, side_hip_w=13,
        bust_curve=0, muscle_def=1, belly_round=0
    ),
    ("male", "athletic"): dict(
        sys_fmt="agil", rig_id="humanoide_hd_96", label="Masculino Atlético",
        height=70, head_rx=10, head_ry=10, neck_w=8, neck_h=4,
        shld_w=32, chest_w=26, waist_w=17, hip_w=20, torso_h=23,
        arm_w=7, arm_len=23, leg_w=8, leg_gap=3, side_chest_w=16, side_hip_w=14,
        bust_curve=0, muscle_def=2, belly_round=0
    ),
    ("male", "robust"): dict(
        sys_fmt="robusto", rig_id="humanoide_hd_96", label="Masculino Robusto",
        height=70, head_rx=10, head_ry=11, neck_w=10, neck_h=4,
        shld_w=34, chest_w=29, waist_w=29, hip_w=28, torso_h=23,
        arm_w=8, arm_len=23, leg_w=9, leg_gap=3, side_chest_w=20, side_hip_w=19,
        bust_curve=0, muscle_def=0, belly_round=2
    ),
    ("male", "giant"): dict(
        sys_fmt="alongado", rig_id="chefe_gigante", label="Masculino Gigante",
        height=78, head_rx=11, head_ry=12, neck_w=12, neck_h=4,
        shld_w=44, chest_w=36, waist_w=31, hip_w=34, torso_h=26,
        arm_w=10, arm_len=26, leg_w=11, leg_gap=4, side_chest_w=23, side_hip_w=21,
        bust_curve=0, muscle_def=2, belly_round=1
    ),
    ("female", "slim"): dict(
        sys_fmt="esguio", rig_id="humanoide_hd_96", label="Feminino Magra",
        height=62, head_rx=9, head_ry=10, neck_w=5, neck_h=4,
        shld_w=17, chest_w=15, waist_w=10, hip_w=17, torso_h=20,
        arm_w=4, arm_len=19, leg_w=5, leg_gap=3, side_chest_w=11, side_hip_w=12,
        bust_curve=1, muscle_def=0, belly_round=0
    ),
    ("female", "normal"): dict(
        sys_fmt="padrao", rig_id="humanoide_hd_96", label="Feminino Normal",
        height=66, head_rx=9, head_ry=10, neck_w=6, neck_h=4,
        shld_w=21, chest_w=18, waist_w=13, hip_w=21, torso_h=21,
        arm_w=5, arm_len=20, leg_w=6, leg_gap=3, side_chest_w=13, side_hip_w=14,
        bust_curve=2, muscle_def=0, belly_round=0
    ),
    ("female", "athletic"): dict(
        sys_fmt="agil", rig_id="humanoide_hd_96", label="Feminino Atlética",
        height=68, head_rx=10, head_ry=10, neck_w=7, neck_h=4,
        shld_w=26, chest_w=21, waist_w=15, hip_w=23, torso_h=22,
        arm_w=6, arm_len=21, leg_w=7, leg_gap=3, side_chest_w=15, side_hip_w=15,
        bust_curve=2, muscle_def=1, belly_round=0
    ),
    ("female", "robust"): dict(
        sys_fmt="robusto", rig_id="humanoide_hd_96", label="Feminino Robusta",
        height=68, head_rx=10, head_ry=10, neck_w=8, neck_h=4,
        shld_w=28, chest_w=26, waist_w=23, hip_w=30, torso_h=22,
        arm_w=7, arm_len=21, leg_w=9, leg_gap=3, side_chest_w=19, side_hip_w=20,
        bust_curve=3, muscle_def=0, belly_round=1
    ),
    ("female", "giant"): dict(
        sys_fmt="alongado", rig_id="chefe_gigante", label="Feminino Gigante",
        height=76, head_rx=11, head_ry=12, neck_w=10, neck_h=4,
        shld_w=36, chest_w=33, waist_w=28, hip_w=38, torso_h=25,
        arm_w=9, arm_len=24, leg_w=11, leg_gap=4, side_chest_w=23, side_hip_w=24,
        bust_curve=4, muscle_def=1, belly_round=1
    ),
}

ANIM_CYCLES = {"idle": 2, "walk": 4, "run": 4, "attack": 3, "damage": 2, "death": 2}

def fill_tapered_limb(buf, reg, x0, y0, x1, y1, r0, r1, region_id, light_side="left", max_y_clip=SOLE_Y):
    h, w = buf.shape
    dx, dy = x1 - x0, y1 - y0
    seg_len2 = max(1e-6, dx * dx + dy * dy)
    rmax = max(r0, r1)
    for y in range(max(1, int(math.floor(min(y0, y1) - rmax - 1))), min(max_y_clip, int(math.ceil(max(y0, y1) + rmax + 1))) + 1):
        for x in range(max(1, int(math.floor(min(x0, x1) - rmax - 1))), min(w - 2, int(math.ceil(max(x0, x1) + rmax + 1))) + 1):
            t = max(0.0, min(1.0, ((x - x0) * dx + (y - y0) * dy) / seg_len2))
            rad = r0 * (1.0 - t) + r1 * t
            px, py = x0 + t * dx, y0 + t * dy
            if (x - px) ** 2 + (y - py) ** 2 <= rad * rad:
                nx = (x - px) / max(1.0, rad)
                ny = (y - py) / max(1.0, rad)
                if light_side == "right": nx = -nx
                lit = -0.68 * nx - 0.45 * ny
                buf[y, x] = 5 if lit > 0.62 else (4 if lit > 0.25 else (3 if lit > -0.18 else (2 if lit > -0.58 else 1)))
                reg[y, x] = region_id

def fill_sculpted_head(buf, reg, cx, cy, rx, ry, is_back=False, is_side=False, facing_sign=1, light_side="left"):
    h, w = buf.shape
    for y in range(max(1, int(math.floor(cy - ry))), min(SOLE_Y, int(math.ceil(cy + ry))) + 1):
        ny = (y - cy) / max(1.0, ry)
        if abs(ny) > 1.0: continue
        jaw_taper = 1.0 - max(0.0, ny - 0.22) * 0.28
        eff_rx = rx * math.sqrt(max(0.0, 1.0 - ny * ny)) * jaw_taper
        x_lo, x_hi = cx - eff_rx, cx + eff_rx
        if is_side:
            front_bump = 0.9 if -0.1 <= ny <= 0.45 else (-0.4 if ny > 0.7 else 0.0)
            if facing_sign > 0: x_hi += front_bump
            else: x_lo -= front_bump
        for x in range(max(1, int(round(x_lo))), min(w - 2, int(round(x_hi))) + 1):
            nx = (x - cx) / max(1.0, rx)
            lx = -nx if light_side == "right" else nx
            lit = -0.52 * lx - 0.68 * ny - (0.16 if is_back else 0.0)
            buf[y, x] = 5 if (not is_back and lit > 0.68) else (4 if lit > 0.30 else (3 if lit > -0.15 else (2 if lit > -0.58 else 1)))
            reg[y, x] = REG_HEAD

def fill_sculpted_hand(buf, reg, wx, wy, r_hand, thumb_dir=1, light_side="left"):
    fill_tapered_limb(buf, reg, wx, wy, wx, wy + max(2, int(round(r_hand * 1.1))), r_hand * 0.95, r_hand * 0.78, REG_HANDS, light_side=light_side)
    tx, ty = int(round(wx + thumb_dir * max(1.5, r_hand * 0.95))), int(round(wy + 1))
    if 1 <= tx < CANVAS_W - 1 and 1 <= ty <= SOLE_Y:
        buf[ty, tx] = 3; reg[ty, tx] = REG_HANDS

def fill_sculpted_foot(buf, reg, ax, ay, foot_w, facing_sign=0, light_side="left"):
    fy = min(SOLE_Y, ay + 3)
    if facing_sign == 0:
        x0, x1 = max(1, int(round(ax - foot_w * 0.55))), min(CANVAS_W - 2, int(round(ax + foot_w * 0.55)))
        for y in range(max(1, fy - 2), fy + 1):
            for x in range(x0, x1 + 1):
                if y == fy - 2 and (x == x0 or x == x1): continue
                buf[y, x] = 2 if y == fy else (4 if (x == x0 + 1 and y == fy - 1) else 3)
                reg[y, x] = REG_FEET
    else:
        back_x = ax - facing_sign * max(2, int(round(foot_w * 0.45)))
        toe_x = ax + facing_sign * max(4, int(round(foot_w * 0.95)))
        x0, x1 = max(1, min(back_x, toe_x)), min(CANVAS_W - 2, max(back_x, toe_x))
        for y in range(max(1, fy - 2), fy + 1):
            for x in range(x0, x1 + 1):
                if y == fy - 2 and ((facing_sign > 0 and x > ax + 2) or (facing_sign < 0 and x < ax - 2)): continue
                buf[y, x] = 2 if y == fy else (4 if y == fy - 2 else 3)
                reg[y, x] = REG_FEET

def add_1px_outline(buf):
    h, w = buf.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)
    fg = buf > 0
    dil = np.zeros_like(fg)
    dil[1:, :] |= fg[:-1, :]; dil[:-1, :] |= fg[1:, :]
    dil[:, 1:] |= fg[:, :-1]; dil[:, :-1] |= fg[:, 1:]
    out[dil & (~fg)] = SKIN["out"]
    out[buf == 1] = SKIN["deep"]; out[buf == 2] = SKIN["shd"]
    out[buf == 3] = SKIN["mid"]; out[buf == 4] = SKIN["hi"]; out[buf == 5] = SKIN["spec"]
    return out

def render_body_v3_frame(gender, fmt, anim, direc, frame_idx):
    sp = MODEL_SPECS[(gender, fmt)]
    H, head_rx, head_ry, neck_h, torso_h = sp["height"], sp["head_rx"], sp["head_ry"], sp["neck_h"], sp["torso_h"]
    leg_h = max(16, H - (head_ry * 2) - neck_h - torso_h)

    bob_y = lean_x = head_tilt_x = l_leg_dx = r_leg_dx = l_leg_dy = r_leg_dy = l_knee_fwd = r_knee_fwd = 0
    l_arm_dx = l_arm_dy = r_arm_dx = r_arm_dy = l_elb_dx = l_elb_dy = r_elb_dx = r_elb_dy = 0

    if anim == "idle":
        bob_y = -1 if frame_idx == 1 else 0
    elif anim == "walk":
        if frame_idx == 0:
            l_leg_dx = -3; r_leg_dx = 3; l_leg_dy = -1; l_arm_dx = 3; l_arm_dy = -1; r_arm_dx = -3; r_arm_dy = 1
        elif frame_idx == 1:
            bob_y = -1; l_leg_dx = -1; r_leg_dx = 1; l_leg_dy = -3; l_knee_fwd = 2; l_arm_dx = 1; r_arm_dx = -1
        elif frame_idx == 2:
            l_leg_dx = 3; r_leg_dx = -3; r_leg_dy = -1; l_arm_dx = -3; l_arm_dy = 1; r_arm_dx = 3; r_arm_dy = -1
        elif frame_idx == 3:
            bob_y = -1; l_leg_dx = 1; r_leg_dx = -1; r_leg_dy = -3; r_knee_fwd = 2; l_arm_dx = -1; r_arm_dx = 1
    elif anim == "run":
        lean_x = 2 if direc == "right" else (-2 if direc == "left" else 0)
        if frame_idx == 0:
            l_leg_dx = -5; r_leg_dx = 5; l_leg_dy = -3; l_arm_dx = 5; l_arm_dy = -3; r_arm_dx = -5; r_arm_dy = -1
        elif frame_idx == 1:
            bob_y = -2; l_leg_dx = -2; r_leg_dx = 2; l_leg_dy = -4; r_leg_dy = -2; l_knee_fwd = 3; l_arm_dx = 2; l_arm_dy = -3; r_arm_dx = -2; r_arm_dy = -2
        elif frame_idx == 2:
            l_leg_dx = 5; r_leg_dx = -5; r_leg_dy = -3; l_arm_dx = -5; l_arm_dy = -1; r_arm_dx = 5; r_arm_dy = -3
        elif frame_idx == 3:
            bob_y = -2; l_leg_dx = 2; r_leg_dx = -2; r_leg_dy = -4; l_leg_dy = -2; r_knee_fwd = 3; l_arm_dx = -2; l_arm_dy = -2; r_arm_dx = 2; r_arm_dy = -3
    elif anim == "attack":
        if frame_idx == 0:
            bob_y = 1; lean_x = -2 if direc != "left" else 2; l_leg_dx = -2; r_leg_dx = 2
            r_elb_dx = -3; r_elb_dy = -4; r_arm_dx = -5; r_arm_dy = -9; l_elb_dx = 2; l_elb_dy = -2; l_arm_dx = 4; l_arm_dy = -5
        elif frame_idx == 1:
            bob_y = 1; lean_x = 2 if direc == "right" else (-2 if direc == "left" else 1); l_leg_dx = -4; r_leg_dx = 4
            r_elb_dx = 6; r_elb_dy = -3; r_arm_dx = 12; r_arm_dy = -6; l_elb_dx = -3; l_elb_dy = -1; l_arm_dx = -5; l_arm_dy = -2
        elif frame_idx == 2:
            l_leg_dx = -2; r_leg_dx = 2; r_elb_dx = 3; r_arm_dx = 6; r_arm_dy = -1; l_elb_dx = -1; l_arm_dx = -2
    elif anim == "damage":
        if frame_idx == 0:
            bob_y = 2; lean_x = -3 if direc != "left" else 3; head_tilt_x = -2 if direc != "left" else 2
            l_leg_dx = -2; r_leg_dx = 2; l_knee_fwd = -1; r_knee_fwd = -1
            l_elb_dx = -3; l_elb_dy = -3; l_arm_dx = -6; l_arm_dy = -7; r_elb_dx = 3; r_elb_dy = -3; r_arm_dx = 6; r_arm_dy = -7
        else:
            bob_y = 1; lean_x = -1 if direc != "left" else 1; head_tilt_x = -1 if direc != "left" else 1
            l_elb_dx = -2; l_elb_dy = -1; l_arm_dx = -3; l_arm_dy = -3; r_elb_dx = 2; r_elb_dy = -1; r_arm_dx = 3; r_arm_dy = -3

    buf = np.zeros((CANVAS_H, CANVAS_W), dtype=np.uint8)
    reg = np.zeros((CANVAS_H, CANVAS_W), dtype=np.uint8)

    if anim == "death":
        cx = CENTER_X
        arm_r, leg_r = max(1.8, sp["arm_w"] / 2.0), max(2.2, sp["leg_w"] / 2.0)
        if frame_idx == 0:
            hip_y = SOLE_Y - max(10, leg_h // 2)
            shld_y = hip_y - int(torso_h * 0.72)
            neck_y = shld_y - 3
            head_y = neck_y - head_ry + 2
            sh_span = max(7, int(sp["chest_w"] * 0.44))
            fill_tapered_limb(buf, reg, cx - sp["hip_w"]//3, hip_y, cx - sp["hip_w"]//2 - 2, SOLE_Y - 2, leg_r, leg_r * 0.85, REG_LEGS)
            fill_tapered_limb(buf, reg, cx + sp["hip_w"]//3, hip_y, cx + sp["hip_w"]//2 + 2, SOLE_Y - 2, leg_r, leg_r * 0.85, REG_LEGS)
            fill_tapered_limb(buf, reg, cx, shld_y, cx, hip_y, sp["chest_w"] * 0.48, sp["hip_w"] * 0.48, REG_TORSO)
            fill_tapered_limb(buf, reg, cx - sh_span, shld_y + 2, cx - sh_span - 5, SOLE_Y - 4, arm_r, arm_r * 0.75, REG_ARMS)
            fill_tapered_limb(buf, reg, cx + sh_span, shld_y + 2, cx + sh_span + 5, SOLE_Y - 4, arm_r, arm_r * 0.75, REG_ARMS)
            fill_sculpted_hand(buf, reg, cx - sh_span - 5, SOLE_Y - 4, arm_r * 0.85, thumb_dir=1)
            fill_sculpted_hand(buf, reg, cx + sh_span + 5, SOLE_Y - 4, arm_r * 0.85, thumb_dir=-1)
            fill_tapered_limb(buf, reg, cx, neck_y, cx, shld_y + 2, max(2.0, sp["neck_w"]/2.0), max(2.4, sp["neck_w"]*0.55), REG_TORSO)
            fill_sculpted_head(buf, reg, cx, head_y, head_rx, head_ry, is_back=(direc == "up"))
            return add_1px_outline(buf), reg, {
                "cabeca": {"x": cx, "y": head_y}, "pescoco": {"x": cx, "y": neck_y},
                "ombroEsquerdo": {"x": cx - sh_span, "y": shld_y + 2}, "ombroDireito": {"x": cx + sh_span, "y": shld_y + 2},
                "cotoveloEsquerdo": {"x": cx - sh_span - 3, "y": (shld_y + SOLE_Y)//2}, "cotoveloDireito": {"x": cx + sh_span + 3, "y": (shld_y + SOLE_Y)//2},
                "pulsoEsquerdo": {"x": cx - sh_span - 5, "y": SOLE_Y - 4}, "pulsoDireito": {"x": cx + sh_span + 5, "y": SOLE_Y - 4},
                "centroTorax": {"x": cx, "y": (shld_y + hip_y)//2}, "cintura": {"x": cx, "y": hip_y - 3}, "quadril": {"x": cx, "y": hip_y},
                "joelhoEsquerdo": {"x": cx - sp["hip_w"]//2, "y": SOLE_Y - 5}, "joelhoDireito": {"x": cx + sp["hip_w"]//2, "y": SOLE_Y - 5},
                "tornozeloEsquerdo": {"x": cx - sp["hip_w"]//2 - 2, "y": SOLE_Y - 2}, "tornozeloDireito": {"x": cx + sp["hip_w"]//2 + 2, "y": SOLE_Y - 2},
                "pes": {"x": cx, "y": FEET_Y}
            }
        else:
            gy = SOLE_Y - 5
            flip = -1 if direc == "right" else 1
            head_x, neck_x, shld_x, hip_x, foot_x = cx - flip*int(H*0.28), cx - flip*int(H*0.16), cx - flip*int(H*0.10), cx + flip*int(H*0.11), cx + flip*int(H*0.34)
            fill_tapered_limb(buf, reg, hip_x, gy - 2, foot_x, gy - 1, leg_r, leg_r * 0.72, REG_LEGS)
            fill_tapered_limb(buf, reg, hip_x, gy + 1, foot_x - flip * 2, gy + 2, leg_r, leg_r * 0.72, REG_LEGS)
            fill_tapered_limb(buf, reg, shld_x, gy, hip_x, gy, max(4.2, sp["side_chest_w"]*0.42), max(4.0, sp["side_hip_w"]*0.40), REG_TORSO)
            fill_tapered_limb(buf, reg, neck_x, gy, shld_x, gy, max(2.2, sp["neck_w"]*0.38), max(3.0, sp["neck_w"]*0.45), REG_TORSO)
            fill_tapered_limb(buf, reg, shld_x, gy + 1, hip_x - flip * 2, gy + 4, arm_r, arm_r * 0.75, REG_ARMS)
            fill_sculpted_head(buf, reg, head_x, gy - 1, head_ry * 0.90, head_rx * 0.85, is_back=(direc == "up"))
            return add_1px_outline(buf), reg, {
                "cabeca": {"x": int(head_x), "y": gy - 1}, "pescoco": {"x": int(neck_x), "y": gy},
                "ombroEsquerdo": {"x": int(shld_x), "y": gy - 2}, "ombroDireito": {"x": int(shld_x), "y": gy + 2},
                "cotoveloEsquerdo": {"x": int((shld_x + hip_x)//2), "y": gy + 2}, "cotoveloDireito": {"x": int((shld_x + hip_x)//2), "y": gy + 3},
                "pulsoEsquerdo": {"x": int(hip_x - flip * 2), "y": gy + 4}, "pulsoDireito": {"x": int(hip_x - flip * 2), "y": gy + 4},
                "centroTorax": {"x": int((shld_x + hip_x)//2), "y": gy}, "cintura": {"x": int(hip_x - flip * 4), "y": gy}, "quadril": {"x": int(hip_x), "y": gy},
                "joelhoEsquerdo": {"x": int((hip_x + foot_x)//2), "y": gy + 1}, "joelhoDireito": {"x": int((hip_x + foot_x)//2), "y": gy - 1},
                "tornozeloEsquerdo": {"x": int(foot_x), "y": gy + 2}, "tornozeloDireito": {"x": int(foot_x), "y": gy - 1},
                "pes": {"x": cx, "y": FEET_Y}
            }

    ankle_y = SOLE_Y - 3
    hip_y = ankle_y - leg_h + bob_y
    waist_y = hip_y - int(torso_h * 0.34)
    chest_y = hip_y - int(torso_h * 0.68)
    shld_y = hip_y - torso_h + 2
    neck_y = shld_y - neck_h
    head_cy = neck_y - head_ry + 2

    cx = CENTER_X + lean_x
    is_side, is_back = direc in ("left", "right"), direc == "up"
    facing_sign = 1 if direc == "right" else -1
    light_side = "right" if direc == "right" else "left"
    arm_r, leg_r = max(1.9, sp["arm_w"] / 2.0), max(2.3, sp["leg_w"] / 2.0)

    if not is_side:
        leg_sep = max(4, int(round(sp["leg_w"] * 0.56 + sp["leg_gap"] * 0.5)))
        l_hip_x, r_hip_x = cx - leg_sep, cx + leg_sep
        l_knee_x, r_knee_x = l_hip_x + (l_leg_dx // 2), r_hip_x + (r_leg_dx // 2)
        l_knee_y, r_knee_y = (hip_y + ankle_y) // 2 + (l_leg_dy // 2), (hip_y + ankle_y) // 2 + (r_leg_dy // 2)
        l_ank_x, r_ank_x = l_hip_x + (l_leg_dx // 2), r_hip_x + (r_leg_dx // 2)
        l_ank_y, r_ank_y = min(ankle_y, ankle_y + l_leg_dy), min(ankle_y, ankle_y + r_leg_dy)

        l_sh_x, r_sh_x = cx - int(round(sp["shld_w"] * 0.46)), cx + int(round(sp["shld_w"] * 0.46))
        sh_socket_y = shld_y + 2
        upper_arm = sp["arm_len"] // 2; fore_arm = sp["arm_len"] - upper_arm
        l_elb_x, l_elb_y = l_sh_x - 1 + l_elb_dx, sh_socket_y + upper_arm + l_elb_dy + (l_arm_dy // 2)
        l_wrs_x, l_wrs_y = l_elb_x - 1 + (l_arm_dx - l_elb_dx) // 2, l_elb_y + fore_arm + (l_arm_dy - l_elb_dy)
        r_elb_x, r_elb_y = r_sh_x + 1 + r_elb_dx, sh_socket_y + upper_arm + r_elb_dy + (r_arm_dy // 2)
        r_wrs_x, r_wrs_y = r_elb_x + 1 + (r_arm_dx - r_elb_dx) // 2, r_elb_y + fore_arm + (r_arm_dy - r_elb_dy)

        fill_tapered_limb(buf, reg, l_hip_x, hip_y, l_knee_x, l_knee_y, leg_r * 1.05, leg_r * 0.86, REG_LEGS, light_side=light_side)
        fill_tapered_limb(buf, reg, l_knee_x, l_knee_y, l_ank_x, l_ank_y, leg_r * 0.86, max(1.8, leg_r * 0.68), REG_LEGS, light_side=light_side)
        fill_sculpted_foot(buf, reg, l_ank_x, l_ank_y, sp["leg_w"] + 1, facing_sign=0, light_side=light_side)
        fill_tapered_limb(buf, reg, r_hip_x, hip_y, r_knee_x, r_knee_y, leg_r * 1.05, leg_r * 0.86, REG_LEGS, light_side=light_side)
        fill_tapered_limb(buf, reg, r_knee_x, r_knee_y, r_ank_x, r_ank_y, leg_r * 0.86, max(1.8, leg_r * 0.68), REG_LEGS, light_side=light_side)
        fill_sculpted_foot(buf, reg, r_ank_x, r_ank_y, sp["leg_w"] + 1, facing_sign=0, light_side=light_side)

        fill_tapered_limb(buf, reg, l_sh_x, sh_socket_y, l_elb_x, l_elb_y, arm_r, arm_r * 0.84, REG_ARMS, light_side=light_side)
        fill_tapered_limb(buf, reg, l_elb_x, l_elb_y, l_wrs_x, l_wrs_y, arm_r * 0.82, max(1.5, arm_r * 0.68), REG_ARMS, light_side=light_side)
        fill_sculpted_hand(buf, reg, l_wrs_x, l_wrs_y, max(1.7, arm_r * 0.78), thumb_dir=1, light_side=light_side)
        fill_tapered_limb(buf, reg, r_sh_x, sh_socket_y, r_elb_x, r_elb_y, arm_r, arm_r * 0.84, REG_ARMS, light_side=light_side)
        fill_tapered_limb(buf, reg, r_elb_x, r_elb_y, r_wrs_x, r_wrs_y, arm_r * 0.82, max(1.5, arm_r * 0.68), REG_ARMS, light_side=light_side)
        fill_sculpted_hand(buf, reg, r_wrs_x, r_wrs_y, max(1.7, arm_r * 0.78), thumb_dir=-1, light_side=light_side)

        for y in range(neck_y + 1, hip_y + 4):
            if y < shld_y + 2:
                u = (y - (neck_y + 1)) / max(1.0, (shld_y + 2) - (neck_y + 1))
                hw = (sp["neck_w"] * 0.50) * (1.0 - u) + (sp["shld_w"] * 0.50) * u
            else:
                t = (y - (shld_y + 2)) / max(1.0, (hip_y - (shld_y + 2)))
                if t < 0.32: u = t / 0.32; hw = (sp["shld_w"]*0.50)*(1-u) + (sp["chest_w"]*0.50)*u
                elif t < 0.66: u = (t - 0.32) / 0.34; hw = (sp["chest_w"]*0.50)*(1-u) + (sp["waist_w"]*0.50)*u
                else:
                    u = min(1.0, (t - 0.66) / 0.34); hw = (sp["waist_w"]*0.50)*(1-u) + (sp["hip_w"]*0.50)*u
                    if t > 1.0: hw *= max(0.55, 1.0 - (t - 1.0) * 1.45)
            for x in range(max(1, int(round(cx - hw))), min(CANVAS_W - 2, int(round(cx + hw))) + 1):
                nx = (x - cx) / max(1.0, hw)
                lit = -0.58 * nx - 0.32 * ((y - shld_y) / max(1.0, torso_h) - 0.32) - (0.14 if is_back else 0.0)
                buf[y, x] = 5 if (not is_back and lit > 0.64) else (4 if lit > 0.28 else (3 if lit > -0.15 else (2 if lit > -0.55 else 1)))
                reg[y, x] = REG_TORSO

        if not is_back:
            if sp["bust_curve"] > 0:
                by, br = chest_y + 2, max(2, sp["chest_w"] // 6)
                for sx in (-1, 1):
                    bx = cx + sx * max(2, sp["chest_w"] // 4)
                    for dx_b in range(-br, br + 1):
                        if 1 <= bx + dx_b < CANVAS_W - 1 and buf[by + 1, bx + dx_b] > 0: buf[by + 1, bx + dx_b] = 2
                        if 1 <= bx + dx_b < CANVAS_W - 1 and buf[by - 1, bx + dx_b] > 0: buf[by - 1, bx + dx_b] = 4
            elif sp["muscle_def"] >= 1:
                for dx_m in range(-sp["chest_w"] // 3, sp["chest_w"] // 3 + 1):
                    if abs(dx_m) > 1 and buf[chest_y + 2, cx + dx_m] > 0: buf[chest_y + 2, cx + dx_m] = 2
                if sp["muscle_def"] >= 2:
                    for y_ab in range(chest_y + 3, waist_y + 2):
                        if buf[y_ab, cx] > 0: buf[y_ab, cx] = 2
            elif sp["belly_round"] > 0:
                for dx_r in range(-sp["waist_w"] // 4, sp["waist_w"] // 4 + 1):
                    if buf[waist_y + 2, cx + dx_r] > 0: buf[waist_y + 2, cx + dx_r] = 2
        else:
            for y_sp in range(shld_y + 2, waist_y + 2):
                if buf[y_sp, cx] > 0: buf[y_sp, cx] = 2

        hcx = cx + head_tilt_x
        fill_tapered_limb(buf, reg, hcx, neck_y - 1, cx, shld_y + 2, max(2.2, sp["neck_w"] * 0.48), max(2.5, sp["neck_w"] * 0.56), REG_TORSO, light_side=light_side)
        fill_tapered_limb(buf, reg, hcx - head_rx, head_cy - 1, hcx - head_rx, head_cy + 2, 1.8, 1.6, REG_HEAD, light_side=light_side)
        fill_tapered_limb(buf, reg, hcx + head_rx, head_cy - 1, hcx + head_rx, head_cy + 2, 1.8, 1.6, REG_HEAD, light_side=light_side)
        fill_sculpted_head(buf, reg, hcx, head_cy, head_rx, head_ry, is_back=is_back, is_side=False, light_side=light_side)

        anchors = {
            "cabeca": {"x": int(hcx), "y": int(head_cy)}, "pescoco": {"x": int(cx), "y": int(neck_y)},
            "ombroEsquerdo": {"x": int(l_sh_x), "y": int(sh_socket_y)}, "ombroDireito": {"x": int(r_sh_x), "y": int(sh_socket_y)},
            "cotoveloEsquerdo": {"x": int(l_elb_x), "y": int(l_elb_y)}, "cotoveloDireito": {"x": int(r_elb_x), "y": int(r_elb_y)},
            "pulsoEsquerdo": {"x": int(l_wrs_x), "y": int(l_wrs_y)}, "pulsoDireito": {"x": int(r_wrs_x), "y": int(r_wrs_y)},
            "centroTorax": {"x": int(cx), "y": int(chest_y)}, "cintura": {"x": int(cx), "y": int(waist_y)},
            "quadril": {"x": int(cx), "y": int(hip_y)},
            "joelhoEsquerdo": {"x": int(l_knee_x), "y": int(l_knee_y)}, "joelhoDireito": {"x": int(r_knee_x), "y": int(r_knee_y)},
            "tornozeloEsquerdo": {"x": int(l_ank_x), "y": int(l_ank_y)}, "tornozeloDireito": {"x": int(r_ank_x), "y": int(r_ank_y)},
            "pes": {"x": int(CENTER_X), "y": int(FEET_Y)}
        }
    else:
        back_leg_x, front_leg_x = cx - facing_sign * (1 - l_leg_dx), cx + facing_sign * (1 + r_leg_dx)
        back_knee_x, front_knee_x = cx + facing_sign * (l_leg_dx // 2 + l_knee_fwd), cx + facing_sign * (r_leg_dx // 2 + r_knee_fwd + 1)
        back_knee_y, front_knee_y = (hip_y + ankle_y) // 2 + (l_leg_dy // 2), (hip_y + ankle_y) // 2 + (r_leg_dy // 2)
        back_ank_y, front_ank_y = min(ankle_y, ankle_y + l_leg_dy), min(ankle_y, ankle_y + r_leg_dy)

        sh_x, sh_socket_y = cx, shld_y + 2
        upper_arm = sp["arm_len"] // 2; fore_arm = sp["arm_len"] - upper_arm
        back_elb_x, back_elb_y = sh_x + facing_sign * (l_elb_dx + l_arm_dx // 2), sh_socket_y + upper_arm + l_elb_dy + (l_arm_dy // 2)
        back_wrs_x, back_wrs_y = back_elb_x + facing_sign * (l_arm_dx - l_elb_dx // 2), back_elb_y + fore_arm + (l_arm_dy - l_elb_dy)
        front_elb_x, front_elb_y = sh_x + facing_sign * (r_elb_dx + r_arm_dx // 2), sh_socket_y + upper_arm + r_elb_dy + (r_arm_dy // 2)
        front_wrs_x, front_wrs_y = front_elb_x + facing_sign * (r_arm_dx - r_elb_dx // 2), front_elb_y + fore_arm + (r_arm_dy - r_elb_dy)

        fill_tapered_limb(buf, reg, sh_x, sh_socket_y, back_elb_x, back_elb_y, arm_r * 0.92, arm_r * 0.78, REG_ARMS, light_side=light_side)
        fill_tapered_limb(buf, reg, back_elb_x, back_elb_y, back_wrs_x, back_wrs_y, arm_r * 0.78, max(1.5, arm_r * 0.65), REG_ARMS, light_side=light_side)
        fill_sculpted_hand(buf, reg, back_wrs_x, back_wrs_y, max(1.6, arm_r * 0.72), thumb_dir=facing_sign, light_side=light_side)

        fill_tapered_limb(buf, reg, cx, hip_y, back_knee_x, back_knee_y, leg_r * 0.96, leg_r * 0.80, REG_LEGS, light_side=light_side)
        fill_tapered_limb(buf, reg, back_knee_x, back_knee_y, back_leg_x, back_ank_y, leg_r * 0.80, max(1.8, leg_r * 0.65), REG_LEGS, light_side=light_side)
        fill_sculpted_foot(buf, reg, back_leg_x, back_ank_y, sp["leg_w"] + 1, facing_sign=facing_sign, light_side=light_side)

        for y in range(neck_y + 1, hip_y + 4):
            if y < shld_y + 2:
                u = (y - (neck_y + 1)) / max(1.0, (shld_y + 2) - (neck_y + 1))
                hw = (sp["neck_w"] * 0.42) * (1.0 - u) + (sp["side_chest_w"] * 0.50) * u
                front_ext = back_ext = 0.0
            else:
                t = (y - (shld_y + 2)) / max(1.0, (hip_y - (shld_y + 2)))
                hw = sp["side_chest_w"] * 0.50 if t < 0.5 else sp["side_hip_w"] * 0.50
                front_ext = (sp["bust_curve"] * 1.1 + sp["muscle_def"] * 0.6 if 0.14 <= t <= 0.48 else 0.0) + (sp["belly_round"] * 1.4 if 0.42 <= t <= 0.86 else 0.0)
                back_ext = 1.6 if (0.64 <= t <= 1.0 and gender == "female") else 0.0
            xf, xb = cx + facing_sign * (hw + front_ext), cx - facing_sign * (hw + back_ext)
            for x in range(max(1, int(round(min(xf, xb)))), min(CANVAS_W - 2, int(round(max(xf, xb)))) + 1):
                nx = (x - cx) / max(1.0, hw)
                lit = (0.62 * nx if direc == "right" else -0.62 * nx) - 0.28 * ((y - shld_y) / max(1.0, torso_h) - 0.35)
                buf[y, x] = 5 if lit > 0.64 else (4 if lit > 0.28 else (3 if lit > -0.15 else (2 if lit > -0.55 else 1)))
                reg[y, x] = REG_TORSO

        fill_tapered_limb(buf, reg, cx, hip_y, front_knee_x, front_knee_y, leg_r * 1.02, leg_r * 0.85, REG_LEGS, light_side=light_side)
        fill_tapered_limb(buf, reg, front_knee_x, front_knee_y, front_leg_x, front_ank_y, leg_r * 0.85, max(1.8, leg_r * 0.68), REG_LEGS, light_side=light_side)
        fill_sculpted_foot(buf, reg, front_leg_x, front_ank_y, sp["leg_w"] + 1, facing_sign=facing_sign, light_side=light_side)

        hcx = cx + head_tilt_x
        fill_tapered_limb(buf, reg, hcx, neck_y - 1, cx, shld_y + 2, max(2.0, sp["neck_w"] * 0.42), max(2.4, sp["neck_w"] * 0.50), REG_TORSO, light_side=light_side)
        fill_sculpted_head(buf, reg, hcx, head_cy, head_rx * 0.92, head_ry, is_back=False, is_side=True, facing_sign=facing_sign, light_side=light_side)

        fill_tapered_limb(buf, reg, sh_x, sh_socket_y, front_elb_x, front_elb_y, arm_r, arm_r * 0.84, REG_ARMS, light_side=light_side)
        fill_tapered_limb(buf, reg, front_elb_x, front_elb_y, front_wrs_x, front_wrs_y, arm_r * 0.82, max(1.5, arm_r * 0.68), REG_ARMS, light_side=light_side)
        fill_sculpted_hand(buf, reg, front_wrs_x, front_wrs_y, max(1.7, arm_r * 0.76), thumb_dir=facing_sign, light_side=light_side)

        anchors = {
            "cabeca": {"x": int(hcx), "y": int(head_cy)}, "pescoco": {"x": int(cx), "y": int(neck_y)},
            "ombroEsquerdo": {"x": int(sh_x), "y": int(sh_socket_y)}, "ombroDireito": {"x": int(sh_x), "y": int(sh_socket_y)},
            "cotoveloEsquerdo": {"x": int(back_elb_x), "y": int(back_elb_y)}, "cotoveloDireito": {"x": int(front_elb_x), "y": int(front_elb_y)},
            "pulsoEsquerdo": {"x": int(back_wrs_x), "y": int(back_wrs_y)}, "pulsoDireito": {"x": int(front_wrs_x), "y": int(front_wrs_y)},
            "centroTorax": {"x": int(cx), "y": int(chest_y)}, "cintura": {"x": int(cx), "y": int(waist_y)},
            "quadril": {"x": int(cx), "y": int(hip_y)},
            "joelhoEsquerdo": {"x": int(back_knee_x), "y": int(back_knee_y)}, "joelhoDireito": {"x": int(front_knee_x), "y": int(front_knee_y)},
            "tornozeloEsquerdo": {"x": int(back_leg_x), "y": int(back_ank_y)}, "tornozeloDireito": {"x": int(front_leg_x), "y": int(front_ank_y)},
            "pes": {"x": int(CENTER_X), "y": int(FEET_Y)}
        }

    return add_1px_outline(buf), reg, anchors

def generate_all_v3_bodies(proj_root):
    base_rel = "public/assets/sprites/characters/human_bases_v3"
    entries = []
    height_audit = {}
    max_standing_y = 0

    for (gender, fmt), sp in MODEL_SPECS.items():
        mk = f"{gender}_{fmt}"
        height_audit[mk] = {}
        for anim, n_frames in ANIM_CYCLES.items():
            heights_anim = []
            for direc in ("down", "up", "left", "right"):
                rel_dir = f"{base_rel}/{gender}/{fmt}/{anim}/{direc}"
                os.makedirs(os.path.join(proj_root, rel_dir), exist_ok=True)
                for f_idx in range(n_frames):
                    rgba, _, anchors = render_body_v3_frame(gender, fmt, anim, direc, f_idx)
                    fn = f"body_v3_{gender}_{fmt}_{anim}_{direc}_{f_idx+1:02d}.png"
                    rel_fisico = f"{rel_dir}/{fn}"
                    full_p = os.path.join(proj_root, rel_fisico)
                    Image.fromarray(rgba, mode="RGBA").save(full_p, format="PNG")
                    ys, xs = np.where(rgba[:, :, 3] > 0)
                    y_bottom = int(ys.max())
                    if anim != "death": max_standing_y = max(max_standing_y, y_bottom)
                    area_box = {"x": int(xs.min()), "y": int(ys.min()), "largura": int(xs.max() - xs.min() + 1), "altura": y_bottom - int(ys.min()) + 1}
                    margins = {"esquerda": int(xs.min()), "direita": CANVAS_W - 1 - int(xs.max()), "superior": int(ys.min()), "inferior": CANVAS_H - 1 - y_bottom}
                    heights_anim.append(area_box["altura"])
                    entries.append({
                        "id": f"human_base_v3_{gender}_{fmt}_{anim}_{direc}_{f_idx+1:02d}",
                        "genero": gender, "formatoCorpo": fmt, "formatoSistemaCorrespondente": sp["sys_fmt"],
                        "animacao": anim, "direcao": direc, "quadroIndice": f_idx + 1, "totalQuadrosCiclo": n_frames,
                        "caminho": rel_fisico.replace("public/", "", 1), "caminhoFisico": rel_fisico,
                        "dimensoes": {"largura": CANVAS_W, "altura": CANVAS_H}, "areaOcupada": area_box, "margemTransparente": margins,
                        "ancoraFisica": {"x": 0.5, "y": round(FEET_Y / CANVAS_H, 4), "linhaPesPx": FEET_Y, "yInferiorRealPx": y_bottom},
                        "ancorasAnatomicas": anchors, "rigCompativel": sp["rig_id"],
                        "cabecaLisaSemTracosFaciais": True, "costasSemRosto": True, "disponivelParaJogo": False,
                        "estadoValidacao": "aprovado_prototipo_v3", "sha256": hashlib.sha256(open(full_p, "rb").read()).hexdigest()
                    })
            height_audit[mk][anim] = {"minAltura": min(heights_anim), "maxAltura": max(heights_anim)}

    manifest = {
        "versao": 3, "etapa": "24.10.1",
        "descricao": "Corpos-base humanos corrigidos (v3) em 96x96 HD Pixel Art: pés alinhados em y<=88, trapézio/ombros integrados, braços conectados em death, walk 4-frames sem duplicação, attack/damage articulados, cabeças lisas e costas limpas.",
        "canvasPadrao": {"largura": CANVAS_W, "altura": CANVAS_H, "linhaPesPx": FEET_Y, "maxYInferiorEmPe": max_standing_y, "ancoraFisica": {"x": 0.5, "y": round(FEET_Y / CANVAS_H, 4)}},
        "originaisPreservadosEm": ["public/assets/sprites/characters/human_bases/", "public/assets/sprites/characters/human_bases_v2/"],
        "totalModelos": len(MODEL_SPECS), "totalAssets": len(entries), "ciclosPorAnimacao": ANIM_CYCLES,
        "auditoriaAlturaPorModelo": height_audit,
        "especificacoesAnatomicas": {f"{g}_{f}": sp for (g, f), sp in MODEL_SPECS.items()},
        "assets": entries
    }
    mf_rel = "src/data/character/human_bases_v3_manifest.json"
    with open(os.path.join(proj_root, mf_rel), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False); f.write("\n")

    out_prev = os.path.join(proj_root, "docs/visual_previews_etapa24_10_1")
    os.makedirs(out_prev, exist_ok=True)
    by_key = {(e["genero"], e["formatoCorpo"], e["animacao"], e["direcao"], e["quadroIndice"]): e for e in entries}
    cols_spec = [("idle","down",1,"IDLE D"),("idle","up",1,"IDLE U"),("idle","left",1,"IDLE L"),("idle","right",1,"IDLE R"),
                 ("walk","right",1,"WLK R1"),("walk","right",2,"WLK R2"),("attack","down",2,"ATK D2"),("attack","right",2,"ATK R2"),
                 ("damage","down",1,"DMG D1"),("death","down",1,"DTH 1"),("death","down",2,"DTH 2")]
    cw, ch, lw = 104, 118, 156
    models_order = [("male", f) for f in ("slim","normal","athletic","robust","giant")] + [("female", f) for f in ("slim","normal","athletic","robust","giant")]
    sheet = Image.new("RGBA", (lw + len(cols_spec)*cw + 20, 64 + len(models_order)*ch + 16), (20, 26, 38, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text((14, 14), f"ETAPA 24.10.1 — CORPOS HUMANOS CORRIGIDOS V3 (96x96 | PES Y<=88 | OMBROS/MAOS/PES ESCULPIDOS | 4-FRAME WALK UNICO | {len(entries)} PNGs)", fill=(253, 230, 138, 255))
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
            draw.line([bx + 2, ry + 2 + FEET_Y, bx + 98, ry + 2 + FEET_Y], fill=(34, 197, 94, 180), width=1)
            draw.text((bx + 4, ry + 100), f"h={e['areaOcupada']['altura']} y={e['ancoraFisica']['yInferiorRealPx']}", fill=(148, 163, 184, 255))
    insp_rel = "docs/visual_previews_etapa24_10_1/corpos_corrigidos_v3_inspecao.png"
    sheet.save(os.path.join(proj_root, insp_rel), format="PNG")
    return {"totalAssets": len(entries), "maxStandingY": max_standing_y, "manifesto": mf_rel, "inspecao": insp_rel}

if __name__ == "__main__":
    print(generate_all_v3_bodies(sys.argv[1] if len(sys.argv) > 1 else "."))
