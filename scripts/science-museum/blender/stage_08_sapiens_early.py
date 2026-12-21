"""Stage 08 (`stage-08-sapiens-early`) — Upper Paleolithic Cognitive Dawn Diorama (Blender 5.3 PBR).

- `habitat_ground`: Warm ochre-tinted sculpted limestone cavern floor with compacted central
  footpath, recessed torch/hearth hollow aligned 1:1 with `biome_08_cave_torch`, and damp
  stalagmite/flowstone ledges along the outer rim (`1024px`).
- `specimen_main` (Early *Homo sapiens* — Female Artist, `1.66m`, Tier 3 `MPFB2`):
  * Graceful modern cranial vault & high forehead, braided dark hair (`braid01`) adorned with
    3D cream cowrie shell beads, tailored stitched deer-hide tunic with visible sinew seam
    borders and leather moccasins, lifting an ochre-tipped hollow reed blowing tube toward the
    painted cavern wall while cupping a carved stone pigment dish (`1024px` body + `1024px` gear).
- `hotspot_cave_art`: Curved natural striated limestone cavern wall featuring a vivid,
  **full-color `1024x1024` Lascaux/Chauvet cave painting** (red-ochre/burnt-sienna charging
  steppe bison, golden-ochre wild horse, charcoal outlines, and blown red-ochre negative hand
  stencils) synthesized via NumPy and Cycles-baked into `albedo.png` (`1024px`).
- `hotspot_bone_flute`: Hollow polished-ivory vulture-wing bone flute with 5 crisply carved
  finger holes & embouchure notch, eyed bone sewing needle threaded with sinew, and a strung
  spiral shell bead necklace displayed on a beveled dark basalt slab (`1024px`).
- `hotspot_hide_tent`: Arching bent-sapling communal tent frame draped with multi-panel stitched
  animal hides with natural folds, arched entrance depth, and beveled ring of base weight stones
  (`1024px`).
"""

from __future__ import annotations

import math
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from chapter3_lib import (
    generate_lascaux_cave_art_png,
    make_beveled_box,
    make_beveled_cylinder,
    make_pbr_woven_cloth_material,
)
from creature_lib import loft_anatomical_tube
from mpfb_lib import (
    HomininSpec,
    _sample_body_cross_section,
    _select_only,
    build_mpfb_hominin,
)
from pbr_lib import (
    _add_ao_and_pointiness_mix,
    _new_material_tree,
    _wire_bump,
    _wire_mapped_roughness,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    hex_to_linear_rgba,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_organic_log,
    make_pbr_ember_charcoal_material,
    make_pbr_leather_fabric_material,
    make_pbr_rock_material,
    make_pbr_terrain_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    recalculate_normals_outside,
    set_smooth_by_angle,
)
from wildlife_lib import make_pbr_ivory_material, sample_bezier

STAGE_ID = "stage-08-sapiens-early"
EXPECTED_HOTSPOTS = ["cave_art", "bone_flute", "hide_tent"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
# glTF Y-up mapping: Blender (x, y, z) -> Three.js (x, z, -y)
# `biome_08_cave_torch` anchors at (caveArt.x - 0.11, min(0.55, caveArt.z + 0.56)) in Three.js!
# With CAVE_ART_XY = (-0.54, 0.56) -> Three.js (-0.54, y, -0.56) -> torch lands at Three.js (-0.65, y, 0.00)
# which equals Blender (-0.65, 0.00) — right where we sculpt our recessed cavern hearth stone ring!
CAVE_ART_XY = (-0.54, 0.56)
HEARTH_XY = (-0.65, 0.00)
SPECIMEN_XY = (0.04, -0.06)
BONE_FLUTE_XY = (-0.62, -0.68)
HIDE_TENT_XY = (0.80, 0.34)

# Warm torchlit limestone cavern atmosphere matching `stages.ts` `stage-08-sapiens-early.cinematicTheme`
STAGE_08_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#0C090C",
    "skyHorizon": "#2D1B14",
    "skyNadir": "#0A0706",
    "keyLightColor": "#B9C9E4",
    "keyLightEnergy": 265.0,
    "keyLightPos": (3.2, -3.6, 5.4),
    "rimLightColor": "#FFA658",
    "rimLightEnergy": 210.0,
    "rimLightPos": (-3.6, 2.8, 3.4),
    "fillLightColor": "#C4956E",
    "fillLightEnergy": 110.0,
    "fillLightPos": (-2.4, -3.8, 2.2),
    "firePointColor": "#FF923C",
    "firePointEnergy": 62.0,
    "firePointPos": (HEARTH_XY[0], HEARTH_XY[1] - 0.08, 0.42),
    "worldStrength": 0.72,
    "cameraPos": (0.06, -4.38, 1.66),
    "cameraTarget": (-0.02, 0.02, 0.96),
    "cameraLensMm": 39.0,
    "addPosterFlame": True,
}


def _sculpt_cavern_ground(mat: bpy.types.Material) -> bpy.types.Object:
    """Sculpt warm ochre limestone cavern floor with worn central path, firepit hollow & rim flowstones."""
    rings = 26
    segs = 72
    radius = 1.44
    bm = bmesh.new()

    def cavern_z(x: float, y: float, rn: float) -> float:
        edge_fade = max(0.0, 1.0 - (rn ** 3.6))
        # Flat worn earthen footpath running across center (|x| < 0.35)
        path_flat = max(0.0, min(1.0, (abs(x - 0.04) - 0.24) / 0.36))
        undul = (
            0.028 * math.sin(x * 2.6 + 8.1) * math.cos(y * 2.2 - 1.4)
            + 0.015 * math.cos((x + y) * 5.2 + 2.0)
        ) * (0.28 + 0.72 * path_flat)

        # Gentle recessed firepit depression right at HEARTH_XY
        dx = x - HEARTH_XY[0]
        dy = y - HEARTH_XY[1]
        d2 = dx * dx + dy * dy
        hearth_dip = -0.036 * math.exp(-d2 / 0.055) + 0.012 * math.exp(-((math.sqrt(d2) - 0.24) ** 2) / 0.010)

        # Raised limestone flowstone shelf along rear rim behind mural & tent
        rear_shelf = 0.055 * math.exp(-((y - 0.85) ** 2) / 0.26)
        rim_slope = -0.044 * (max(0.0, rn - 0.82) / 0.18) ** 1.7
        return 0.18 + edge_fade * (undul + hearth_dip + rear_shelf) + rim_slope

    center_top = bm.verts.new(Vector((0.0, 0.0, cavern_z(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            rim_mod = 1.0 + 0.045 * math.sin(ang * 3.0 + 1.5) + 0.026 * math.cos(ang * 6.0 - 0.8)
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, cavern_z(x, y, rn)))))
        top_rings.append(row)

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_top, top_rings[0][s], top_rings[0][sn]))
    for ri in range(len(top_rings) - 1):
        r0, r1 = top_rings[ri], top_rings[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

    outer_top = top_rings[-1]
    ledge_u, ledge_m, bot_ring = [], [], []
    for idx, v in enumerate(outer_top):
        ang = (2.0 * math.pi * idx) / segs
        jit = 0.015 * math.sin(ang * 13.0 + 8.0)
        ledge_u.append(bm.verts.new(Vector((v.co.x * (1.02 + jit * 0.4), v.co.y * (1.02 + jit * 0.4), max(0.05, v.co.z * 0.72)))))
        ledge_m.append(bm.verts.new(Vector((v.co.x * (0.99 - jit * 0.3), v.co.y * (0.99 - jit * 0.3), max(0.02, v.co.z * 0.35)))))
        bot_ring.append(bm.verts.new(Vector((v.co.x * 0.945, v.co.y * 0.945, 0.0))))

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((outer_top[s], ledge_u[s], ledge_u[sn], outer_top[sn]))
        bm.faces.new((ledge_u[s], ledge_m[s], ledge_m[sn], ledge_u[sn]))
        bm.faces.new((ledge_m[s], bot_ring[s], bot_ring[sn], ledge_m[sn]))

    center_bot = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_bot, bot_ring[sn], bot_ring[s]))

    obj = make_bmesh_obj("habitat_ground", bm, mat=mat, smooth_angle_deg=42.0)
    apply_all_transforms(obj)
    return obj


