#!/usr/bin/env python3
"""
Etapa 24.6 — Extração, Separação e Organização Lossless dos Assets da Folha de Referência
Roronoa Zoro (Versão Wano com Bandana).

Garantias:
- Preserva 100% dos pixels RGB originais (sem redraw, sem filtros, sem interpolação, sem alteração de paleta).
- Remove ruído residual de fundo (alpha 1..15) preservando contornos escuros e borda anti-aliased de 1px
  exclusiva por componente (Voronoi nearest-component, impedindo vazamento entre sprites vizinhos).
- Classifica honestamente peças compostas ou fundidas como `revisao_manual`.
- Gera manifesto JSON, relatório de auditoria JSON e folha visual de inspeção sobre quadriculado de transparência.
"""
import os
import sys
import json
import hashlib
from collections import Counter
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

def build_voronoi_component_map(alpha_arr, core_thresh=128):
    core = alpha_arr >= core_thresh
    labeled, n = ndimage.label(core, structure=np.ones((3, 3)))
    dist, indices = ndimage.distance_transform_edt(~core, return_indices=True)
    nearest_label = labeled[indices[0], indices[1]]
    return labeled, dist, nearest_label

def extract_component_ids(arr, labeled, dist, nearest_label, comp_ids, edge_alpha_min=24, edge_dist_max=1.5):
    comp_set = np.isin(labeled, comp_ids)
    halo = (dist > 0) & (dist <= edge_dist_max) & np.isin(nearest_label, comp_ids) & (arr[:, :, 3] >= edge_alpha_min)
    mask = comp_set | halo
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = np.zeros((y1 - y0, x1 - x0, 4), dtype=np.uint8)
    sub_mask = mask[y0:y1, x0:x1]
    crop[sub_mask] = arr[y0:y1, x0:x1][sub_mask]
    return crop, (x0, y0, x1, y1), sub_mask

