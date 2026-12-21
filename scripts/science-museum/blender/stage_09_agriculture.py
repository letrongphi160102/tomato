"""Stage 09 (`stage-09-agriculture`) — Neolithic Farming & Writing Diorama (Blender 5.3 PBR).

- `habitat_ground`: Rich Mesopotamian alluvial soil sculpted with parallel plowed furrows on the
  left and a recessed meandering irrigation canal ditch aligned 1:1 with Three.js
  `biome_09_irrigation_canal` (`x ≈ 0.42 + 0.22 * sin(v * 1.35 * pi)`) (`1024px`).
- `specimen_main` (Neolithic Mesopotamian Farmer — Male, `1.70m`, Tier 3 `MPFB2`):
  * Sturdy settled farmer with short dark hair & trimmed beard, wearing a woven warm-cream coarse
    linen robe cinched with a leather belt & strapped leather sandals; gripping a **curved wooden
    sickle inset with serrated flint blades** in his right hand and cradling a **bound golden
    emmer wheat sheaf with sculpted grain ears** in his left arm (`1024px` body + `1024px` gear).
- `hotspot_wheat_field`: Golden emmer wheat cluster with distinct heavy grain heads, a woven 3D
  wicker harvest basket brimming with grain, and a full-flesh **Sub-D curly cream-wool
  domesticated sheep** standing naturally beside it (`1024px`).
- `hotspot_cuneiform_tablet` (**Tier 1 — Smithsonian CC0**): Authentic Ur III Cuneiform Tablet
  (`.museum-assets-raw/02-downloaded-cc0/stage-09-agriculture__hotspot_cuneiform_tablet.glb`)
  preserving 100% of its `1024x1024` baked terracotta clay texture & crisp wedge impressions,
  propped angled toward the viewer on a beveled cedar display easel beside a beveled triangular
  reed stylus.
- `hotspot_mudbrick_house`: Mesopotamian / Çatalhöyük beveled sun-baked adobe house with hairline
  plaster cracks, protruding timber roof beams, leaning wooden roof ladder, terracotta clay
  amphorae jars, and a woven textile sun-shade awning (`1024px`).
"""

from __future__ import annotations

import math
import os
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from chapter3_lib import (
    build_neolithic_sheep_parts,
    make_beveled_box,
    make_beveled_cylinder,
    make_pbr_mudbrick_plaster_material,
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
    CC0_DIR,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    import_tier1_cc0_preserve_pbr,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_pbr_leather_fabric_material,
    make_pbr_rock_material,
    make_pbr_terrain_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    recalculate_normals_outside,
    set_smooth_by_angle,
)
from wildlife_lib import make_pbr_knapped_flint_material, sample_bezier

STAGE_ID = "stage-09-agriculture"
EXPECTED_HOTSPOTS = ["wheat_field", "cuneiform_tablet", "mudbrick_house"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
# Irrigation canal runs along x ≈ 0.42 + 0.22 * sin(v * 1.35 * pi) for y in [-1.04, +1.04].
# Keep farmer at x=-0.06, wheat+sheep at x=-0.76, cuneiform at x=+0.82 (front-right bank), house at x=+0.86 (back-right bank)!
SPECIMEN_XY = (-0.06, 0.02)
WHEAT_FIELD_XY = (-0.76, -0.34)
CUNEIFORM_XY = (0.76, -0.58)
MUDBRICK_HOUSE_XY = (0.86, 0.56)

# Warm golden Fertile Crescent harvest lighting matching `stages.ts` `stage-09-agriculture.cinematicTheme`
STAGE_09_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#18293A",
    "skyHorizon": "#8C7847",
    "skyNadir": "#1E1B12",
    "keyLightColor": "#FFE4A6",
    "keyLightEnergy": 460.0,
    "keyLightPos": (5.4, -4.2, 6.2),
    "rimLightColor": "#E8C06C",
    "rimLightEnergy": 220.0,
    "rimLightPos": (-4.6, 4.0, 4.0),
    "fillLightColor": "#DFCA94",
    "fillLightEnergy": 145.0,
    "fillLightPos": (-3.2, -3.6, 2.8),
    "worldStrength": 0.96,
    "cameraPos": (0.06, -4.35, 1.68),
    "cameraTarget": (0.02, 0.02, 0.96),
    "cameraLensMm": 39.0,
}


def _canal_center_x(blender_y: float, r_limit: float = 1.26) -> float:
    """Exact Blender-XY mirror of `biome-shaders.ts` `createIrrigationCanalGeometry`."""
    z_three = -blender_y
    v = max(0.0, min(1.0, (z_three + r_limit * 0.82) / max(1e-4, r_limit * 1.64)))
    return 0.42 + math.sin(v * math.pi * 1.35) * 0.22