def _build_sapiens_early_gear(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Author fitted stitched deer-hide tunic, shell hair beads, ochre reed blowing tube & pigment dish."""
    body = ctx["body_obj"]
    lm = ctx["landmarks"]

    mat_deerhide = make_pbr_leather_fabric_material(
        "Sap08_DeerHideTunic",
        base_hex="#925F3B",
        worn_hex="#C28D60",
        crevice_hex="#3E2414",
        scale=22.0,
        roughness_range=(0.62, 0.86),
    )
    mat_stitch_trim = make_pbr_leather_fabric_material(
        "Sap08_StitchedTrim",
        base_hex="#4A2D1A",
        worn_hex="#7A5236",
        crevice_hex="#201109",
        scale=30.0,
    )
    mat_shell_bead = make_pbr_ivory_material(
        "Sap08_ShellBeads",
        tip_hex="#F4EBDA",
        mid_hex="#DFC8A6",
        root_hex="#A48866",
    )
    mat_reed = make_pbr_wood_material(
        "Sap08_OchreReed",
        bark_hex="#A88A52",
        core_hex="#CBB072",
        charred_ratio=0.0,
        scale=20.0,
        roughness_range=(0.50, 0.72),
    )
    mat_red_ochre = make_pbr_rock_material(
        "Sap08_RedOchrePigment",
        base_hex="#9E2C18",
        dark_hex="#4C1208",
        highlight_hex="#C84A28",
        scale=28.0,
        roughness_range=(0.76, 0.94),
        bump_strength=0.35,
    )
    mat_stone_dish = make_pbr_rock_material(
        "Sap08_PigmentStoneDish",
        base_hex="#4B433B",
        dark_hex="#221D19",
        highlight_hex="#72675C",
        scale=16.0,
    )

    parts: list[bpy.types.Object] = []
    pelvis = lm["pelvis"]
    spine3 = lm["spine_03"]
    neck = lm["neck"]
    head = lm["head"]
    head_t = lm["head_t"]
    cx, cy = pelvis.x, pelvis.y

    # 1. Tailored stitched deer-hide dress/tunic fitted cleanly from collarbone (`neck.z - 0.045`) down over hips!
    segs = 44
    rows = 20
    z_top = neck.z - 0.048
    z_bot = pelvis.z - 0.38
    bm_tunic = bmesh.new()
    grid: list[list[bmesh.types.BMVert]] = []

    for ri in range(rows + 1):
        t = ri / float(rows)
        z_lvl = z_top * (1.0 - t) + z_bot * t
        r_ring: list[float] = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            ca, sa = math.cos(ang), math.sin(ang)
            # Tight X bound keeps raised arms out; generous Y bound covers bust smoothly with 0 skin poke!
            max_torso_r = math.hypot(0.165 * ca, 0.215 * sa) + 0.032 * t
            r_s = _sample_body_cross_section(body, (cx, cy), z_lvl, ang, fallback_r=max_torso_r * 0.85)
            r_ring.append(min(r_s, max_torso_r))
        for _ in range(3):
            r_ring = [0.25 * r_ring[(i - 1) % segs] + 0.50 * r_ring[i] + 0.25 * r_ring[(i + 1) % segs] for i in range(segs)]

        row_v: list[bmesh.types.BMVert] = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            # Soft scoop neckline at collarbone & tailored flared deer-hide skirt hem
            neck_dip = -0.045 * max(0.0, -math.sin(ang)) * ((1.0 - t) ** 2.2)
            hem_flare = 0.056 * (t ** 1.55)
            fold = 0.007 * math.sin(ang * 9.0 + t * 2.0) * (0.20 + 0.80 * t)
            chest_ease = 0.012 * max(0.0, -math.sin(ang)) * math.sin(min(1.0, t * 2.5) * math.pi)
            r = r_ring[si] + 0.016 + chest_ease + hem_flare + fold
            row_v.append(bm_tunic.verts.new(Vector((cx + math.cos(ang) * r, cy + math.sin(ang) * r, z_lvl + neck_dip))))
        grid.append(row_v)

    # Save exact bottom hem ring coordinates BEFORE freeing bmesh so stitched trim hugs hem 100% seamlessly!
    hem_pts: list[Vector] = [v.co.copy() + Vector((0.0, 0.0, 0.006)) for v in grid[-1]]
    hem_pts.append(hem_pts[0].copy())

    for ri in range(rows):
        for si in range(segs):
            sn = (si + 1) % segs
            bm_tunic.faces.new((grid[ri][si], grid[ri + 1][si], grid[ri + 1][sn], grid[ri][sn]))

    tunic = make_bmesh_obj("sap08_deerhide_tunic", bm_tunic, mat=mat_deerhide, smooth_angle_deg=48.0)
    _select_only(tunic)
    sol = tunic.modifiers.new(name="DeerHideThick", type="SOLIDIFY")
    sol.thickness = 0.009
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    recalculate_normals_outside(tunic)
    set_smooth_by_angle(tunic, 44.0)
    parts.append(tunic)

    # Fitted shoulder straps connecting tunic smoothly over both shoulders
    for side_tag, sh_key in (("l", "upperarm_l"), ("r", "upperarm_r")):
        sh = lm[sh_key]
        sx = cx + (sh.x - cx) * 0.60
        strap_pts = sample_bezier(
            [
                Vector((sx, cy - 0.115, z_top - 0.02)),
                Vector((sx, cy - 0.01, neck.z + 0.015)),
                Vector((sx, cy + 0.115, z_top - 0.02)),
            ],
            steps=9,
        )
        parts.append(
            loft_anatomical_tube(
                f"sap08_shoulder_strap_{side_tag}",
                points=strap_pts,
                radii_x=[0.026] * 9,
                radii_z_top=[0.009] * 9,
                segs=10,
                mat=mat_deerhide,
            )
        )

    # Visible stitched border seam at hem (hugged directly to `grid[-1]`) + woven waist cord belt!
    belt_pts: list[Vector] = []
    belt_z = pelvis.z + 0.085
    for si in range(36):
        ang = (2.0 * math.pi * si) / 36.0
        rb = min(_sample_body_cross_section(body, (cx, cy), belt_z, ang, fallback_r=0.14), 0.185) + 0.044
        belt_pts.append(Vector((cx + math.cos(ang) * rb, cy + math.sin(ang) * rb, belt_z)))
    belt_pts.append(belt_pts[0])

    parts.append(
        loft_anatomical_tube(
            "sap08_waist_belt",
            points=belt_pts,
            radii_x=[0.012] * len(belt_pts),
            radii_z_top=[0.016] * len(belt_pts),
            segs=10,
            cap_start=False,
            cap_end=False,
            mat=mat_stitch_trim,
        )
    )
    parts.append(
        loft_anatomical_tube(
            "sap08_hem_stitch_trim",
            points=hem_pts,
            radii_x=[0.008] * len(hem_pts),
            radii_z_top=[0.011] * len(hem_pts),
            segs=8,
            cap_start=False,
            cap_end=False,
            mat=mat_stitch_trim,
        )
    )

    # 2. Cowrie shell beads woven around hairline & hanging braid + shell necklace!
    head_c = head.lerp(head_t, 0.50)
    # 7 headband / braid cowrie shell beads arcing neatly across crown & side braid
    for bi in range(7):
        ang = math.radians(-125.0 + bi * 32.0)
        bx = head_c.x + math.cos(ang) * 0.098
        by = head_c.y + math.sin(ang) * 0.106
        bz = head_c.z + 0.032 - 0.010 * abs(bi - 3)
        bead = make_faceted_rock(
            f"sap08_hair_shell_{bi}",
            radii=(0.011, 0.008, 0.008),
            center=(bx, by, bz),
            rot_deg=(12.0, 0.0, math.degrees(ang) + 90.0),
            seed=810.0 + bi,
            cragginess=0.06,
            subdiv=2,
            flatten_bottom=False,
            mat=mat_shell_bead,
        )
        parts.append(bead)

    # 5 cream shell beads strung neatly as collar necklace below throat
    for ni in range(5):
        frac = (ni - 2.0) / 2.0
        nx = cx + frac * 0.056
        ny = cy - 0.118 + abs(frac) * 0.022
        nz = neck.z - 0.068 + abs(frac) * 0.018
        parts.append(
            make_faceted_rock(
                f"sap08_neck_shell_{ni}",
                radii=(0.011, 0.008, 0.013),
                center=(nx, ny, nz),
                seed=820.0 + ni,
                cragginess=0.08,
                subdiv=2,
                flatten_bottom=False,
                mat=mat_shell_bead,
            )
        )

    # 3. Soft fitted deer-hide moccasins grounding both feet cleanly
    for side_tag in ("l", "r"):
        foot_h = lm[f"foot_{side_tag}"]
        foot_t = lm[f"foot_{side_tag}_t"]
        calf_h = lm[f"calf_{side_tag}"]
        ankle_pt = foot_h.lerp(calf_h, 0.24)
        fwd = Vector((foot_t.x - foot_h.x, foot_t.y - foot_h.y, 0.0))
        fwd = fwd.normalized() if fwd.length > 1e-4 else Vector((0.0, -1.0, 0.0))
        heel = foot_h - fwd * 0.050 + Vector((0.0, 0.0, -0.035))
        toe = foot_h + fwd * 0.185 + Vector((0.0, 0.0, -0.035))
        parts.append(
            loft_anatomical_tube(
                f"sap08_moccasin_ankle_{side_tag}",
                points=[ankle_pt, foot_h + Vector((0.0, 0.0, -0.025))],
                radii_x=[0.052, 0.054],
                radii_z_top=[0.054, 0.056],
                segs=12,
                mat=mat_stitch_trim,
            )
        )
        parts.append(
            loft_anatomical_tube(
                f"sap08_moccasin_foot_{side_tag}",
                points=[heel, heel.lerp(toe, 0.48) + Vector((0.0, 0.0, 0.006)), toe],
                radii_x=[0.048, 0.054, 0.040],
                radii_z_top=[0.046, 0.044, 0.032],
                segs=12,
                subsurf_levels=1,
                mat=mat_deerhide,
            )
        )

    # 4. Hollow river-reed ochre painting/blowing tube held in right hand (`hand_r`) aimed right at cave mural!
    grip_r = lm["hand_r"].lerp(lm["middle_02_r"], 0.55)
    reed_dir = Vector((-0.82, 0.36, 0.24)).normalized()
    reed_p0 = grip_r - reed_dir * 0.10
    reed_p1 = grip_r + reed_dir * 0.24
    parts.append(
        loft_anatomical_tube(
            "sap08_ochre_reed_tube",
            points=[reed_p0, grip_r, reed_p1],
            radii_x=[0.0095, 0.0105, 0.0090],
            radii_z_top=[0.0095, 0.0105, 0.0090],
            segs=12,
            mat=mat_reed,
        )
    )
    # Vivid red-ochre pigment blob coating the painting tip of the reed tube!
    parts.append(
        make_faceted_rock(
            "sap08_reed_ochre_tip",
            radii=(0.013, 0.013, 0.016),
            center=reed_p1 + reed_dir * 0.012,
            seed=831.0,
            cragginess=0.14,
            subdiv=2,
            flatten_bottom=False,
            mat=mat_red_ochre,
        )
    )

    # 5. Small hollowed stone pigment palette dish cupped in left hand (`hand_l`) held cleanly forward of tunic!
    grip_l = lm["hand_l"].lerp(lm["middle_02_l"], 0.65) + Vector((0.0, -0.042, 0.014))
    parts.append(
        make_faceted_rock(
            "sap08_pigment_dish",
            radii=(0.058, 0.048, 0.020),
            center=grip_l,
            seed=832.0,
            cragginess=0.16,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_stone_dish,
        )
    )
    parts.append(
        make_faceted_rock(
            "sap08_pigment_powder",
            radii=(0.040, 0.034, 0.011),
            center=grip_l + Vector((0.0, 0.0, 0.014)),
            seed=833.0,
            cragginess=0.12,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_red_ochre,
        )
    )

    return parts


def _make_lascaux_mural_material(mural_png_path: str) -> bpy.types.Material:
    """Blend the 1024x1024 NumPy Lascaux mineral mural onto striated limestone with bump & cavity AO."""
    mat, nt, bsdf, _out = _new_material_tree("Sap08_LascauxMuralWall")
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")

    img = bpy.data.images.load(mural_png_path, check_existing=True)
    img.colorspace_settings.name = "sRGB"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = "CLIP"
    nt.links.new(tc.outputs["UV"], tex.inputs["Vector"])

    # Natural limestone surface bump + micro grain (so pigments sit organically on rough cave rock!)
    rock_n = nt.nodes.new("ShaderNodeTexNoise")
    rock_n.noise_type = "MULTIFRACTAL"
    rock_n.inputs["Scale"].default_value = 9.0
    rock_n.inputs["Detail"].default_value = 10.0
    rock_n.inputs["Roughness"].default_value = 0.68
    nt.links.new(tc.outputs["Object"], rock_n.inputs["Vector"])

    rock_fine = nt.nodes.new("ShaderNodeTexNoise")
    rock_fine.noise_type = "FBM"
    rock_fine.inputs["Scale"].default_value = 42.0
    rock_fine.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], rock_fine.inputs["Vector"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        tex.outputs["Color"],
        cavity_hex="#2B2118",
        edge_hex="#C8AE86",
        ao_distance=0.22,
        ao_strength=0.34,
        edge_strength=0.14,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, rock_n.outputs["Fac"], 0.78, 0.95)

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.40
    nt.links.new(rock_n.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(rock_fine.outputs["Fac"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.45, distance=0.014)
    return mat


def _build_cave_art_wall(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build `hotspot_cave_art`: curved natural limestone wall with vividly colored Lascaux mural."""
    mural_png = generate_lascaux_cave_art_png(STAGE_ID, size=1024)
    mat_mural = _make_lascaux_mural_material(mural_png)
    mat_limestone = make_pbr_rock_material(
        "Sap08_CaveLimestoneEdge",
        base_hex="#8A7254",
        dark_hex="#3A2D20",
        highlight_hex="#C4AA84",
        scale=6.8,
        roughness_range=(0.74, 0.94),
        bump_strength=0.55,
        stratified=True,
    )
    mat_ochre_lump = make_pbr_rock_material(
        "Sap08_OchreCrayon",
        base_hex="#A4301A",
        dark_hex="#4C1208",
        highlight_hex="#CE5430",
        scale=22.0,
    )

    parts: list[bpy.types.Object] = []

    # 1. Curved organic limestone cavern wall canvas with clean front-projected UVMap `[0..1]`!
    cols, rows = 26, 22
    w_span = 1.12
    h_span = 1.06
    thickness = 0.24

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    front_grid: list[list[bmesh.types.BMVert]] = []
    back_grid: list[list[bmesh.types.BMVert]] = []

    for ri in range(rows + 1):
        v = ri / float(rows)
        row_f, row_b = [], []
        for ci in range(cols + 1):
            u = ci / float(cols)
            # Smooth natural limestone cavern wall silhouette (zero abrupt notches!)
            taper_top = 0.92 + 0.08 * math.sin(v * math.pi)
            edge_wave = 0.028 * math.sin(v * math.pi * 2.5 + (0.4 if u < 0.5 else 1.8)) * abs(u - 0.5) * 2.0
            x = (u - 0.5) * w_span * taper_top + (edge_wave if u > 0.5 else -edge_wave)
            z = v * h_span + 0.055 * math.sin(u * math.pi) * (v ** 1.5) + 0.014 * math.sin(u * 8.0 + v * 3.5) * v
            # Gentle concave curvature + subtle geological rock undulation (keeps Lascaux art crystal clear!)
            curve_y = 0.12 * ((u - 0.5) * 2.0) ** 2 - 0.03 * (v ** 1.4)
            relief = 0.012 * math.sin(u * 9.5 + 0.8) * math.cos(v * 7.8) + 0.005 * math.sin((u + v) * 16.0)
            yf = curve_y + relief
            yb = yf + thickness * (0.88 + 0.24 * math.sin(u * math.pi) * math.sin(v * math.pi + 0.4))
            row_f.append(bm.verts.new(Vector((x, yf, z))))
            row_b.append(bm.verts.new(Vector((x, yb, z))))
        front_grid.append(row_f)
        back_grid.append(row_b)

    # Front painted faces (material slot 0 = Lascaux Mural, clean UV 0..1!)
    for ri in range(rows):
        for ci in range(cols):
            f = bm.faces.new((front_grid[ri][ci], front_grid[ri][ci + 1], front_grid[ri + 1][ci + 1], front_grid[ri + 1][ci]))
            f.material_index = 0
            u0, u1 = ci / float(cols), (ci + 1) / float(cols)
            v0, v1 = ri / float(rows), (ri + 1) / float(rows)
            uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    # Back & perimeter limestone faces (material slot 1 = natural striated cave limestone)
    for ri in range(rows):
        for ci in range(cols):
            f = bm.faces.new((back_grid[ri][ci + 1], back_grid[ri][ci], back_grid[ri + 1][ci], back_grid[ri + 1][ci + 1]))
            f.material_index = 1

    # Stitch top, bottom, left, right borders seamlessly
    for ci in range(cols):
        f_top = bm.faces.new((front_grid[rows][ci], front_grid[rows][ci + 1], back_grid[rows][ci + 1], back_grid[rows][ci]))
        f_top.material_index = 1
        f_bot = bm.faces.new((back_grid[0][ci], back_grid[0][ci + 1], front_grid[0][ci + 1], front_grid[0][ci]))
        f_bot.material_index = 1
    for ri in range(rows):
        f_l = bm.faces.new((back_grid[ri][0], front_grid[ri][0], front_grid[ri + 1][0], back_grid[ri + 1][0]))
        f_l.material_index = 1
        f_r = bm.faces.new((front_grid[ri][cols], back_grid[ri][cols], back_grid[ri + 1][cols], front_grid[ri + 1][cols]))
        f_r.material_index = 1

    wall = make_bmesh_obj("cave_mural_slab", bm, mat=None, smooth_angle_deg=44.0)
    wall.data.materials.append(mat_mural)
    wall.data.materials.append(mat_limestone)
    parts.append(wall)

    # 2. Natural rocky limestone buttresses framing the outer edges + ochre grinding stone at base
    buttresses = [
        ("cave_buttress_l", (0.20, 0.22, 0.34), (-0.54, 0.14, 0.26), (4, -6, 12), 841.0),
        ("cave_buttress_r", (0.19, 0.22, 0.28), (0.54, 0.16, 0.22), (-3, 7, -14), 842.0),
        ("cave_overhang_cap", (0.48, 0.20, 0.13), (0.02, 0.10, 1.08), (8, -3, 2), 843.0),
    ]
    for bname, rads, pos, rot, sd in buttresses:
        blk = make_faceted_rock(
            bname,
            radii=rads,
            center=pos,
            rot_deg=rot,
            seed=sd,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=False,
            stratify_z=0.28,
            mat=mat_limestone,
        )
        add_bevel_and_weighted_normals(blk, width=0.006, segments=2, angle_deg=38.0)
        parts.append(blk)

    # Small carved grinding mortar & red ochre pigment lump resting on front foot-ledge
    mortar = make_faceted_rock(
        "cave_ochre_mortar",
        radii=(0.11, 0.09, 0.045),
        center=(0.24, -0.11, 0.032),
        seed=844.0,
        cragginess=0.16,
        subdiv=2,
        flatten_bottom=True,
        mat=mat_limestone,
    )
    ochre_chunk = make_faceted_rock(
        "cave_ochre_chunk",
        radii=(0.048, 0.040, 0.032),
        center=(0.24, -0.11, 0.068),
        seed=845.0,
        cragginess=0.22,
        subdiv=2,
        flatten_bottom=False,
        mat=mat_ochre_lump,
    )
    parts.extend([mortar, ochre_chunk])

    # Bake wall & rock framing cleanly into a unified 1024x1024 PBR map!
    # IMPORTANT: Because `cave_mural_slab` uses its dedicated front-projected UVMap for the Lascaux painting,
    # we keep its existing `UVMap` active while Smart-UV-baking the combined mesh onto a FRESH bake UV OR
    # bake `wall` (preserving its 0..1 mural UV!) separately from the rock buttresses so the painting stays 100% RAZOR-SHARP!
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=wall,
            asset_key="hotspot_cave_art_mural",
            resolution=1024,
            samples=28,
            preserve_existing_uv=True,  # Keeps 100% full 1024x1024 pixel density on the Lascaux mural!
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="lascaux-mural-fullcolor-v2-catmull",
        )
        rock_frame = join_mesh_objects(parts[1:], name="cave_art_frame", mat=None)
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=rock_frame,
            asset_key="hotspot_cave_art_frame",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="lascaux-frame-v1",
        )
        cave_art = join_mesh_objects([wall, rock_frame], name="hotspot_cave_art", mat=None)
    else:
        cave_art = join_mesh_objects(parts, name="hotspot_cave_art", mat=None)

    place_object_xy(
        cave_art,
        target_height=1.34,
        max_width=1.28,
        position=(CAVE_ART_XY[0], CAVE_ART_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -22.0),  # Angled clearly toward camera & artist!
    )
    raycast_ground_object(cave_art, ground_obj, sink=0.024)
    return cave_art