def place_on_canvas(crop, pad=2, fixed_size=None, align_bottom_y=None):
    h, w = crop.shape[:2]
    if fixed_size is not None:
        cw, ch = fixed_size
        canvas = np.zeros((ch, cw, 4), dtype=np.uint8)
        ox = max(0, (cw - w) // 2)
        if align_bottom_y is not None:
            oy = max(0, align_bottom_y - h)
        else:
            oy = max(0, (ch - h) // 2)
        copy_w = min(w, cw - ox)
        copy_h = min(h, ch - oy)
        canvas[oy:oy + copy_h, ox:ox + copy_w] = crop[:copy_h, :copy_w]
        return canvas, {"x": ox, "y": oy, "largura": copy_w, "altura": copy_h}, {
            "esquerda": ox,
            "direita": cw - (ox + copy_w),
            "superior": oy,
            "inferior": ch - (oy + copy_h)
        }
    cw, ch = w + pad * 2, h + pad * 2
    canvas = np.zeros((ch, cw, 4), dtype=np.uint8)
    canvas[pad:pad + h, pad:pad + w] = crop
    return canvas, {"x": pad, "y": pad, "largura": w, "altura": h}, {
        "esquerda": pad,
        "direita": pad,
        "superior": pad,
        "inferior": pad
    }

def find_components_in_region(labeled, x0, y0, x1, y1, min_area=20):
    sub = labeled[y0:y1, x0:x1]
    ids, counts = np.unique(sub, return_counts=True)
    res = []
    for cid, cnt in zip(ids, counts):
        if cid == 0 or cnt < min_area:
            continue
        ys, xs = np.where(labeled == cid)
        cx, cy = xs.mean(), ys.mean()
        if x0 <= cx < x1 and y0 <= cy < y1:
            res.append((int(cid), int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1, int(cnt)))
    return res

def count_skin_pixels(crop):
    m = crop[:, :, 3] >= 128
    if not m.any():
        return 0
    r = crop[:, :, 0][m].astype(int)
    g = crop[:, :, 1][m].astype(int)
    b = crop[:, :, 2][m].astype(int)
    return int(((r > 160) & (g > 95) & (g < 215) & (b < 165) & (r - g > 15) & (g - b > 10)).sum())

def run_extraction(source_png, out_root):
    im = Image.open(source_png).convert("RGBA")
    arr = np.array(im)
    labeled, dist, nearest_label = build_voronoi_component_map(arr[:, :, 3], core_thresh=128)

    base_rel = "public/assets/sprites/characters/zoro_wano"
    dirs = [
        "body", "hair", "headgear", "face", "top", "bottom",
        "footwear", "accessories", "weapons", "effects",
        "animations/idle", "animations/walk", "animations/run",
        "animations/attack", "animations/damage", "animations/death",
        "reference"
    ]
    for d in dirs:
        os.makedirs(os.path.join(out_root, base_rel, d), exist_ok=True)

    with open(os.path.join(out_root, base_rel, "body/README.md"), "w", encoding="utf-8") as f:
        f.write(
            "# 01 — Corpos e Características Raciais (`body/`)\n\n"
            "A folha de referência `133681.png` (Roronoa Zoro — Wano) **não contém um corpo-base nu/isolado**.\n"
            "Todos os sprites de corpo inteiro presentes na folha são personagens completos vestidos e foram preservados em `animations/`.\n"
            "Conforme as regras da Etapa 24.6, nenhum personagem completo foi classificado artificialmente como `body`.\n"
        )

    extracted = []

    def save_asset(
        asset_id, nome, categoria, camada, subdir, filename, comp_ids,
        direcao="indeterminada", frames=1, estado_validacao="aprovado",
        observacoes="", fixed_size=None, align_bottom_y=None,
        ancora_info=None, rig_compativel="humanoide_padrao"
    ):
        res = extract_component_ids(arr, labeled, dist, nearest_label, comp_ids)
        assert res is not None, f"Failed to extract {asset_id} from comps {comp_ids}"
        crop, src_bbox, _ = res
        canvas, content_box, margins = place_on_canvas(
            crop, pad=2, fixed_size=fixed_size, align_bottom_y=align_bottom_y
        )
        rel_path = f"{base_rel}/{subdir}/{filename}"
        full_path = os.path.join(out_root, rel_path)
        Image.fromarray(canvas, mode="RGBA").save(full_path, format="PNG")

        alpha_ch = canvas[:, :, 3]
        transp_px = int((alpha_ch == 0).sum())
        opaque_px = int((alpha_ch >= 128).sum())
        haze_px = int(((alpha_ch > 0) & (alpha_ch < 24)).sum())
        sha256 = hashlib.sha256(open(full_path, "rb").read()).hexdigest()

        entry = {
            "id": asset_id,
            "nome": nome,
            "categoria": categoria,
            "camada": camada,
            "caminho": rel_path.replace("public/", "", 1),
            "caminhoFisico": rel_path,
            "dimensoes": {"largura": int(canvas.shape[1]), "altura": int(canvas.shape[0])},
            "posicaoConteudo": content_box,
            "margemTransparente": margins,
            "origemFolhaBBox": {"x0": src_bbox[0], "y0": src_bbox[1], "x1": src_bbox[2], "y1": src_bbox[3]},
            "direcao": direcao,
            "frames": frames,
            "ancora": ancora_info or {
                "estado": "pendente_calibracao",
                "origemX": None,
                "origemY": None,
                "pontoAncora": None
            },
            "rig": rig_compativel,
            "compatibilidade": {
                "racasCompativeis": ["humano"],
                "rigsCompativeis": [rig_compativel],
                "formatosCorpoCompativeis": ["padrao"],
                "prontoParaIntegracaoAutomatica": False,
                "motivoNaoAutomatico": "Resolução nativa da folha de referência (>64px) e âncora pendente de calibração para o grid 64x64 do rig."
            },
            "estadoValidacao": estado_validacao,
            "origem": "133681.png (Folha de referência Roronoa Zoro Wano)",
            "observacoes": observacoes,
            "auditoria": {
                "modo": "RGBA",
                "pixelsTransparentes": transp_px,
                "pixelsOpacos": opaque_px,
                "pixelsHazeResidual": haze_px,
                "transparenciaValida": transp_px > 0 and opaque_px > 0 and haze_px == 0,
                "sha256": sha256
            }
        }
        extracted.append(entry)
        return entry

    # 02 — CABELOS
    right_hair_specs = [
        ("zoro_hair_green_short_01", "Cabelo Verde Curto Frontal 01", (1124, 38, 1215, 109), "baixo", "hair_green_short_01.png"),
        ("zoro_hair_green_short_02", "Cabelo Verde Curto Frontal 02", (1222, 38, 1304, 109), "baixo", "hair_green_short_02.png"),
        ("zoro_hair_green_back_03",  "Cabelo Verde Traseiro 03",      (1126, 106, 1216, 190), "cima", "hair_green_back_03.png"),
        ("zoro_hair_green_back_04",  "Cabelo Verde Volumoso 04",      (1224, 109, 1314, 196), "cima", "hair_green_back_04.png"),
        ("zoro_hair_green_side_05",  "Cabelo Verde Lateral 05",       (1434, 228, 1520, 310), "esquerda", "hair_green_side_05.png"),
    ]
    for aid, nome, (x0, y0, x1, y1), direc, fn in right_hair_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=500)
        cids = [c[0] for c in comps]
        crop_tmp, _, _ = extract_component_ids(arr, labeled, dist, nearest_label, cids)
        spx = count_skin_pixels(crop_tmp)
        status = "revisao_manual" if spx >= 30 else "aprovado"
        obs = (
            f"Contém pequena borda de pele/orelha ({spx} px) — requer limpeza manual antes da integração modular."
            if status == "revisao_manual"
            else "Peça de cabelo isolada com contornos limpos; âncora pendente de calibração no rig 64x64."
        )
        save_asset(aid, nome, "hair", "hair", "hair", fn, cids, direcao=direc, estado_validacao=status, observacoes=obs)

    mid_comps = find_components_in_region(labeled, 755, 5, 1105, 995, min_area=500)
    mid_comps.sort(key=lambda c: (c[2] // 85, c[1]))
    assert len(mid_comps) == 30, f"Expected 30 middle hair comps, got {len(mid_comps)}"
    for idx, (cid, x0, y0, x1, y1, area) in enumerate(mid_comps, 1):
        crop_tmp, _, _ = extract_component_ids(arr, labeled, dist, nearest_label, [cid])
        spx = count_skin_pixels(crop_tmp)
        row_num = (idx - 1) // 3 + 1
        col_num = (idx - 1) % 3 + 1
        if spx >= 15:
            status = "revisao_manual"
            if row_num >= 9 and col_num == 1:
                fn = f"hair_bandana_profile_composite_r{row_num:02d}_c{col_num}.png"
                nome = f"Cabelo + Bandana Verde + Perfil Facial (L{row_num}C{col_num})"
                obs = f"Sprite composto contendo cabelo, bandana verde e perfil facial ({spx} px de pele) — não é peça pura de cabelo."
                direc = "direita"
            elif spx >= 100:
                fn = f"hair_face_profile_composite_r{row_num:02d}_c{col_num}.png"
                nome = f"Cabelo + Perfil Facial/Orelha (L{row_num}C{col_num})"
                obs = f"Sprite composto contendo cabelo e rosto/orelha/brincos fundidos ({spx} px de pele) — requer separação manual."
                direc = "direita"
            else:
                fn = f"hair_green_ear_edge_r{row_num:02d}_c{col_num}.png"
                nome = f"Cabelo Verde com Borda de Orelha (L{row_num}C{col_num})"
                obs = f"Cabelo com pequena porção de orelha acoplada ({spx} px de pele) — revisão manual recomendada."
                direc = "indeterminada"
        else:
            status = "aprovado"
            fn = f"hair_green_variant_r{row_num:02d}_c{col_num}.png"
            nome = f"Cabelo Verde Variação (L{row_num}C{col_num})"
            obs = "Variação isolada de cabelo verde sem pele/rosto acoplado; direção e âncora pendentes de calibração."
            direc = "indeterminada"

        save_asset(
            f"zoro_hair_mid_r{row_num:02d}_c{col_num}", nome, "hair", "hair", "hair", fn, [cid],
            direcao=direc, estado_validacao=status, observacoes=obs
        )

    # 03 — BANDANAS
    bandana_specs = [
        ("zoro_headgear_wano_bandana_01", "Bandana Preta Wano — Perfil Esquerdo 01", (1344, 36, 1432, 115), "esquerda", "headgear_wano_bandana_01.png"),
        ("zoro_headgear_wano_bandana_02", "Bandana Preta Wano — Perfil/Nó 02",       (1446, 36, 1534, 117), "esquerda", "headgear_wano_bandana_02.png"),
        ("zoro_headgear_wano_bandana_03", "Bandana Preta Wano — Traseira/Nó 03",     (1343, 115, 1432, 203), "cima",     "headgear_wano_bandana_03.png"),
        ("zoro_headgear_wano_bandana_04", "Bandana Preta Wano — Direita/Nó 04",      (1436, 120, 1532, 201), "direita",  "headgear_wano_bandana_04.png"),
    ]
    for aid, nome, (x0, y0, x1, y1), direc, fn in bandana_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=500)
        save_asset(
            aid, nome, "headgear", "headgear", "headgear", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao="aprovado",
            observacoes="Bandana preta Wano isolada com contornos intactos; âncora pendente de calibração."
        )

    # 04 — ROSTOS, OLHOS E MARCAS FACIAIS
    face_specs = [
        ("zoro_face_neutral_01",     "Rosto Zoro Neutro/Determinado com Cicatriz", (1124, 240, 1187, 306), "head",     "baixo", "face_zoro_neutral_01.png",     "Cabeça/rosto frontal completo com cicatriz no olho esquerdo."),
        ("zoro_face_closed_eyes_02", "Rosto Zoro Olhos Fechados com Cicatriz",     (1192, 240, 1255, 306), "head",     "baixo", "face_zoro_closed_eyes_02.png", "Cabeça/rosto frontal de olhos fechados com cicatriz preservada."),
        ("zoro_face_angry_shout_03", "Rosto Zoro Grito/Fúria com Cicatriz",        (1261, 240, 1327, 305), "head",     "baixo", "face_zoro_angry_shout_03.png", "Cabeça/rosto frontal expressão de combate/grito com cicatriz."),
        ("zoro_face_smirk_scar_04",  "Rosto Zoro Sorriso Intenso com Cicatriz",    (1338, 238, 1406, 305), "head",     "baixo", "face_zoro_smirk_scar_04.png",  "Cabeça/rosto frontal expressão intensa com cicatriz vertical."),
        ("zoro_eyes_determined_01",  "Par de Olhos Determinados 01",               (1126, 310, 1185, 330), "eyes",     "baixo", "eyes_zoro_determined_pair_01.png", "Par independente de olhos alinhado sob o rosto neutro."),
        ("zoro_eyes_closed_02",      "Olho/Expressão Fechada 02",                  (1198, 310, 1238, 330), "eyes",     "baixo", "eyes_zoro_closed_02.png",      "Expressão ocular fechada independente."),
        ("zoro_eyes_glare_03",       "Olho/Expressão Intensa 03",                  (1264, 310, 1302, 330), "eyes",     "baixo", "eyes_zoro_glare_03.png",       "Expressão ocular agressiva independente."),
        ("zoro_eyes_narrow_04",      "Olho/Expressão Estreita 04",                 (1314, 310, 1349, 330), "eyes",     "baixo", "eyes_zoro_narrow_04.png",      "Expressão ocular semicerrada independente."),
        ("zoro_eyes_intense_05",     "Olho/Expressão Focada 05",                   (1361, 310, 1400, 330), "eyes",     "baixo", "eyes_zoro_intense_05.png",     "Expressão ocular focada independente."),
        ("zoro_facemark_scar_01",    "Marca/Brilho de Cicatriz Facial 01",         (1426, 303, 1452, 332), "faceMark", "baixo", "facemark_scar_glint_01.png",   "Marca/cruz de brilho facial independente."),
    ]
    for aid, nome, (x0, y0, x1, y1), camada, direc, fn, obs in face_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=25)
        save_asset(
            aid, nome, "face", camada, "face", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao="aprovado", observacoes=obs
        )

    # 05 — CAMISAS E CASACOS
    top_specs = [
        ("zoro_top_wano_robe_closed_01",    "Quimono Verde Fechado Wano 01",           (1138, 370, 1262, 456), "top",       "baixo", "top_wano_robe_closed_01.png",
         "revisao_manual", "Quimono verde fechado com decote contendo pele do peito embutida (requer vazamento do decote para suportar troca de cor de pele)."),
        ("zoro_top_wano_haori_open_02",     "Haori Verde Aberto Wano (Composto) 02",   (1272, 362, 1383, 452), "outerwear", "baixo", "top_wano_haori_open_02.png",
         "revisao_manual", "Peça composta contendo haori verde aberto, peito nu, faixa e punhos de espadas fundidos — exige limpeza manual para uso modular."),
        ("zoro_top_wano_kimono_dark_03",    "Quimono Escuro Aberto Wano (Composto) 03",(1391, 362, 1502, 452), "outerwear", "baixo", "top_wano_kimono_dark_open_03.png",
         "revisao_manual", "Peça composta contendo quimono escuro aberto, peito nu, faixa e punhos de espadas fundidos — exige limpeza manual."),
        ("zoro_top_wano_full_outfit_04",    "Traje Wano Completo (Casaco + Calção) 04",(1384, 484, 1510, 591), "outerwear", "baixo", "top_wano_full_outfit_composite_04.png",
         "revisao_manual", "Na folha aparece na fileira de roupas inferiores, mas é um traje completo composto (haori verde + peito nu + calção) — requer separação manual."),
    ]
    for aid, nome, (x0, y0, x1, y1), camada, direc, fn, st, obs in top_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=500)
        save_asset(
            aid, nome, "top", camada, "top", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao=st, observacoes=obs
        )

    # 06 — CALÇAS E ROUPAS INFERIORES
    bottom_specs = [
        ("zoro_bottom_wano_trousers_01",    "Calça Escura Wano 01",           (1128, 494, 1208, 588), "bottom", "baixo", "bottom_wano_trousers_dark_01.png"),
        ("zoro_bottom_wano_hakama_02",      "Hakama / Saia Longa Verde 02",   (1210, 494, 1296, 592), "bottom", "baixo", "bottom_wano_hakama_green_02.png"),
        ("zoro_bottom_wano_cloak_skirt_03", "Manto / Peça Inferior Escura 03",(1298, 493, 1383, 592), "bottom", "baixo", "bottom_wano_cloak_skirt_dark_03.png"),
    ]
    for aid, nome, (x0, y0, x1, y1), camada, direc, fn in bottom_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=500)
        save_asset(
            aid, nome, "bottom", camada, "bottom", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao="aprovado",
            observacoes="Peça inferior isolada sem pele/torso embutido; âncora pendente de calibração no rig 64x64."
        )

    # 07 — CALÇADOS
    footwear_specs = [
        ("zoro_footwear_sandal_01", "Sandália Wano 01 (Esquerda/Perfil)", (1142, 618, 1189, 655), "esquerda", "footwear_wano_sandal_left_01.png"),
        ("zoro_footwear_sandal_02", "Sandália Wano 02 (Frontal)",         (1192, 618, 1239, 653), "baixo",    "footwear_wano_sandal_front_02.png"),
        ("zoro_footwear_sandal_03", "Sandália Wano 03 (Direita/Perfil)",  (1244, 615, 1291, 653), "direita",  "footwear_wano_sandal_right_03.png"),
        ("zoro_footwear_boot_01",   "Bota de Couro 01 (Perfil)",          (1302, 608, 1369, 658), "esquerda", "footwear_leather_boot_side_01.png"),
        ("zoro_footwear_boot_02",   "Bota de Couro 02 (Frontal)",         (1384, 609, 1432, 659), "baixo",    "footwear_leather_boot_front_02.png"),
        ("zoro_footwear_boot_03",   "Bota de Couro 03 (3/4)",             (1452, 608, 1506, 657), "direita",  "footwear_leather_boot_angle_03.png"),
    ]
    for aid, nome, (x0, y0, x1, y1), direc, fn in footwear_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=100)
        save_asset(
            aid, nome, "footwear", "footwear", "footwear", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao="aprovado",
            observacoes="Calçado isolado com transparência limpa; âncora pendente de calibração."
        )

    # 08 — ACESSÓRIOS
    acc_specs = [
        ("zoro_accessory_sash_brown_01",     "Faixa de Cintura Marrom 01",    (1126, 689, 1224, 750), "accessories", "baixo", "accessory_sash_brown_01.png"),
        ("zoro_accessory_sash_red_02",       "Faixa / Cinto Vermelho 02",     (1231, 690, 1283, 753), "accessories", "baixo", "accessory_sash_red_02.png"),
        ("zoro_accessory_sash_purple_03",    "Faixa Horizontal Roxa 03",      (1289, 684, 1383, 727), "accessories", "baixo", "accessory_sash_purple_03.png"),
        ("zoro_accessory_haramaki_green_04", "Faixa / Haramaki Verde 04",     (1322, 710, 1381, 748), "accessories", "baixo", "accessory_haramaki_green_04.png"),
        ("zoro_accessory_scarf_purple_05",   "Laço / Lenço Roxo 05",          (1387, 684, 1432, 753), "accessories", "baixo", "accessory_scarf_purple_05.png"),
        ("zoro_accessory_gold_earrings_06",  "Três Brincos Dourados do Zoro", (1436, 688, 1476, 737), "accessories", "baixo", "accessory_gold_triple_earrings_06.png"),
    ]
    for aid, nome, (x0, y0, x1, y1), camada, direc, fn in acc_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=100)
        save_asset(
            aid, nome, "accessories", camada, "accessories", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao="aprovado",
            observacoes="Acessório isolado com transparência limpa; detalhes pequenos preservados integralmente."
        )

    # 09 — ARMAS
    weapon_specs = [
        ("zoro_weapon_katana_wado_01",    "Katana Branca/Preta (Estilo Wado Ichimonji)", (1138, 775, 1325, 813), "weaponFront", "direita", "weapon_katana_wado_01.png",
         "aprovado", "Katana individual extraída sem sobreposição; compatível com weaponFront/weaponBack após calibração."),
        ("zoro_weapon_katana_kitetsu_02", "Katana Rubra/Preta (Estilo Sandai Kitetsu)",  (1131, 812, 1325, 850), "weaponFront", "direita", "weapon_katana_kitetsu_02.png",
         "aprovado", "Katana individual extraída sem sobreposição; compatível com weaponFront/weaponBack após calibração."),
        ("zoro_weapon_katana_enma_03",    "Katana Escura (Estilo Enma/Shusui)",          (1128, 849, 1325, 886), "weaponFront", "direita", "weapon_katana_enma_03.png",
         "aprovado", "Katana individual extraída sem sobreposição; compatível com weaponFront/weaponBack após calibração."),
        ("zoro_weapon_katana_slanted_04", "Katana Inclinada Superior Direita 04",        (1335, 768, 1522, 814), "weaponBack",  "direita", "weapon_katana_slanted_04.png",
         "aprovado", "Katana inclinada superior isolada (ideal como referência para posição embainhada/costas)."),
        ("zoro_weapon_katana_cluster_05", "Grupo de 3 Katanas Inclinadas Sobrepostas (Revisão Manual)", (1334, 795, 1528, 902), "weaponFront", "direita", "weapon_katana_cluster_right_05_revisao.png",
         "revisao_manual", "As 3 katanas inferiores da direita fundem pixels sólidos (alpha=250 entre tsuba e lâmina em y=868..875). Preservadas intactas em bloco para separação manual sem cortes destrutivos."),
    ]
    for aid, nome, (x0, y0, x1, y1), camada, direc, fn, st, obs in weapon_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=200)
        save_asset(
            aid, nome, "weapons", camada, "weapons", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao=st, observacoes=obs
        )

    # 10 — EFEITOS VISUAIS
    fx_specs = [
        ("zoro_effect_slash_green_01",   "Corte de Espada Verde (Arco Duplo)", (1126, 930, 1212, 1022), "direita",       "effect_slash_green_arc_01.png"),
        ("zoro_effect_smoke_puff_01",    "Nuvem de Fumaça / Poeira 01",        (1220, 930, 1295, 1018), "indeterminada", "effect_smoke_puff_01.png"),
        ("zoro_effect_energy_green_01",  "Arco de Energia Verde 01",           (1290, 936, 1370, 989),  "direita",       "effect_energy_swoosh_green_01.png"),
        ("zoro_effect_wind_slash_01",    "Rastro de Vento / Corte Branco 01",  (1312, 934, 1464, 1014), "direita",       "effect_wind_slash_white_01.png"),
        ("zoro_effect_sparkle_orange_01","Brilho Estelar Laranja 01",          (1480, 919, 1520, 961),  "indeterminada", "effect_sparkle_orange_01.png"),
        ("zoro_effect_diamond_green_01", "Partícula Diamante Verde 01",        (1477, 967, 1517, 1007), "indeterminada", "effect_diamond_green_01.png"),
    ]
    for aid, nome, (x0, y0, x1, y1), direc, fn in fx_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=40)
        if aid == "zoro_effect_energy_green_01":
            comps = [c for c in comps if c[3] <= 1370]
        elif aid == "zoro_effect_wind_slash_01":
            comps = [c for c in comps if c[3] > 1370]
        save_asset(
            aid, nome, "effects", "effects", "effects", fn, [c[0] for c in comps],
            direcao=direc, estado_validacao="aprovado",
            observacoes="Efeito visual isolado com transparência alfa limpa."
        )

    # 11 — REFERÊNCIA (Retrato) & ANIMAÇÕES COMPLETAS
    portrait_comps = find_components_in_region(labeled, 4, 8, 232, 278, min_area=5000)
    save_asset(
        "zoro_wano_portrait_ref", "Retrato Busto — Roronoa Zoro (Wano)", "reference", "reference", "reference",
        "zoro_wano_portrait_ref.png", [c[0] for c in portrait_comps],
        direcao="baixo", estado_validacao="aprovado",
        observacoes="Retrato busto de alta resolução para referência visual e possível retrato de diálogo/HUD."
    )

    ANIM_CANVAS = (144, 144)
    GROUND_Y = 138
    ANIM_ANCORA = {
        "estado": "calibrada_referencia_144",
        "origemX": 0.5,
        "origemY": round(GROUND_Y / 144.0, 4),
        "pontoAncora": "pes",
        "linhaPesPx": GROUND_Y
    }

    anim_specs = [
        ("zoro_anim_idle_down_01",     "Zoro Parado — Frente (Pose 1)",        "animations/idle",   "idle",   (268, 4, 360, 140),   "baixo",    "zoro_idle_baixo_01.png",    "Sprite completo de referência (Parado, direção baixo, frame 1)."),
        ("zoro_anim_idle_up_01",       "Zoro Parado — Costas (Pose 1)",        "animations/idle",   "idle",   (390, 4, 476, 140),   "cima",     "zoro_idle_cima_01.png",     "Sprite completo de referência (Parado, direção cima, frame 1)."),
        ("zoro_anim_idle_left_01",     "Zoro Parado — Esquerda (Pose 1)",      "animations/idle",   "idle",   (518, 4, 594, 140),   "esquerda", "zoro_idle_esquerda_01.png", "Sprite completo de referência (Parado, direção esquerda, frame 1)."),
        ("zoro_anim_idle_left_02",     "Zoro Parado — Esquerda 3/4 (Pose 1B)", "animations/idle",   "idle",   (634, 4, 710, 140),   "esquerda", "zoro_idle_esquerda_02.png", "Na folha, a 4a coluna também está orientada para a esquerda (direção direita ausente na linha Parado — não inventada)."),
        ("zoro_anim_idle_down_02",     "Zoro Parado — Frente (Pose 2)",        "animations/idle",   "idle",   (268, 145, 360, 282), "baixo",    "zoro_idle_baixo_02.png",    "Sprite completo de referência (Parado, direção baixo, frame 2)."),
        ("zoro_anim_idle_up_02",       "Zoro Parado — Costas (Pose 2)",        "animations/idle",   "idle",   (390, 145, 476, 282), "cima",     "zoro_idle_cima_02.png",     "Sprite completo de referência (Parado, direção cima, frame 2)."),
        ("zoro_anim_idle_left_03",     "Zoro Parado — Esquerda (Pose 2)",      "animations/idle",   "idle",   (518, 145, 594, 282), "esquerda", "zoro_idle_esquerda_03.png", "Sprite completo de referência (Parado, direção esquerda, frame 3)."),
        ("zoro_anim_idle_left_04",     "Zoro Parado — Esquerda 3/4 (Pose 2B)", "animations/idle",   "idle",   (634, 145, 714, 282), "esquerda", "zoro_idle_esquerda_04.png", "Na folha, a 4a coluna também está orientada para a esquerda (direção direita ausente na linha Parado — não inventada)."),

        ("zoro_anim_walk_down_01",     "Zoro Caminhada — Frente 01",           "animations/walk",   "walk",   (158, 292, 244, 420), "baixo",    "zoro_walk_baixo_01.png",    "Sprite completo de referência (Caminhada, direção baixo, 1 frame na folha)."),
        ("zoro_anim_walk_up_01",       "Zoro Caminhada — Costas 01",           "animations/walk",   "walk",   (278, 292, 362, 420), "cima",     "zoro_walk_cima_01.png",     "Sprite completo de referência (Caminhada, direção cima, 1 frame na folha)."),
        ("zoro_anim_walk_right_01",    "Zoro Caminhada — Direita 01",          "animations/walk",   "walk",   (400, 296, 484, 420), "direita",  "zoro_walk_direita_01.png",  "Sprite completo de referência (Caminhada, direção direita, frame 1)."),
        ("zoro_anim_walk_left_01",     "Zoro Caminhada — Esquerda 01",         "animations/walk",   "walk",   (535, 296, 620, 420), "esquerda", "zoro_walk_esquerda_01.png", "Sprite completo de referência (Caminhada, direção esquerda, 1 frame na folha)."),
        ("zoro_anim_walk_right_02",    "Zoro Caminhada — Direita 02",          "animations/walk",   "walk",   (660, 296, 744, 420), "direita",  "zoro_walk_direita_02.png",  "Sprite completo de referência (Caminhada, direção direita, frame 2)."),

        ("zoro_anim_run_right_01",     "Zoro Corrida — Direita 01",            "animations/run",    "run",    (148, 424, 240, 554), "direita",  "zoro_run_direita_01.png",   "Ciclo de corrida voltado para direita (frame 1/5). Demais direções ausentes na folha."),
        ("zoro_anim_run_right_02",     "Zoro Corrida — Direita 02",            "animations/run",    "run",    (268, 428, 362, 556), "direita",  "zoro_run_direita_02.png",   "Ciclo de corrida voltado para direita (frame 2/5)."),
        ("zoro_anim_run_right_03",     "Zoro Corrida — Direita 03",            "animations/run",    "run",    (394, 428, 488, 556), "direita",  "zoro_run_direita_03.png",   "Ciclo de corrida voltado para direita (frame 3/5)."),
        ("zoro_anim_run_right_04",     "Zoro Corrida — Direita 04",            "animations/run",    "run",    (520, 428, 616, 554), "direita",  "zoro_run_direita_04.png",   "Ciclo de corrida voltado para direita (frame 4/5)."),
        ("zoro_anim_run_right_05",     "Zoro Corrida — Direita 05",            "animations/run",    "run",    (652, 428, 752, 554), "direita",  "zoro_run_direita_05.png",   "Ciclo de corrida voltado para direita (frame 5/5)."),

        ("zoro_anim_attack_01",        "Zoro Ataque — Direita 01",             "animations/attack", "attack", (120, 556, 234, 689), "direita",  "zoro_attack_direita_01.png", "Frame 1/5 de ataque com arco de corte à esquerda/frente."),
        ("zoro_anim_attack_02",        "Zoro Ataque — Direita 02",             "animations/attack", "attack", (252, 558, 356, 680), "direita",  "zoro_attack_direita_02.png", "Frame 2/5 de ataque com arco de corte em movimento."),
        ("zoro_anim_attack_03",        "Zoro Ataque — Direita 03",             "animations/attack", "attack", (366, 558, 514, 680), "direita",  "zoro_attack_direita_03.png", "Frame 3/5 de ataque com corte duplo (inclui arcos flutuantes)."),
        ("zoro_anim_attack_04",        "Zoro Ataque — Frente/Direita 04",      "animations/attack", "attack", (524, 560, 636, 678), "baixo",    "zoro_attack_baixo_04.png",   "Frame 4/5 de ataque com corte frontal."),
        ("zoro_anim_attack_05",        "Zoro Ataque — Frente 05",              "animations/attack", "attack", (654, 560, 752, 678), "baixo",    "zoro_attack_baixo_05.png",   "Frame 5/5 de ataque (Santoryu / finalização frontal)."),

        ("zoro_anim_damage_01",        "Zoro Dano — Frente 01",                "animations/damage", "damage", (138, 690, 238, 824), "baixo",    "zoro_damage_baixo_01.png",   "Frame 1/5 de dano/recuo."),
        ("zoro_anim_damage_02",        "Zoro Dano — Direita 02",               "animations/damage", "damage", (272, 692, 360, 832), "direita",  "zoro_damage_direita_02.png", "Frame 2/5 de dano/recuo."),
        ("zoro_anim_damage_03",        "Zoro Dano — Direita 03",               "animations/damage", "damage", (400, 690, 480, 822), "direita",  "zoro_damage_direita_03.png", "Frame 3/5 de dano/recuo."),
        ("zoro_anim_damage_04",        "Zoro Dano — Direita 04",               "animations/damage", "damage", (525, 688, 632, 828), "direita",  "zoro_damage_direita_04.png", "Frame 4/5 de dano/recuo."),
        ("zoro_anim_damage_05",        "Zoro Dano — Direita 05",               "animations/damage", "damage", (658, 690, 740, 830), "direita",  "zoro_damage_direita_05.png", "Frame 5/5 de dano/recuo."),

        ("zoro_anim_death_01",         "Zoro Morte/Derrota — Frame 01",        "animations/death",  "death",  (132, 856, 274, 938), "indeterminada", "zoro_death_01.png", "Frame 1/5 de queda/derrota no solo (referência completa)."),
        ("zoro_anim_death_02",         "Zoro Morte/Derrota — Frame 02",        "animations/death",  "death",  (275, 856, 388, 938), "indeterminada", "zoro_death_02.png", "Frame 2/5 de queda/derrota no solo (referência completa)."),
        ("zoro_anim_death_03",         "Zoro Morte/Derrota — Frame 03",        "animations/death",  "death",  (390, 856, 516, 940), "indeterminada", "zoro_death_03.png", "Frame 3/5 de queda/derrota no solo (referência completa)."),
        ("zoro_anim_death_04",         "Zoro Morte/Derrota — Frame 04",        "animations/death",  "death",  (518, 856, 640, 940), "indeterminada", "zoro_death_04.png", "Frame 4/5 de queda/derrota no solo (referência completa)."),
        ("zoro_anim_death_05",         "Zoro Morte/Derrota — Frame 05",        "animations/death",  "death",  (642, 856, 764, 940), "indeterminada", "zoro_death_05.png", "Frame 5/5 de queda/derrota no solo (referência completa)."),
    ]
    for aid, nome, subdir, anim_cat, (x0, y0, x1, y1), direc, fn, obs in anim_specs:
        comps = find_components_in_region(labeled, x0, y0, x1, y1, min_area=150)
        save_asset(
            aid, nome, f"animation_{anim_cat}", "reference_full_character", subdir, fn,
            [c[0] for c in comps], direcao=direc, frames=1, estado_validacao="aprovado",
            observacoes=obs, fixed_size=ANIM_CANVAS, align_bottom_y=GROUND_Y,
            ancora_info=ANIM_ANCORA
        )

    # INSPECTION SHEET
    os.makedirs(os.path.join(out_root, "docs/visual_previews_etapa24_6"), exist_ok=True)
    cat_order = [
        ("hair", "02 — CABELOS"),
        ("headgear", "03 — BANDANAS / HEADGEAR"),
        ("face", "04 — ROSTOS, OLHOS & MARCAS"),
        ("top", "05 — CAMISAS / CASACOS"),
        ("bottom", "06 — CALÇAS / ROUPAS INFERIORES"),
        ("footwear", "07 — CALÇADOS"),
        ("accessories", "08 — ACESSÓRIOS"),
        ("weapons", "09 — ARMAS"),
        ("effects", "10 — EFEITOS VISUAIS"),
        ("reference", "11A — REFERÊNCIA (RETRATO)"),
        ("animation_idle", "11B — ANIMAÇÃO: PARADO"),
        ("animation_walk", "11C — ANIMAÇÃO: CAMINHADA"),
        ("animation_run", "11D — ANIMAÇÃO: CORRIDA"),
        ("animation_attack", "11E — ANIMAÇÃO: ATAQUE"),
        ("animation_damage", "11F — ANIMAÇÃO: DANO"),
        ("animation_death", "11G — ANIMAÇÃO: MORTE"),
    ]
    by_cat = {}
    for e in extracted:
        by_cat.setdefault(e["categoria"], []).append(e)

    cell_w, cell_h = 196, 176
    cols = 8
    header_h = 34
    pad_x = 14
    sheet_w = cols * cell_w + pad_x * 2

    total_h = 54
    for cat_key, _ in cat_order:
        items = by_cat.get(cat_key, [])
        if not items:
            continue
        rows = (len(items) + cols - 1) // cols
        total_h += header_h + rows * cell_h + 12

    sheet = Image.new("RGBA", (sheet_w, total_h), (24, 30, 44, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text((pad_x, 14), f"ETAPA 24.6 — FOLHA DE INSPECAO DE ASSETS EXTRAIDOS (ZORO WANO) | TOTAL: {len(extracted)} PNGs", fill=(253, 230, 138, 255))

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

    cur_y = 48
    for cat_key, cat_title in cat_order:
        items = by_cat.get(cat_key, [])
        if not items:
            continue
        draw.rectangle([pad_x, cur_y, sheet_w - pad_x, cur_y + header_h - 6], fill=(38, 49, 72, 255), outline=(212, 163, 89, 255))
        aprov_c = sum(1 for i in items if i["estadoValidacao"] == "aprovado")
        rev_c = sum(1 for i in items if i["estadoValidacao"] == "revisao_manual")
        draw.text((pad_x + 10, cur_y + 8), f"{cat_title} ({len(items)} itens | Aprovados: {aprov_c} | Revisao Manual: {rev_c})", fill=(248, 250, 252, 255))
        cur_y += header_h

        for idx, item in enumerate(items):
            r = idx // cols
            c = idx % cols
            bx = pad_x + c * cell_w
            by = cur_y + r * cell_h
            box_w, box_h = cell_w - 10, cell_h - 10
            prev_w, prev_h = box_w - 8, box_h - 46

            border_col = (34, 197, 94, 255) if item["estadoValidacao"] == "aprovado" else (245, 158, 11, 255)
            draw.rectangle([bx, by, bx + box_w, by + box_h], fill=(15, 23, 42, 255), outline=border_col, width=2)
            sheet.paste(get_checker(prev_w, prev_h), (bx + 4, by + 4))

            spr = Image.open(os.path.join(out_root, item["caminhoFisico"])).convert("RGBA")
            scale = min(1.0, prev_w / spr.width, prev_h / spr.height)
            if scale < 1.0:
                spr_disp = spr.resize((max(1, int(spr.width * scale)), max(1, int(spr.height * scale))), Image.NEAREST)
            else:
                spr_disp = spr
            px = bx + 4 + (prev_w - spr_disp.width) // 2
            py = by + 4 + (prev_h - spr_disp.height) // 2
            sheet.alpha_composite(spr_disp, (px, py))

            short_name = os.path.basename(item["caminhoFisico"])
            if len(short_name) > 26:
                short_name = short_name[:23] + "..."
            st_lbl = "OK" if item["estadoValidacao"] == "aprovado" else "REV"
            draw.text((bx + 6, by + prev_h + 8), short_name, fill=(226, 232, 240, 255))
            draw.text((bx + 6, by + prev_h + 23), f"{item['dimensoes']['largura']}x{item['dimensoes']['altura']} | {item['direcao']} | [{st_lbl}]", fill=border_col)

        rows = (len(items) + cols - 1) // cols
        cur_y += rows * cell_h + 12

    insp_rel = "docs/visual_previews_etapa24_6/zoro_wano_inspection_sheet.png"
    sheet.save(os.path.join(out_root, insp_rel), format="PNG")

    sha_counts = Counter(e["auditoria"]["sha256"] for e in extracted)
    duplicados = [e["id"] for e in extracted if sha_counts[e["auditoria"]["sha256"]] > 1]
    problemas_transp = [e["id"] for e in extracted if not e["auditoria"]["transparenciaValida"]]

    dims_inconsistentes = []
    for anim_cat in ("animation_idle", "animation_walk", "animation_run", "animation_attack", "animation_damage", "animation_death"):
        items = by_cat.get(anim_cat, [])
        dims_set = {(i["dimensoes"]["largura"], i["dimensoes"]["altura"]) for i in items}
        if len(dims_set) > 1:
            dims_inconsistentes.append({"categoria": anim_cat, "dimensoes": list(dims_set)})

    manifest_out = {
        "versao": 1,
        "etapa": "24.6",
        "origemFolha": "133681.png (Roronoa Zoro — Versão Wano com Bandana)",
        "avisoIntegracao": "Assets extraídos em resolução nativa da folha de referência. Peças modulares permanecem fora de character_parts_manifest.json como 'disponivel' até calibração de âncoras e padronização 64x64 para o rig humanoide.",
        "totalAssets": len(extracted),
        "resumoEstados": {
            "aprovado": sum(1 for e in extracted if e["estadoValidacao"] == "aprovado"),
            "revisao_manual": sum(1 for e in extracted if e["estadoValidacao"] == "revisao_manual"),
            "rejeitado": sum(1 for e in extracted if e["estadoValidacao"] == "rejeitado")
        },
        "assets": extracted
    }

    manifest_rel = "src/data/character/zoro_wano_extracted_manifest.json"
    os.makedirs(os.path.join(out_root, os.path.dirname(manifest_rel)), exist_ok=True)
    with open(os.path.join(out_root, manifest_rel), "w", encoding="utf-8") as f:
        json.dump(manifest_out, f, indent=2, ensure_ascii=False)
        f.write("\n")

    por_categoria_rel = {}
    for e in extracted:
        c = e["categoria"]
        rec = por_categoria_rel.setdefault(c, {"total": 0, "aprovado": 0, "revisao_manual": 0, "rejeitado": 0})
        rec["total"] += 1
        rec[e["estadoValidacao"]] = rec.get(e["estadoValidacao"], 0) + 1
    por_categoria_rel["body"] = {"total": 0, "aprovado": 0, "revisao_manual": 0, "rejeitado": 0, "nota": "Sem corpo-base nu isolado na folha de referência."}

    report_out = {
        "etapa": "24.6",
        "origem": "133681.png",
        "dimensoesFolhaOriginal": {"largura": int(arr.shape[1]), "altura": int(arr.shape[0])},
        "quantidadeEncontrada": len(extracted),
        "quantidadeExtraida": len(extracted),
        "quantidadeAprovada": manifest_out["resumoEstados"]["aprovado"],
        "quantidadePendenteRevisao": manifest_out["resumoEstados"]["revisao_manual"],
        "quantidadeRejeitada": 0,
        "arquivosDuplicados": duplicados,
        "arquivosComDimensoesInconsistentesAnimacoes": dims_inconsistentes,
        "arquivosComProblemasTransparencia": problemas_transp,
        "imagemInspecao": insp_rel,
        "manifestoGerado": manifest_rel,
        "porCategoria": por_categoria_rel
    }

    report_rel = "docs/assets_audit/relatorio_extracao_etapa24_6_zoro.json"
    os.makedirs(os.path.join(out_root, os.path.dirname(report_rel)), exist_ok=True)
    with open(os.path.join(out_root, report_rel), "w", encoding="utf-8") as f:
        json.dump(report_out, f, indent=2, ensure_ascii=False)
        f.write("\n")

    return report_out

if __name__ == "__main__":
    src = sys.argv[1] if len(sys.argv) > 1 else "133681.png"
    dst = sys.argv[2] if len(sys.argv) > 2 else "."
    rep = run_extraction(src, dst)
    print(json.dumps(rep, indent=2, ensure_ascii=False))