def _sculpt_mesopotamian_ground(mat: bpy.types.Material) -> bpy.types.Object:
    """Sculpt fertile alluvial farmland with plowed soil furrows & recessed meandering irrigation ditch."""
    rings = 30
    segs = 76
    radius = 1.44
    bm = bmesh.new()

    def farm_z(x: float, y: float, rn: float) -> float:
        edge_fade = max(0.0, 1.0 - (rn ** 3.6))
        macro = 0.016 * math.sin(x * 2.5 + 9.2) * math.cos(y * 2.2 - 0.7)

        # Parallel plowed agricultural furrows across western wheat terrace (x < 0.16)
        furrow_zone = max(0.0, min(1.0, (0.16 - x) / 0.24)) * max(0.0, 1.0 - rn ** 2.4)
        furrows = 0.015 * math.sin((y * 16.5 + x * 4.0)) * furrow_zone

        # Recessed meandering irrigation canal trough aligned 1:1 with `biome_09_irrigation_canal`!
        cx = _canal_center_x(y, r_limit=radius * 0.88)
        dist_canal = abs(x - cx)
        in_y = max(0.0, 1.0 - (abs(y) / 1.15) ** 6.0)
        canal_dip = -0.056 * math.exp(-((dist_canal / 0.135) ** 2)) * in_y
        # Subtle raised irrigation mud levees flanking both sides of the ditch
        levee = 0.015 * math.exp(-(((dist_canal - 0.20) / 0.085) ** 2)) * in_y

        rim_slope = -0.044 * (max(0.0, rn - 0.82) / 0.18) ** 1.7
        return 0.18 + edge_fade * (macro + furrows + canal_dip + levee) + rim_slope

    center_top = bm.verts.new(Vector((0.0, 0.0, farm_z(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            rim_mod = 1.0 + 0.038 * math.sin(ang * 3.0 + 2.1) + 0.022 * math.cos(ang * 5.0 - 0.5)
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, farm_z(x, y, rn)))))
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
        jit = 0.012 * math.sin(ang * 11.0 + 9.0)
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


def _make_wheat_stalk_with_ear(
    name: str,
    p_base: Vector,
    p_mid: Vector,
    p_tip: Vector,
    mat_stalk: bpy.types.Material,
    mat_grain: bpy.types.Material,
    ear_scale: float = 1.0,
) -> list[bpy.types.Object]:
    """Sculpt a curved golden emmer wheat stalk topped by a distinct plump segmented grain ear."""
    pts = sample_bezier([p_base, p_mid, p_tip], steps=7)
    stalk = loft_anatomical_tube(
        f"{name}_stem",
        points=pts[:5],
        radii_x=[0.0058, 0.0052, 0.0048, 0.0044, 0.0040],
        radii_z_top=[0.0058, 0.0052, 0.0048, 0.0044, 0.0040],
        segs=8,
        mat=mat_stalk,
    )
    # Plump segmented bearded wheat ear along upper third of stalk
    ear_pts = sample_bezier([pts[4], pts[5], pts[6]], steps=7)
    ear_r = [0.006, 0.013, 0.0155, 0.016, 0.0145, 0.010, 0.003]
    ear = loft_anatomical_tube(
        f"{name}_ear",
        points=ear_pts,
        radii_x=[r * ear_scale for r in ear_r],
        radii_z_top=[r * ear_scale * 0.85 for r in ear_r],
        segs=10,
        profile_fn=lambda t, th: (
            1.0 + 0.18 * math.sin(t * 26.0) * math.cos(th * 2.0),
            1.0 + 0.14 * math.cos(t * 26.0),
        ),
        mat=mat_grain,
    )
    return [stalk, ear]