def _build_bone_flute(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build `hotspot_bone_flute`: hollow ivory bird-bone flute with 5 dark finger holes, eyed needle & shell beads."""
    mat_slate = make_pbr_rock_material(
        "Sap08_FluteDarkSlate",
        base_hex="#2F3338",
        dark_hex="#131619",
        highlight_hex="#565C64",
        scale=14.0,
        roughness_range=(0.56, 0.80),
        bump_strength=0.42,
        stratified=True,
    )
    mat_bone = make_pbr_ivory_material(
        "Sap08_PolishedBirdBone",
        tip_hex="#F4EBD7",
        mid_hex="#DFCDAE",
        root_hex="#9A8160",
    )
    mat_hole_dark = make_pbr_rock_material(
        "Sap08_FluteHollowDark",
        base_hex="#16110D",
        dark_hex="#080605",
        highlight_hex="#2B211A",
        scale=20.0,
        roughness_range=(0.82, 0.96),
        bump_strength=0.18,
    )
    mat_sinew = make_pbr_leather_fabric_material(
        "Sap08_SinewThread",
        base_hex="#6E4A2E",
        worn_hex="#9E734E",
        crevice_hex="#2C1B0F",
        scale=34.0,
    )
    mat_shell = make_pbr_ivory_material(
        "Sap08_CoralShellBeads",
        tip_hex="#F6DFC8",
        mid_hex="#DDA684",
        root_hex="#9C6046",
    )

    parts: list[bpy.types.Object] = []

    # 1. Flat beveled dark slate display slab elevating the delicate bone artifacts cleanly
    slab = make_faceted_rock(
        "flute_dark_slate_slab",
        radii=(0.24, 0.16, 0.036),
        center=(0.0, 0.0, 0.022),
        seed=851.0,
        cragginess=0.12,
        subdiv=3,
        flatten_bottom=True,
        stratify_z=0.30,
        mat=mat_slate,
    )
    # Flatten top display face cleanly so flute, needle & beads sit sharply above dark slate
    for v in slab.data.vertices:
        if v.co.z > 0.044:
            v.co.z = 0.044 + (v.co.z - 0.044) * 0.18
    slab.data.update()
    add_bevel_and_weighted_normals(slab, width=0.004, segments=2, angle_deg=38.0)
    parts.append(slab)

    # 2. Hollow vulture-wing bone flute with subtly flared natural joint ends (ZERO hotdog shape!)
    flute_pts = [
        (-0.195, -0.028, 0.064),
        (-0.140, -0.024, 0.066),
        (-0.040, -0.020, 0.067),
        (0.060, -0.022, 0.066),
        (0.150, -0.026, 0.065),
        (0.195, -0.028, 0.064),
    ]
    flute_r = [0.021, 0.0165, 0.0160, 0.0155, 0.0160, 0.0185]
    flute_body = loft_anatomical_tube(
        "flute_bone_shaft",
        points=flute_pts,
        radii_x=flute_r,
        radii_z_top=flute_r,
        segs=18,
        cap_start=False,
        cap_end=False,
        subsurf_levels=1,
        mat=mat_bone,
    )
    parts.append(flute_body)

    # Dark hollow interior end caps + 5 recessed dark finger-hole bores with crisp beveled bone rims!
    for end_x, rad in ((-0.196, 0.0155), (0.196, 0.0135)):
        parts.append(
            make_beveled_cylinder(
                f"flute_bore_{end_x:.2f}",
                r_bot=rad,
                r_top=rad,
                height=0.016,
                segs=16,
                center=(end_x, -0.028, 0.064),
                rot_deg=(0.0, 90.0, 0.0),
                bevel_width=0.001,
                mat=mat_hole_dark,
            )
        )

    # V-notched mouthpiece embouchure + 5 clearly readable dark circular finger holes along top crest!
    hole_xs = (-0.115, -0.062, -0.010, 0.042, 0.094)
    for hi, hx in enumerate(hole_xs):
        # Slightly raised carved rim collar around each finger hole
        parts.append(
            make_beveled_cylinder(
                f"flute_hole_rim_{hi}",
                r_bot=0.0085,
                r_top=0.0078,
                height=0.006,
                segs=14,
                center=(hx, -0.022, 0.080),
                bevel_width=0.0012,
                mat=mat_bone,
            )
        )
        # Deep crisp dark finger-hole bore center
        parts.append(
            make_beveled_cylinder(
                f"flute_hole_bore_{hi}",
                r_bot=0.0058,
                r_top=0.0058,
                height=0.008,
                segs=14,
                center=(hx, -0.022, 0.0815),
                bevel_width=0.0008,
                mat=mat_hole_dark,
            )
        )

    # 3. Delicate tapered bone sewing needle with pierced eye & curved sinew thread!
    needle_pts = [(-0.145, 0.042, 0.052), (-0.020, 0.048, 0.053), (0.095, 0.054, 0.053), (0.142, 0.056, 0.052)]
    parts.append(
        loft_anatomical_tube(
            "bone_sewing_needle",
            points=needle_pts,
            radii_x=[0.0068, 0.0055, 0.0038, 0.0010],
            radii_z_top=[0.0042, 0.0048, 0.0036, 0.0010],
            segs=12,
            mat=mat_bone,
        )
    )
    # Dark pierced eye slot near blunt needle head
    parts.append(
        make_beveled_cylinder(
            "bone_needle_eye",
            r_bot=0.0028,
            r_top=0.0028,
            height=0.0095,
            segs=10,
            center=(-0.128, 0.043, 0.0525),
            bevel_width=0.0005,
            mat=mat_hole_dark,
        )
    )
    # S-curved sinew thread trailing from the needle eye across the dark stone!
    thread_pts = sample_bezier(
        [
            (-0.128, 0.043, 0.054),
            (-0.185, 0.068, 0.051),
            (-0.155, 0.112, 0.050),
            (-0.075, 0.105, 0.050),
        ],
        steps=14,
    )
    parts.append(
        loft_anatomical_tube(
            "needle_sinew_thread",
            points=thread_pts,
            radii_x=[0.0026] * 14,
            radii_z_top=[0.0026] * 14,
            segs=8,
            mat=mat_sinew,
        )
    )

    # 4. Strung necklace of 11 glossy cream/coral spiral shell beads curving across front-right of slab!
    bead_arc = sample_bezier(
        [
            (-0.06, -0.095, 0.052),
            (0.06, -0.118, 0.052),
            (0.165, -0.078, 0.052),
            (0.145, 0.005, 0.052),
        ],
        steps=11,
    )
    parts.append(
        loft_anatomical_tube(
            "shell_necklace_cord",
            points=bead_arc,
            radii_x=[0.0024] * 11,
            radii_z_top=[0.0024] * 11,
            segs=8,
            mat=mat_sinew,
        )
    )
    for bi, bp in enumerate(bead_arc):
        r_b = 0.0115 + 0.003 * math.sin((bi / 10.0) * math.pi)
        parts.append(
            make_faceted_rock(
                f"flute_shell_bead_{bi}",
                radii=(r_b, r_b * 0.85, r_b * 0.78),
                center=bp + Vector((0.0, 0.0, 0.004)),
                rot_deg=(8.0 * math.sin(bi), 6.0 * math.cos(bi), bi * 28.0),
                seed=855.0 + bi,
                cragginess=0.10,
                subdiv=2,
                flatten_bottom=False,
                mat=mat_shell if bi % 2 == 0 else mat_bone,
            )
        )

    flute_set = join_mesh_objects(parts, name="hotspot_bone_flute", mat=None)
    place_object_xy(
        flute_set,
        target_height=0.17,
        max_width=0.56,
        position=(BONE_FLUTE_XY[0], BONE_FLUTE_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 20.0),
    )
    raycast_ground_object(flute_set, ground_obj, sink=0.010)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=flute_set,
            asset_key="hotspot_bone_flute",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="bone-flute-needle-shells-v1",
        )
    return flute_set


def _build_hide_tent(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build `hotspot_hide_tent`: arched bent-sapling communal shelter draped in stitched hides + stone ring."""
    mat_hide_a = make_pbr_leather_fabric_material(
        "Sap08_TentHideWarm",
        base_hex="#865836",
        worn_hex="#B9885D",
        crevice_hex="#361F11",
        scale=15.0,
        roughness_range=(0.68, 0.90),
    )
    mat_hide_b = make_pbr_leather_fabric_material(
        "Sap08_TentHideDark",
        base_hex="#68432A",
        worn_hex="#946847",
        crevice_hex="#26160D",
        scale=17.0,
        roughness_range=(0.70, 0.92),
    )
    mat_wood = make_pbr_wood_material(
        "Sap08_TentFramePoles",
        bark_hex="#4A321F",
        core_hex="#7A5638",
        charred_ratio=0.04,
        scale=14.0,
    )
    mat_stone = make_pbr_rock_material(
        "Sap08_TentWeightStones",
        base_hex="#64574A",
        dark_hex="#2A221B",
        highlight_hex="#948370",
        scale=10.0,
    )
    mat_interior = make_pbr_rock_material(
        "Sap08_TentDarkInterior",
        base_hex="#1D140E",
        dark_hex="#0B0705",
        highlight_hex="#342419",
        scale=14.0,
    )

    parts: list[bpy.types.Object] = []

    # 1. Arched bent-sapling wooden dome ribs tucked snugly inside the draped hides, emerging cleanly at crown smoke vent!
    rib_angles = (-68.0, -20.0, 32.0, 88.0, 148.0, 205.0)
    for ri, deg in enumerate(rib_angles):
        rad = math.radians(deg)
        ca, sa = math.cos(rad), math.sin(rad)
        pts = sample_bezier(
            [
                (ca * 0.405, sa * 0.375, 0.0),
                (ca * 0.385, sa * 0.355, 0.42),
                (ca * 0.145, sa * 0.135, 0.72),
                (-ca * 0.055, -sa * 0.055, 0.84),
            ],
            steps=10,
        )
        parts.append(
            loft_anatomical_tube(
                f"tent_pole_{ri}",
                points=pts,
                radii_x=[0.015, 0.014, 0.013, 0.012, 0.011, 0.011, 0.010, 0.010, 0.009, 0.008],
                radii_z_top=[0.015, 0.014, 0.013, 0.012, 0.011, 0.011, 0.010, 0.010, 0.009, 0.008],
                segs=10,
                mat=mat_wood,
            )
        )

    # Prominent curved doorway arch pole framing the cozy arched front entrance (-Y)
    door_arch = sample_bezier(
        [
            (-0.16, -0.375, 0.0),
            (-0.15, -0.395, 0.28),
            (0.00, -0.345, 0.44),
            (0.15, -0.395, 0.28),
            (0.16, -0.375, 0.0),
        ],
        steps=14,
    )
    parts.append(
        loft_anatomical_tube(
            "tent_door_arch_pole",
            points=door_arch,
            radii_x=[0.018] * 14,
            radii_z_top=[0.018] * 14,
            segs=10,
            mat=mat_wood,
        )
    )

    # 2. Draped full-dome stitched animal-hide shell (306-deg coverage leaving cozy 54-deg arched doorway!)
    u_segs = 40
    v_rings = 16
    bm_shell = bmesh.new()
    s_grid: list[list[bmesh.types.BMVert]] = []
    # Wrap from -62 deg around +X -> +Y -> -X -> -118 deg (+242 deg -> wait: -90 deg is -Y front!)
    # So door center is -90 deg (-Y). Cozy 52-deg door spans [-116 deg .. -64 deg] -> shell spans [-64 deg .. +244 deg]!
    # And ABOVE doorway height (v > 0.52), close the dome completely (360 deg) over the entrance lintel!
    for vi in range(v_rings + 1):
        v = vi / float(v_rings)
        row = []
        rad_base = 0.445 * math.cos(v * math.pi * 0.48) ** 0.68
        z_base = 0.76 * math.sin(v * math.pi * 0.49)
        # Close smoothly over the top of the arched entrance doorway as v rises past 0.42
        door_half_ang = math.radians(27.0) * max(0.0, 1.0 - max(0.0, (v - 0.18) / 0.44) ** 1.6)
        a0 = -math.pi * 0.5 + door_half_ang
        a1 = math.pi * 1.5 - door_half_ang
        for ui in range(u_segs + 1):
            u = ui / float(u_segs)
            ang = a0 + u * (a1 - a0)
            drape = 0.016 * math.sin(u * math.pi * 14.0 + v * 2.4) * (1.0 - 0.55 * v)
            panel_seam = 0.007 * abs(math.sin(u * math.pi * 6.0)) * (1.0 - 0.45 * v)
            r = max(0.045, rad_base + drape + panel_seam)
            x = math.cos(ang) * r
            y = math.sin(ang) * r * 0.94
            z = max(0.0, z_base + 0.010 * math.cos(u * math.pi * 8.0) * (1.0 - v))
            row.append(bm_shell.verts.new(Vector((x, y, z))))
        s_grid.append(row)

    for vi in range(v_rings):
        for ui in range(u_segs):
            f = bm_shell.faces.new((s_grid[vi][ui], s_grid[vi][ui + 1], s_grid[vi + 1][ui + 1], s_grid[vi + 1][ui]))
            f.material_index = 0 if ((ui // 7 + vi // 5) % 2 == 0) else 1

    shell = make_bmesh_obj("tent_stitched_hides", bm_shell, mat=None, smooth_angle_deg=50.0)
    shell.data.materials.append(mat_hide_a)
    shell.data.materials.append(mat_hide_b)
    _select_only(shell)
    sol = shell.modifiers.new(name="TentHideThick", type="SOLIDIFY")
    sol.thickness = 0.014
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    recalculate_normals_outside(shell)
    set_smooth_by_angle(shell, 48.0)
    parts.append(shell)

    # Recessed dark interior shadow floor + back baffle tucked well behind the doorway (never bulges out!)
    inner_floor = make_beveled_cylinder("tent_dark_floor", 0.36, 0.36, 0.022, segs=20, center=(0.0, 0.04, 0.012), bevel_width=0.004, mat=mat_interior)
    inner_back = make_beveled_box("tent_dark_baffle", (0.38, 0.06, 0.44), (0.0, 0.14, 0.24), bevel_width=0.012, mat=mat_interior)
    parts.extend([inner_floor, inner_back])

    # Folded hide crown cap tying over the upper poles
    cap_hide = make_faceted_rock(
        "tent_crown_cap",
        radii=(0.24, 0.22, 0.12),
        center=(0.0, 0.02, 0.70),
        seed=863.0,
        cragginess=0.14,
        subdiv=2,
        flatten_bottom=True,
        mat=mat_hide_b,
    )
    parts.append(cap_hide)

    # 3. Ring of 10 beveled base weight stones pinning down the perimeter hide flaps!
    for si in range(10):
        frac = si / 9.0
        ang = math.radians(-58.0 + frac * 296.0)
        sx = math.cos(ang) * 0.445
        sy = math.sin(ang) * 0.410
        st = make_faceted_rock(
            f"tent_base_stone_{si}",
            radii=(0.068, 0.056, 0.044),
            center=(sx, sy, 0.028),
            rot_deg=(4.0 * math.sin(si), -4.0 * math.cos(si), math.degrees(ang)),
            seed=865.0 + si * 1.7,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_stone,
        )
        add_bevel_and_weighted_normals(st, width=0.004, segments=2, angle_deg=38.0)
        parts.append(st)

    tent = join_mesh_objects(parts, name="hotspot_hide_tent", mat=None)
    place_object_xy(
        tent,
        target_height=0.92,
        max_width=0.96,
        position=(HIDE_TENT_XY[0], HIDE_TENT_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 34.0),  # Doorway angled gracefully toward camera & center!
    )
    raycast_ground_object(tent, ground_obj, sink=0.016)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=tent,
            asset_key="hotspot_hide_tent",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="hide-tent-communal-v1",
        )
    return tent


def _build_cavern_hearth_and_stalagmites(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build cavern hearth stone ring + HDR glowing coals at `HEARTH_XY` and damp rim stalagmites (`habitat_props`)."""
    mat_stalagmite = make_pbr_rock_material(
        "Sap08_DampStalagmite",
        base_hex="#8E7559",
        dark_hex="#3A2D20",
        highlight_hex="#C8AF8A",
        scale=10.5,
        roughness_range=(0.24, 0.56),
        bump_strength=0.44,
        coat_weight=0.68,  # Damp mineral cave sheen!
        stratified=True,
    )
    mat_hearth_stone = make_pbr_rock_material(
        "Sap08_CavernHearthStone",
        base_hex="#3A312B",
        dark_hex="#15110E",
        highlight_hex="#5E5248",
        scale=12.0,
    )
    mat_coals = make_pbr_ember_charcoal_material(
        "Sap08_CavernEmbers",
        char_hex="#100C0A",
        ash_hex="#2B2522",
        ember_mid_hex="#FF480C",
        ember_hot_hex="#FFBE3C",
        emission_strength=2.4,
        scale=20.0,
    )
    mat_wood = make_pbr_wood_material(
        "Sap08_HearthKindling",
        bark_hex="#2E1E14",
        core_hex="#4F3622",
        charred_ratio=0.58,
        scale=16.0,
    )

    parts: list[bpy.types.Object] = []

    # 1. Compact cavern hearth stone circle & glowing coals right at `HEARTH_XY` (aligned with `biome_08_cave_torch`)!
    hx, hy = HEARTH_XY
    for i in range(9):
        ang = (2.0 * math.pi * i) / 9.0
        r = 0.165
        st = make_faceted_rock(
            f"cav_hearth_stone_{i}",
            radii=(0.052, 0.044, 0.036),
            center=(hx + math.cos(ang) * r, hy + math.sin(ang) * r, 0.19),
            rot_deg=(4.0, -3.0, math.degrees(ang)),
            seed=870.0 + i * 1.4,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_hearth_stone,
        )
        add_bevel_and_weighted_normals(st, width=0.003, segments=2, angle_deg=38.0)
        raycast_ground_object(st, ground_obj, sink=0.012)
        parts.append(st)

    coal_mound = make_faceted_rock(
        "cav_hearth_coals",
        radii=(0.135, 0.125, 0.042),
        center=(hx, hy, 0.19),
        seed=879.0,
        cragginess=0.26,
        subdiv=2,
        flatten_bottom=True,
        mat=mat_coals,
    )
    raycast_ground_object(coal_mound, ground_obj, sink=0.014)
    parts.append(coal_mound)

    for li, (ox, oy, rot) in enumerate([(-0.04, -0.02, (70, 12, 24)), (0.04, 0.02, (66, -15, 148)), (0.0, 0.04, (68, 8, 260))]):
        lg = make_organic_log(
            f"cav_hearth_log_{li}",
            length=0.24,
            radius_a=0.020,
            radius_b=0.015,
            center=(hx + ox, hy + oy, 0.22),
            rot_deg=rot,
            seed=882.0 + li,
            segs=10,
            rings=6,
            mat=mat_wood,
        )
        raycast_ground_object(lg, ground_obj, sink=0.004)
        parts.append(lg)

    # 2. Organic craggy damp limestone flowstone mounds & rim stalagmites framing outer cavern border!
    flowstones = [
        ((0.26, 0.96), (0.14, 0.11, 0.16), 885.0),
        ((0.40, 0.90), (0.09, 0.08, 0.11), 886.0),
        ((0.76, -0.58), (0.13, 0.10, 0.10), 887.0),
        ((0.88, -0.46), (0.09, 0.08, 0.07), 888.0),
        ((-1.12, 0.22), (0.14, 0.11, 0.18), 889.0),
        ((-1.02, 0.34), (0.10, 0.08, 0.12), 890.0),
    ]
    for si, ((sx, sy), rads, sd) in enumerate(flowstones):
        st_obj = make_faceted_rock(
            f"cav_flowstone_{si}",
            radii=rads,
            center=(sx, sy, 0.19),
            rot_deg=(4.0 * math.sin(si), -4.0 * math.cos(si), si * 35.0),
            seed=sd,
            cragginess=0.22,
            subdiv=3,
            flatten_bottom=True,
            stratify_z=0.35,
            mat=mat_stalagmite,
        )
        add_bevel_and_weighted_normals(st_obj, width=0.004, segments=2, angle_deg=38.0)
        raycast_ground_object(st_obj, ground_obj, sink=0.016)
        parts.append(st_obj)

    props = join_mesh_objects(parts, name="habitat_props", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=props,
            asset_key="habitat_props",
            resolution=512,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.4,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="cavern-hearth-stalagmites-v1",
        )
    return props


def build_stage_08_sapiens_early(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-08-sapiens-early` Upper Paleolithic Cognitive Dawn diorama."""
    # 1. Warm ochre limestone cavern floor with hearth pit & damp rim ledges
    ground_mat = make_pbr_terrain_material(
        "Sap08_CavernLimestoneFloor",
        soil_hex="#7D5E43",
        dark_hex="#362619",
        accent_hex="#B5916B",
        ash_center_xy=HEARTH_XY,
        ash_radius=0.38,
        scale=5.8,
        roughness_range=(0.72, 0.94),
        bump_strength=0.46,
    )
    ground = _sculpt_cavern_ground(ground_mat)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=ground,
            asset_key="habitat_ground",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="sapiens08-cavern-ground-v1",
        )

    # 2. Tier 3 Hero: Female Early *Homo sapiens* artist (`1.66m`, braided hair + shell beads + ochre reed)
    sapiens_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="homo_sapiens_early",
        target_height_m=1.66,
        macro_details={
            "gender": 0.08,
            "age": 0.34,
            "muscle": 0.44,
            "weight": 0.36,
            "proportions": 0.56,
            "height": 0.50,
            "race": {"african": 0.65, "caucasian": 0.25, "asian": 0.10},
        },
        morph_targets={
            # Modern high vertical forehead, delicate chin & refined globular cranium!
            "forehead-trans-forward": 0.30,
            "chin-prominent-incr": 0.28,
        },
        skin_keyword="Young african female",
        hair_keyword="braid01",
        hair_tint_hex="#201610",
        eyebrow_keyword="eyebrow002",
        eyebrow_tint_hex="#1D140F",
        eye_variant="low-poly",
        skin_grime_hex="#6A3820",
        skin_grime_amount=0.10,
        skin_roughness_range=(0.48, 0.72),
        # Expressive artist pose: torso turned gently toward cave wall (-X), right arm raised holding
        # ochre reed toward the bison mural, left hand cradling pigment dish!
        pose_world_rotations={
            "spine_01": [("X", 2.0), ("Z", -4.0)],
            "spine_02": [("X", 2.0), ("Z", -5.0)],
            "spine_03": [("X", 1.0), ("Z", -4.0)],
            "neck_01": [("X", -2.0), ("Z", -8.0)],
            "head": [("X", -4.0), ("Z", -12.0)],
            # Graceful balanced stance
            "thigh_r": [("X", -8.0), ("Y", 2.0), ("Z", -4.0)],
            "calf_r": [("X", 11.0)],
            "foot_r": [("X", -3.0)],
            "thigh_l": [("X", 6.0), ("Y", -2.0), ("Z", 4.0)],
            "calf_l": [("X", 8.0)],
            "foot_l": [("X", -14.0)],
            # Right arm (-X, viewer's left): lowered smoothly to mural height aiming ochre reed directly at Lascaux bison!
            "clavicle_r": [("Y", -2.0)],
            "upperarm_r": [("Y", 8.0), ("X", -22.0), ("Z", -12.0)],
            "lowerarm_r": [("X", -34.0), ("Z", 14.0)],
            "hand_r": [("Y", -10.0), ("Z", 8.0)],
            # Left arm (+X, viewer's right): held cleanly forward-below chest cradling stone ochre pigment dish!
            "clavicle_l": [("Y", 2.0)],
            "upperarm_l": [("Y", 34.0), ("X", -14.0), ("Z", 6.0)],
            "lowerarm_l": [("X", -48.0), ("Z", -10.0)],
            "hand_l": [("Y", 14.0), ("X", -8.0)],
        },
        finger_curl_r=0.72,
        finger_curl_l=0.45,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=1024,
        gear_cache_salt="sapiens08-artist-gear-v2-belt",
        custom_gear_builder=_build_sapiens_early_gear,
    )

    specimen = build_mpfb_hominin(
        spec=sapiens_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-22.0,  # Gently angled toward painted cavern wall & hearth on viewer's left!
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.006, foot_band_height=0.065)

    # 3. Tier 2: Curved limestone wall with full-color baked Lascaux mural
    _build_cave_art_wall(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 2: Hollow ivory vulture-bone flute, eyed needle & spiral shell beads
    _build_bone_flute(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 2: Communal stitched hide tent on bent-wood arch frame
    _build_hide_tent(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Cavern hearth stones + HDR glowing coals (synced to `biome_08_cave_torch`) & damp stalagmites
    _build_cavern_hearth_and_stalagmites(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_08_LIGHTING_THEME,
    }