def _build_neolithic_farmer_gear(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Author coarse cream linen tunic, trimmed beard, leather belt & sandals, flint sickle & bound wheat sheaf."""
    body = ctx["body_obj"]
    lm = ctx["landmarks"]

    mat_linen = make_pbr_woven_cloth_material(
        "Agri_CoarseCreamLinen",
        base_hex="#DED1B5",
        highlight_hex="#F2E8D2",
        dark_hex="#928368",
        weave_scale=52.0,
        roughness_range=(0.74, 0.94),
        bump_strength=0.30,
    )
    mat_trim = make_pbr_woven_cloth_material(
        "Agri_LinenBorder",
        base_hex="#A46B3E",
        highlight_hex="#C88E5E",
        dark_hex="#5A361C",
        weave_scale=64.0,
    )
    mat_leather = make_pbr_leather_fabric_material(
        "Agri_BeltSandalsLeather",
        base_hex="#5A3820",
        worn_hex="#845836",
        crevice_hex="#24140B",
        scale=24.0,
    )
    mat_wood = make_pbr_wood_material(
        "Agri_SickleWood",
        bark_hex="#5A3C22",
        core_hex="#8B6440",
        charred_ratio=0.02,
        scale=18.0,
    )
    mat_flint = make_pbr_knapped_flint_material(
        "Agri_SickleFlintBlades",
        base_hex="#68645C",
        dark_hex="#2A2824",
        edge_hex="#BEB9AE",
        roughness_range=(0.24, 0.48),
    )
    mat_wheat_stalk = make_pbr_wood_material(
        "Agri_WheatStalks",
        bark_hex="#B99138",
        core_hex="#DEC062",
        charred_ratio=0.0,
        scale=22.0,
        roughness_range=(0.62, 0.84),
    )
    mat_wheat_ear = make_pbr_woven_cloth_material(
        "Agri_GoldenWheatEars",
        base_hex="#DFA93C",
        highlight_hex="#F7D272",
        dark_hex="#8F6318",
        weave_scale=44.0,
        roughness_range=(0.56, 0.78),
        bump_strength=0.36,
    )
    mat_beard = make_pbr_woven_cloth_material(
        "Agri_TrimmedBeard",
        base_hex="#261B14",
        highlight_hex="#403025",
        dark_hex="#120C09",
        weave_scale=72.0,
        roughness_range=(0.76, 0.94),
    )

    parts: list[bpy.types.Object] = []
    pelvis = lm["pelvis"]
    spine3 = lm["spine_03"]
    neck = lm["neck"]
    head = lm["head"]
    cx, cy = pelvis.x, pelvis.y

    # 1. Neatly trimmed Mesopotamian farmer beard (strictly along jawline/chin, mouth & nose clear!)
    chin_z = neck.z * 0.56 + head.z * 0.44
    ok_c, chin_hit, _cn, _cf = body.ray_cast(Vector((head.x, head.y - 0.45, chin_z)), Vector((0.0, 1.0, 0.0)))
    chin_pt = chin_hit if ok_c else Vector((head.x, head.y - 0.09, chin_z))
    beard_arc = sample_bezier(
        [
            Vector((head.x - 0.060, chin_pt.y + 0.056, chin_pt.z + 0.022)),
            Vector((head.x - 0.038, chin_pt.y + 0.008, chin_pt.z - 0.010)),
            Vector((head.x, chin_pt.y - 0.008, chin_pt.z - 0.028)),
            Vector((head.x + 0.038, chin_pt.y + 0.008, chin_pt.z - 0.010)),
            Vector((head.x + 0.060, chin_pt.y + 0.056, chin_pt.z + 0.022)),
        ],
        steps=12,
    )
    parts.append(
        loft_anatomical_tube(
            "agri_trimmed_beard",
            points=beard_arc,
            radii_x=[0.010 + 0.012 * math.sin((k / 11.0) * math.pi) for k in range(12)],
            radii_z_top=[0.012 + 0.014 * math.sin((k / 11.0) * math.pi) for k in range(12)],
            segs=10,
            subsurf_levels=1,
            mat=mat_beard,
        )
    )

    # 2. Coarse cream woven linen knee-length robe anchored cleanly at collarbone (`neck.z - 0.032`)!
    segs = 44
    rows = 20
    z_top = neck.z - 0.032
    z_bot = pelvis.z - 0.46  # Knee-length tunic robe
    bm_robe = bmesh.new()
    grid: list[list[bmesh.types.BMVert]] = []

    for ri in range(rows + 1):
        t = ri / float(rows)
        z_lvl = z_top * (1.0 - t) + z_bot * t
        r_ring: list[float] = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            ca, sa = math.cos(ang), math.sin(ang)
            max_r = math.hypot(0.195 * ca, 0.185 * sa) + 0.035 * t
            r_s = _sample_body_cross_section(body, (cx, cy), z_lvl, ang, fallback_r=max_r * 0.88)
            r_ring.append(min(r_s, max_r))
        for _ in range(4):
            r_ring = [0.25 * r_ring[(i - 1) % segs] + 0.50 * r_ring[i] + 0.25 * r_ring[(i + 1) % segs] for i in range(segs)]

        row_v = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            # Clean modest V-neck slit at front throat & generous upper chest ease so zero skin pokes!
            neck_v = -0.036 * max(0.0, -math.sin(ang)) * ((1.0 - t) ** 2.6)
            flare = 0.056 * (t ** 1.5)
            cinch = -0.016 * math.exp(-((t - 0.46) / 0.11) ** 2)
            fold = 0.009 * math.sin(ang * 10.0 + t * 2.2) * (0.20 + 0.80 * t)
            upper_ease = 0.014 * ((1.0 - t) ** 1.5)
            r = r_ring[si] + 0.022 + upper_ease + flare + cinch + fold
            row_v.append(bm_robe.verts.new(Vector((cx + math.cos(ang) * r, cy + math.sin(ang) * r, z_lvl + neck_v))))
        grid.append(row_v)

    for ri in range(rows):
        for si in range(segs):
            sn = (si + 1) % segs
            f = bm_robe.faces.new((grid[ri][si], grid[ri + 1][si], grid[ri + 1][sn], grid[ri][sn]))
            f.material_index = 1 if ri >= rows - 2 else 0

    robe = make_bmesh_obj("agri_linen_robe", bm_robe, mat=None, smooth_angle_deg=48.0)
    robe.data.materials.append(mat_linen)
    robe.data.materials.append(mat_trim)
    _select_only(robe)
    sol = robe.modifiers.new(name="RobeThick", type="SOLIDIFY")
    sol.thickness = 0.010
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    recalculate_normals_outside(robe)
    set_smooth_by_angle(robe, 44.0)
    parts.append(robe)

    # Short woven linen tunic sleeves covering upper shoulders cleanly
    for side_tag in ("l", "r"):
        sh = lm[f"upperarm_{side_tag}"]
        el = lm[f"lowerarm_{side_tag}"]
        parts.append(
            loft_anatomical_tube(
                f"agri_sleeve_{side_tag}",
                points=[sh.lerp(neck, 0.30), sh, sh.lerp(el, 0.46)],
                radii_x=[0.068, 0.072, 0.062],
                radii_z_top=[0.072, 0.072, 0.062],
                segs=14,
                subsurf_levels=1,
                mat=mat_linen,
            )
        )

    # Wide braided leather waist belt + small grain pouch
    belt_z = pelvis.z + 0.065
    belt_pts = []
    for si in range(36):
        ang = (2.0 * math.pi * si) / 36.0
        rb = min(_sample_body_cross_section(body, (cx, cy), belt_z, ang, fallback_r=0.16), 0.20) + 0.024
        belt_pts.append(Vector((cx + math.cos(ang) * rb, cy + math.sin(ang) * rb, belt_z)))
    belt_pts.append(belt_pts[0])
    parts.append(
        loft_anatomical_tube(
            "agri_waist_belt",
            points=belt_pts,
            radii_x=[0.015] * len(belt_pts),
            radii_z_top=[0.024] * len(belt_pts),
            segs=10,
            cap_start=False,
            cap_end=False,
            mat=mat_leather,
        )
    )

    # 3. Strapped leather Neolithic sandals gripping soles & ankles cleanly
    for side_tag in ("l", "r"):
        foot_h = lm[f"foot_{side_tag}"]
        foot_t = lm[f"foot_{side_tag}_t"]
        fwd = Vector((foot_t.x - foot_h.x, foot_t.y - foot_h.y, 0.0))
        fwd = fwd.normalized() if fwd.length > 1e-4 else Vector((0.0, -1.0, 0.0))
        heel = foot_h - fwd * 0.055 + Vector((0.0, 0.0, -0.052))
        toe = foot_h + fwd * 0.205 + Vector((0.0, 0.0, -0.052))
        parts.append(
            loft_anatomical_tube(
                f"agri_sandal_sole_{side_tag}",
                points=[heel, heel.lerp(toe, 0.50), toe],
                radii_x=[0.050, 0.056, 0.044],
                radii_z_top=[0.011, 0.011, 0.009],
                segs=12,
                mat=mat_leather,
            )
        )
        # Toe-arch & ankle lacing straps
        arch_c = heel.lerp(toe, 0.62) + Vector((0.0, 0.0, 0.028))
        parts.append(
            loft_anatomical_tube(
                f"agri_sandal_strap_{side_tag}",
                points=[arch_c + Vector((-0.048, 0.0, -0.020)), arch_c + Vector((0.0, 0.0, 0.022)), arch_c + Vector((0.048, 0.0, -0.020))],
                radii_x=[0.012, 0.013, 0.012],
                radii_z_top=[0.007, 0.007, 0.007],
                segs=8,
                mat=mat_leather,
            )
        )
        ank = foot_h + Vector((0.0, 0.0, 0.008))
        parts.append(
            make_beveled_cylinder(
                f"agri_sandal_ankle_{side_tag}",
                r_bot=0.050,
                r_top=0.048,
                height=0.024,
                segs=14,
                center=ank,
                bevel_width=0.002,
                mat=mat_leather,
            )
        )

    # 4. Curved Wooden Sickle inset with 6 Serrated Flint Micro-Blades held naturally forward-out in right hand!
    grip_r = lm["hand_r"].lerp(lm["middle_02_r"], 0.55)
    sickle_ctrl = [
        grip_r + Vector((0.03, 0.05, -0.09)),
        grip_r,
        grip_r + Vector((-0.07, -0.14, 0.03)),
        grip_r + Vector((-0.03, -0.27, 0.11)),
        grip_r + Vector((0.12, -0.25, 0.12)),
    ]
    sickle_pts = sample_bezier(sickle_ctrl, steps=14)
    parts.append(
        loft_anatomical_tube(
            "agri_wooden_sickle_frame",
            points=sickle_pts,
            radii_x=[0.018, 0.019, 0.018, 0.017, 0.016, 0.016, 0.015, 0.014, 0.014, 0.013, 0.012, 0.010, 0.008, 0.006],
            radii_z_top=[0.018, 0.019, 0.022, 0.024, 0.024, 0.023, 0.022, 0.020, 0.019, 0.018, 0.016, 0.014, 0.011, 0.007],
            segs=12,
            mat=mat_wood,
        )
    )
    # 6 sharp serrated flint microlith teeth jutting from inner concave curve of the sickle!
    for fi in range(5, 13):
        p_cur = sickle_pts[fi]
        p_nxt = sickle_pts[min(13, fi + 1)]
        tan = (p_nxt - p_cur).normalized()
        inward = Vector((0.0, 0.0, 1.0)).cross(tan).normalized()
        if inward.dot(grip_r - p_cur) < 0:
            inward = -inward
        blade_pos = p_cur + inward * 0.022
        parts.append(
            make_faceted_rock(
                f"agri_sickle_flint_{fi}",
                radii=(0.022, 0.018, 0.0055),
                center=blade_pos,
                rot_deg=(12.0, -8.0, math.degrees(math.atan2(tan.y, tan.x))),
                seed=910.0 + fi,
                cragginess=0.20,
                subdiv=2,
                flatten_bottom=False,
                mat=mat_flint,
            )
        )

    # 5. Detailed Bound Golden Emmer Wheat Sheaf cradled naturally in left arm (lush curved nodding grain ears!)
    grip_l = lm["hand_l"].lerp(lm["middle_02_l"], 0.50) + Vector((-0.02, -0.02, -0.01))
    sheaf_axis = Vector((0.24, -0.26, 0.93)).normalized()
    u_ax = sheaf_axis.cross(Vector((0.0, 1.0, 0.0))).normalized()
    v_ax = sheaf_axis.cross(u_ax).normalized()

    # Twine tie band cinching waist of the wheat sheaf cleanly
    parts.append(
        loft_anatomical_tube(
            "agri_sheaf_twine",
            points=[grip_l - sheaf_axis * 0.022, grip_l + sheaf_axis * 0.022],
            radii_x=[0.052, 0.052],
            radii_z_top=[0.052, 0.052],
            segs=14,
            mat=mat_leather,
        )
    )
    # 18 arched golden wheat stalks fanning outward & bowing gracefully under plump bearded grain ears!
    for si in range(18):
        ang = (2.0 * math.pi * si) / 18.0
        ring_r = 0.018 if (si % 3 == 0) else 0.040
        rad_dir = u_ax * math.cos(ang) + v_ax * math.sin(ang)
        p_bot = grip_l - sheaf_axis * (0.22 + 0.025 * (si % 3)) + rad_dir * (ring_r * 1.80)
        p_mid = grip_l + sheaf_axis * 0.12 + rad_dir * (ring_r * 1.45)
        # Heavy ripe wheat ears fan out & nod softly downward-outward like real harvested emmer grain!
        p_top = grip_l + sheaf_axis * (0.29 + 0.04 * math.sin(si * 1.9)) + rad_dir * (ring_r * 3.60) + Vector((0.0, 0.0, -0.035))
        parts.extend(_make_wheat_stalk_with_ear(f"held_wheat_{si}", p_bot, p_mid, p_top, mat_wheat_stalk, mat_wheat_ear, ear_scale=0.92))

    return parts


def _build_wheat_field_and_sheep(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_wheat_field`: golden emmer wheat stand, woven wicker grain basket & Sub-D curly sheep."""
    mat_stalk = make_pbr_wood_material(
        "Agri_FieldWheatStalk",
        bark_hex="#B58B34",
        core_hex="#DBBA5A",
        charred_ratio=0.0,
        scale=20.0,
    )
    mat_ear = make_pbr_woven_cloth_material(
        "Agri_FieldWheatEar",
        base_hex="#E2AC3A",
        highlight_hex="#FAD674",
        dark_hex="#8E6318",
        weave_scale=46.0,
        roughness_range=(0.54, 0.78),
        bump_strength=0.38,
    )
    mat_wicker = make_pbr_woven_cloth_material(
        "Agri_WickerBasket",
        base_hex="#9E7642",
        highlight_hex="#C89E64",
        dark_hex="#4C361A",
        weave_scale=34.0,
        roughness_range=(0.72, 0.92),
        bump_strength=0.45,
    )
    mat_grain_pile = make_pbr_woven_cloth_material(
        "Agri_BasketGrainMound",
        base_hex="#E5B952",
        highlight_hex="#FBE08A",
        dark_hex="#946D24",
        weave_scale=85.0,
        roughness_range=(0.64, 0.86),
        bump_strength=0.40,
    )

    parts: list[bpy.types.Object] = []

    # 1. Lush golden emmer wheat patch (22 organically arched stalks nodding under plump golden grain ears!)
    for i in range(22):
        ang = (2.0 * math.pi * i) / 22.0 + 0.25 * math.sin(i * 2.1)
        rad = 0.04 + 0.165 * ((i % 4) / 3.0)
        bx = -0.16 + math.cos(ang) * rad
        by = 0.02 + math.sin(ang) * rad * 0.85
        h = 0.40 + 0.09 * math.sin(i * 1.7)
        lean_x = math.cos(ang) * 0.145 + 0.06
        lean_y = math.sin(ang) * 0.125 - 0.04
        parts.extend(
            _make_wheat_stalk_with_ear(
                f"field_wheat_{i}",
                Vector((bx, by, 0.0)),
                Vector((bx + lean_x * 0.38, by + lean_y * 0.38, h * 0.72)),
                Vector((bx + lean_x, by + lean_y, h * 0.86)),
                mat_stalk,
                mat_ear,
                ear_scale=1.05,
            )
        )

    # 2. Woven 3D coiled wicker harvest basket overflowing with golden harvested grain!
    bx, by = -0.02, -0.20
    basket_rings = 7
    for ri in range(basket_rings):
        t = ri / float(basket_rings - 1)
        r_ring = 0.092 + 0.036 * (t ** 0.85)
        z_ring = 0.014 + t * 0.145
        pts = [
            Vector((bx + math.cos((2.0 * math.pi * s) / 24.0) * r_ring, by + math.sin((2.0 * math.pi * s) / 24.0) * r_ring, z_ring))
            for s in range(25)
        ]
        parts.append(
            loft_anatomical_tube(
                f"wicker_coil_{ri}",
                points=pts,
                radii_x=[0.012 if ri == basket_rings - 1 else 0.010] * 25,
                radii_z_top=[0.013 if ri == basket_rings - 1 else 0.011] * 25,
                segs=8,
                cap_start=False,
                cap_end=False,
                mat=mat_wicker,
            )
        )
    # Basket bottom + brimming mound of golden wheat kernels inside
    parts.append(make_beveled_cylinder("wicker_base", 0.092, 0.122, 0.135, segs=18, center=(bx, by, 0.072), bevel_width=0.004, mat=mat_wicker))
    parts.append(
        make_faceted_rock(
            "wicker_grain_pile",
            radii=(0.116, 0.116, 0.056),
            center=(bx, by, 0.148),
            seed=921.0,
            cragginess=0.14,
            subdiv=3,
            flatten_bottom=True,
            mat=mat_grain_pile,
        )
    )

    # 3. Full-flesh Sub-D curly cream-wool domesticated sheep standing naturally beside the wheat & basket!
    parts.extend(build_neolithic_sheep_parts(center=(0.24, -0.02, 0.0), rot_z_deg=26.0, scale=1.22))

    wheat_hotspot = join_mesh_objects(parts, name="hotspot_wheat_field", mat=None)
    place_object_xy(
        wheat_hotspot,
        target_height=0.64,
        max_width=0.82,
        position=(WHEAT_FIELD_XY[0], WHEAT_FIELD_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 14.0),
    )
    raycast_ground_object(wheat_hotspot, ground_obj, sink=0.014)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=wheat_hotspot,
            asset_key="hotspot_wheat_field",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="neolithic-wheat-basket-sheep-v1",
        )
    return wheat_hotspot


def _build_cuneiform_tablet(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_cuneiform_tablet`: Tier 1 Smithsonian CC0 clay scan on cedar easel + reed stylus."""
    cc0_path = os.path.join(CC0_DIR, "stage-09-agriculture__hotspot_cuneiform_tablet.glb")
    # Preserve 100% of the Smithsonian 1024x1024 baked clay albedo, normal & roughness maps!
    tablet = import_tier1_cc0_preserve_pbr(
        glb_path=cc0_path,
        node_name="cuneiform_smithsonian_scan",
        target_height=0.30,
        max_width=0.28,
        position=(0.0, -0.012, 0.068),
        rot_deg=(-16.0, 0.0, 0.0),  # Tilted gracefully upward toward viewer camera!
        max_tris=9500,
        min_roughness=0.72,
        override_roughness=None,
    )

    mat_cedar = make_pbr_wood_material(
        "Agri_EaselCedarWood",
        bark_hex="#5A3921",
        core_hex="#8A5D38",
        charred_ratio=0.03,
        scale=15.0,
    )
    mat_reed_stylus = make_pbr_wood_material(
        "Agri_ReedStylus",
        bark_hex="#B08F54",
        core_hex="#D8BC7C",
        charred_ratio=0.0,
        scale=20.0,
        roughness_range=(0.46, 0.68),
    )

    stand_parts: list[bpy.types.Object] = [
        # Beveled Mesopotamian scribe display base plinth
        make_beveled_box("cuneiform_stand_base", (0.34, 0.24, 0.036), (0.0, 0.02, 0.018), bevel_width=0.006, mat=mat_cedar),
        # Front lip ledge cradling the clay tablet bottom cleanly
        make_beveled_box("cuneiform_front_lip", (0.28, 0.038, 0.036), (0.0, -0.072, 0.048), bevel_width=0.004, mat=mat_cedar),
        # Angled back easel struts supporting the tilted clay tablet
        make_beveled_box("cuneiform_strut_l", (0.028, 0.028, 0.28), (-0.075, 0.072, 0.145), rot_deg=(-22.0, 0.0, 0.0), bevel_width=0.004, mat=mat_cedar),
        make_beveled_box("cuneiform_strut_r", (0.028, 0.028, 0.28), (0.075, 0.072, 0.145), rot_deg=(-22.0, 0.0, 0.0), bevel_width=0.004, mat=mat_cedar),
        make_beveled_box("cuneiform_crossbar", (0.19, 0.024, 0.028), (0.0, 0.072, 0.19), rot_deg=(-16.0, 0.0, 0.0), bevel_width=0.003, mat=mat_cedar),
        # Triangular-tipped beveled Mesopotamian reed stylus resting cleanly beside the tablet!
        make_beveled_cylinder(
            "cuneiform_reed_stylus",
            r_bot=0.0095,
            r_top=0.0065,
            height=0.25,
            segs=3,  # Iconic wedge-shaped triangular reed stylus cross-section!
            center=(0.145, -0.068, 0.044),
            rot_deg=(88.0, 0.0, 68.0),
            bevel_width=0.0015,
            mat=mat_reed_stylus,
        ),
    ]

    easel = join_mesh_objects(stand_parts, name="cuneiform_wooden_easel", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=easel,
            asset_key="hotspot_cuneiform_easel",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=0.95,
            cache_salt="cuneiform-cedar-easel-v1",
        )

    # Join Smithsonian scan + baked easel preserving BOTH material slots & authentic 1K clay textures!
    combined = join_mesh_objects([tablet, easel], name="hotspot_cuneiform_tablet", mat=None)
    place_object_xy(
        combined,
        target_height=0.39,
        max_width=0.42,
        position=(CUNEIFORM_XY[0], CUNEIFORM_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -24.0),  # Angled warmly toward viewer!
    )
    raycast_ground_object(combined, ground_obj, sink=0.010)
    return combined


def _build_mudbrick_house(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_mudbrick_house`: beveled Mesopotamian adobe home + ladder + clay amphorae + awning."""
    mat_adobe = make_pbr_mudbrick_plaster_material("Agri_HouseAdobePlaster")
    mat_adobe_dark = make_pbr_mudbrick_plaster_material(
        "Agri_HouseAdobeTrim",
        base_hex="#9A744B",
        warm_hex="#B89266",
        dark_hex="#4C351E",
        scale=11.0,
    )
    mat_timber = make_pbr_wood_material(
        "Agri_RoofTimberLadder",
        bark_hex="#543822",
        core_hex="#825D3B",
        charred_ratio=0.04,
        scale=15.0,
    )
    mat_terracotta = make_pbr_mudbrick_plaster_material(
        "Agri_TerracottaAmphora",
        base_hex="#B65B38",
        warm_hex="#D67C56",
        dark_hex="#5A2816",
        scale=16.0,
    )
    mat_awning = make_pbr_woven_cloth_material(
        "Agri_WovenCanopyAwning",
        base_hex="#C9A878",
        highlight_hex="#E4CA9E",
        dark_hex="#7A5E3B",
        weave_scale=42.0,
    )
    mat_recess = make_pbr_rock_material(
        "Agri_WindowDoorShadow",
        base_hex="#1B130D",
        dark_hex="#0B0704",
        highlight_hex="#2E2118",
    )

    parts: list[bpy.types.Object] = [
        # Main beveled mudbrick dwelling block + stepped parapet cornice
        make_beveled_box("house_main_body", (0.58, 0.46, 0.42), (0.0, 0.0, 0.21), bevel_width=0.018, bevel_segments=3, mat=mat_adobe),
        make_beveled_box("house_parapet_rim", (0.61, 0.49, 0.075), (0.0, 0.0, 0.445), bevel_width=0.012, bevel_segments=2, mat=mat_adobe_dark),
        # Upper rooftop granary/living loft room (classic Çatalhöyük / Ur stepped terrace!)
        make_beveled_box("house_upper_room", (0.28, 0.26, 0.24), (-0.11, 0.06, 0.58), bevel_width=0.014, bevel_segments=2, mat=mat_adobe),
        # Recessed dark doorway & small high Mesopotamian clerestory window
        make_beveled_box("house_door_frame", (0.14, 0.04, 0.24), (0.11, -0.225, 0.12), bevel_width=0.005, mat=mat_timber),
        make_beveled_box("house_door_shadow", (0.10, 0.03, 0.21), (0.11, -0.232, 0.11), bevel_width=0.003, mat=mat_recess),
        make_beveled_box("house_window_1", (0.085, 0.03, 0.075), (-0.14, -0.226, 0.30), bevel_width=0.004, mat=mat_recess),
        make_beveled_box("house_window_upper", (0.075, 0.03, 0.070), (-0.11, -0.068, 0.59), bevel_width=0.004, mat=mat_recess),
    ]

    # Protruding circular cedar roof beams along front parapet edge (signature ancient mudbrick detail!)
    for bi in range(6):
        bx = -0.22 + bi * 0.088
        parts.append(
            make_beveled_cylinder(
                f"house_roof_beam_{bi}",
                r_bot=0.015,
                r_top=0.014,
                height=0.10,
                segs=10,
                center=(bx, -0.24, 0.405),
                rot_deg=(90.0, 0.0, 0.0),
                bevel_width=0.002,
                mat=mat_timber,
            )
        )

    # Leaning wooden roof access ladder (classic Çatalhöyük rooftop entry!)
    for side_x in (-0.21, -0.08):
        parts.append(
            make_beveled_cylinder(
                f"house_ladder_rail_{side_x:.2f}",
                r_bot=0.013,
                r_top=0.011,
                height=0.58,
                segs=10,
                center=(side_x, -0.295, 0.25),
                rot_deg=(-16.0, 0.0, 0.0),
                bevel_width=0.002,
                mat=mat_timber,
            )
        )
    for ri, rz in enumerate((0.08, 0.18, 0.28, 0.38, 0.47)):
        ry = -0.355 + rz * 0.28
        parts.append(
            make_beveled_cylinder(
                f"house_ladder_rung_{ri}",
                r_bot=0.0085,
                r_top=0.0085,
                height=0.145,
                segs=8,
                center=(-0.145, ry, rz),
                rot_deg=(0.0, 90.0, 0.0),
                bevel_width=0.001,
                mat=mat_timber,
            )
        )

    # Woven textile rooftop sun-shade canopy supported on slender wooden poles!
    for px, py in ((0.06, -0.14), (0.26, -0.14), (0.26, 0.14)):
        parts.append(
            make_beveled_cylinder(
                f"house_awning_pole_{px:.2f}_{py:.2f}",
                r_bot=0.011,
                r_top=0.010,
                height=0.24,
                segs=8,
                center=(px, py, 0.58),
                bevel_width=0.001,
                mat=mat_timber,
            )
        )
    parts.append(
        make_beveled_box(
            "house_woven_awning",
            (0.26, 0.32, 0.016),
            (0.15, 0.0, 0.695),
            rot_deg=(6.0, -8.0, 0.0),
            bevel_width=0.004,
            mat=mat_awning,
        )
    )

    # Two sculpted wheel-thrown terracotta clay amphorae jars beside the front doorway!
    for ji, (jx, jy, jh, jr) in enumerate(((0.24, -0.25, 0.18, 0.062), (0.33, -0.17, 0.13, 0.048))):
        jar_pts = [(jx, jy, 0.0), (jx, jy, jh * 0.24), (jx, jy, jh * 0.56), (jx, jy, jh * 0.82), (jx, jy, jh)]
        jar_r = [jr * 0.55, jr * 0.96, jr * 1.00, jr * 0.48, jr * 0.64]
        parts.append(
            loft_anatomical_tube(
                f"house_clay_amphora_{ji}",
                points=jar_pts,
                radii_x=jar_r,
                radii_z_top=jar_r,
                segs=16,
                subsurf_levels=1,
                mat=mat_terracotta,
            )
        )

    house = join_mesh_objects(parts, name="hotspot_mudbrick_house", mat=None)
    place_object_xy(
        house,
        target_height=0.92,
        max_width=0.96,
        position=(MUDBRICK_HOUSE_XY[0], MUDBRICK_HOUSE_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 26.0),
    )
    raycast_ground_object(house, ground_obj, sink=0.016)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=house,
            asset_key="hotspot_mudbrick_house",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="mudbrick-house-amphorae-awning-v1",
        )
    return house


def _build_village_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build river-cobble irrigation bank stones & ceramic grain storage jar (`habitat_props`)."""
    mat_cobble = make_pbr_rock_material(
        "Agri_RiverBankStones",
        base_hex="#7A6D5B",
        dark_hex="#362F26",
        highlight_hex="#AFA28E",
        scale=12.0,
    )
    mat_clay = make_pbr_mudbrick_plaster_material(
        "Agri_GrainJarClay",
        base_hex="#B45E3B",
        warm_hex="#D4805C",
        dark_hex="#5A2B18",
        scale=18.0,
    )

    parts: list[bpy.types.Object] = []
    # Smooth river stones lining subtle edges of the irrigation ditch & western field border
    for idx, (xy, rads, sd) in enumerate(
        [
            ((-0.44, 0.72), (0.12, 0.09, 0.052), 951.0),
            ((-0.26, 0.82), (0.09, 0.07, 0.044), 952.0),
            ((0.18, -0.78), (0.08, 0.06, 0.038), 953.0),
            ((0.14, 0.42), (0.07, 0.06, 0.035), 954.0),
            ((-0.96, 0.24), (0.11, 0.08, 0.048), 955.0),
        ]
    ):
        rk = make_faceted_rock(
            f"agri_river_stone_{idx}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(3.0, -3.0, idx * 34.0),
            seed=sd,
            cragginess=0.18,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_cobble,
        )
        add_bevel_and_weighted_normals(rk, width=0.003, segments=2, angle_deg=38.0)
        raycast_ground_object(rk, ground_obj, sink=0.012)
        parts.append(rk)

    # Extra terracotta grain storage jar sitting cleanly in open space back-left (zero overlap with farmer legs!)
    jx, jy = -0.62, 0.58
    jar = loft_anatomical_tube(
        "agri_field_grain_jar",
        points=[(jx, jy, 0.0), (jx, jy, 0.08), (jx, jy, 0.18), (jx, jy, 0.26), (jx, jy, 0.30)],
        radii_x=[0.068, 0.112, 0.116, 0.056, 0.072],
        radii_z_top=[0.068, 0.112, 0.116, 0.056, 0.072],
        segs=18,
        subsurf_levels=1,
        mat=mat_clay,
    )
    raycast_ground_object(jar, ground_obj, sink=0.010)
    parts.append(jar)

    props = join_mesh_objects(parts, name="habitat_props", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=props,
            asset_key="habitat_props",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=0.95,
            cache_salt="agri-props-v1",
        )
    return props


def build_stage_09_agriculture(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-09-agriculture` Neolithic Farming & Writing diorama."""
    # 1. Sculpted Mesopotamian plowed alluvial soil with meandering irrigation ditch
    ground_mat = make_pbr_terrain_material(
        "Agri_MesopotamianAlluvialLoam",
        soil_hex="#6B4D30",
        dark_hex="#342314",
        accent_hex="#A48154",
        scale=6.2,
        roughness_range=(0.74, 0.95),
        bump_strength=0.50,
    )
    ground = _sculpt_mesopotamian_ground(ground_mat)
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
            cache_salt="agri09-furrowed-canal-ground-v1",
        )

    # 2. Tier 3 Hero: Male Neolithic Mesopotamian Farmer (`1.70m`, cream linen tunic, flint sickle + wheat sheaf)
    farmer_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="neolithic_farmer",
        target_height_m=1.70,
        macro_details={
            "gender": 0.96,
            "age": 0.46,
            "muscle": 0.68,
            "weight": 0.48,
            "proportions": 0.54,
            "height": 0.54,
            "race": {"caucasian": 0.62, "african": 0.24, "asian": 0.14},
        },
        morph_targets={
            "chin-prominent-incr": 0.25,
            "nose-scale-depth-incr": 0.25,
        },
        skin_keyword="Middleage caucasian male",
        hair_keyword="short01",
        hair_tint_hex="#241912",
        eyebrow_keyword="eyebrow004",
        eyebrow_tint_hex="#221711",
        eye_variant="low-poly",
        skin_grime_hex="#6D472B",
        skin_grime_amount=0.26,  # Sun-tanned warm Fertile Crescent complexion
        skin_roughness_range=(0.50, 0.76),
        # Grounded proud harvest stance: right hand holds curved flint-bladed sickle cleanly forward-out,
        # left arm cradles bound golden emmer wheat sheaf against left chest/forearm!
        pose_world_rotations={
            "spine_01": [("X", 2.0), ("Z", 3.0)],
            "spine_02": [("X", 2.0), ("Z", 3.0)],
            "spine_03": [("X", 1.0), ("Z", 2.0)],
            "neck_01": [("X", 2.0), ("Z", -4.0)],
            "head": [("X", 2.0), ("Z", -5.0)],
            # Sturdy grounded stance
            "thigh_l": [("X", -6.0), ("Y", -3.0), ("Z", 4.0)],
            "calf_l": [("X", 9.0)],
            "foot_l": [("X", -3.0)],
            "thigh_r": [("X", 6.0), ("Y", 3.0), ("Z", -4.0)],
            "calf_r": [("X", 8.0)],
            "foot_r": [("X", -14.0)],
            # Right arm (-X, viewer's left): lowered naturally to waist-chest height displaying curved flint sickle cleanly!
            "clavicle_r": [("Y", -2.0)],
            "upperarm_r": [("Y", -36.0), ("X", -16.0), ("Z", -8.0)],
            "lowerarm_r": [("X", -42.0), ("Z", 12.0)],
            "hand_r": [("Y", -12.0), ("Z", 6.0)],
            # Left arm (+X, viewer's right): bent cradling the bound golden wheat sheaf cleanly against torso!
            "clavicle_l": [("Y", 3.0)],
            "upperarm_l": [("Y", 32.0), ("X", -16.0), ("Z", -4.0)],
            "lowerarm_l": [("X", -64.0), ("Z", 22.0)],
            "hand_l": [("Y", 18.0), ("Z", 10.0)],
        },
        finger_curl_r=0.90,
        finger_curl_l=0.78,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=1024,
        gear_cache_salt="neolithic-farmer-sickle-sheaf-v2-collar",
        custom_gear_builder=_build_neolithic_farmer_gear,
    )

    specimen = build_mpfb_hominin(
        spec=farmer_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-8.0,
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.006, foot_band_height=0.065)

    # 3. Tier 2 + Tier 3 Sub-D Sheep: Emmer wheat patch, wicker grain basket & curly cream sheep
    _build_wheat_field_and_sheep(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 1 CC0: Smithsonian Ur III Cuneiform Tablet preserving 1K clay textures on cedar easel + stylus
    _build_cuneiform_tablet(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 2: Beveled Mesopotamian mudbrick house + roof ladder + terracotta amphorae + awning
    _build_mudbrick_house(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Grounded riverbank cobbles & field grain storage jar
    _build_village_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_09_LIGHTING_THEME,
    }
