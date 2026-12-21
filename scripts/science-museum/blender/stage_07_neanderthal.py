"""Stage 07 (`stage-07-neanderthal`) — Ice Age Glacial Tundra Diorama (Blender 5.3 PBR).

- `habitat_ground`: Rugged glacial tundra with sparkling snowdrifts (`Coat Weight` + crystal
  micro-roughness), cold icy-blue rim edges, and exposed dark Arctic slate outcrops (`1024px`).
- `specimen_main` (*Homo neanderthalensis* — Tier 3 MPFB2):
  * Stocky, barrel-chested, thick-shouldered Ice Age hunter (`1.32m` foreground scale so the
    living Woolly Mammoth looms massively behind/right!), heavy brow ridge, wide cold-adapted nose,
    cold-flushed skin, thick auburn-brown hair & sculpted 3D full beard, stitched thick fur-pelt
    cloak draped across shoulders, gripping a stone-tipped wooden spear, fur-wrapped boots planted
    solidly in the snow (`1024px` body + `1024px` fur cloak/gear).
- `hotspot_glacier`: Faceted crystalline blue-white glacier wall with deep vertical crevasses,
  height-gradient color transition (turquoise base -> crystal cyan -> snow crest), beveled edges &
  glossy `Coat Weight` — permanently ending the legacy beige cardboard pyramids (`1024px`).
- `hotspot_mammoth` (**Living Woolly Mammoth — Tier 3 Sub-D PBR, ZERO legacy Smithsonian skeleton!**):
  * Towering full-flesh megafauna (`1.92m` tall, ~1.46x Neanderthal, total scene ~2.12m < 2.34m cap),
    shaggy reddish-brown wool coat with 3D flank fur mantle & wind-blown snow patches on back/dome,
    impressive sweeping double-curved ivory tusks, lifted curling muscular trunk (`1024px`).
- `hotspot_levallois_spear`: Leaf-shaped grey Levallois flint point with central dorsal ridge
  tightly cross-lashed with sinew onto an ash-wood foreshaft, displayed atop a soft grey wolf-fur
  tanned pelt (`1024px`).
- `hotspot_cave_shelter`: Snow-blanketed limestone cavern arch with 11 crystalline blue-white
  icicles hanging from the vault and glowing incandescent warm hearth embers (`Emission Strength
  = 2.6 > 1.3` for Selective HDR Bloom!) deep inside the sheltered alcove (`1024px` PBR + Emissive).
"""

from __future__ import annotations

import math
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from creature_lib import (
    loft_anatomical_tube,
    make_pbr_fur_material,
    make_pbr_glossy_eye_material,
)
from mpfb_lib import (
    HomininSpec,
    _sample_body_cross_section,
    _select_only,
    build_mpfb_hominin,
)
from pbr_lib import (
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_pbr_ember_charcoal_material,
    make_pbr_ice_glass_material,
    make_pbr_leather_fabric_material,
    make_pbr_rock_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    recalculate_normals_outside,
    set_smooth_by_angle,
)
from wildlife_lib import (
    build_woolly_mammoth_parts,
    make_pbr_glacial_ice_wall_material,
    make_pbr_ivory_material,
    make_pbr_knapped_flint_material,
    make_pbr_mammoth_shaggy_fur_material,
    make_pbr_snow_sparkle_material,
    make_pbr_wolf_pelt_material,
    sample_bezier,
)

STAGE_ID = "stage-07-neanderthal"
EXPECTED_HOTSPOTS = ["glacier", "mammoth", "levallois_spear", "cave_shelter"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
# Dramatic unobstructed 4-point glacial composition:
# Glacier far-left | Cave Shelter + glowing embers open back-left-center | Neanderthal front-center | Towering Mammoth right!
SPECIMEN_XY = (-0.08, -0.54)
GLACIER_XY = (-1.04, -0.02)
MAMMOTH_XY = (0.76, 0.30)
LEVALLOIS_XY = (-0.68, -0.78)
CAVE_XY = (-0.48, 0.74)

# Glacial aurora cold moonlight + warm cave-shelter hearth contrast matching `stages.ts`
STAGE_07_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#07111F",
    "skyHorizon": "#1F3E58",
    "skyNadir": "#0C1924",
    "keyLightColor": "#C4E6FF",
    "keyLightEnergy": 420.0,
    "keyLightPos": (4.2, -3.4, 6.0),
    "rimLightColor": "#68F0D0",
    "rimLightEnergy": 280.0,
    "rimLightPos": (-4.8, 4.2, 4.6),
    "fillLightColor": "#8BC6E8",
    "fillLightEnergy": 120.0,
    "fillLightPos": (-3.0, -3.6, 2.4),
    "firePointColor": "#FF7830",
    "firePointEnergy": 125.0,
    "firePointPos": (CAVE_XY[0] + 0.04, CAVE_XY[1] - 0.16, 0.44),
    "worldStrength": 0.88,
    "cameraPos": (0.20, -4.65, 1.72),
    "cameraTarget": (0.04, 0.02, 0.98),
    "cameraLensMm": 38.0,
    "addPosterFlame": False,
}


def _sculpt_tundra_ground(mat: bpy.types.Material) -> bpy.types.Object:
    """Sculpt rugged wind-swept glacial tundra island with undulating snowdrifts & slate rim."""
    rings = 28
    segs = 76
    radius = 1.48
    bm = bmesh.new()

    def tundra_z(x: float, y: float, rn: float) -> float:
        edge_fade = max(0.0, 1.0 - (rn ** 3.5))
        # Wind-sculpted snowdrifts & slight elevation rising toward cave & glacier in back
        drift = (
            0.036 * math.sin(x * 2.4 + 0.9) * math.cos(y * 2.2 - 0.5)
            + 0.022 * math.sin((x + y * 1.3) * 4.5 + 1.2)
            + 0.012 * math.cos((x - y) * 7.4)
        )
        back_rise = 0.065 * math.exp(-((x + 0.25) ** 2 + (y - 0.72) ** 2) / 0.52)
        glacier_mound = 0.055 * math.exp(-((x + 0.88) ** 2 + (y - 0.26) ** 2) / 0.34)
        rim_drop = -0.048 * (max(0.0, rn - 0.80) / 0.20) ** 1.6
        return 0.18 + edge_fade * (drift + back_rise + glacier_mound) + rim_drop

    center_top = bm.verts.new(Vector((0.0, 0.0, tundra_z(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            rim_mod = 1.0 + 0.052 * math.sin(ang * 3.0 + 2.2) + 0.030 * math.cos(ang * 5.0 - 0.9)
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, tundra_z(x, y, rn)))))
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
        jit = 0.018 * math.sin(ang * 11.0 + 7.0)
        ledge_u.append(bm.verts.new(Vector((v.co.x * (1.022 + jit * 0.4), v.co.y * (1.022 + jit * 0.4), max(0.05, v.co.z * 0.72)))))
        ledge_m.append(bm.verts.new(Vector((v.co.x * (0.992 - jit * 0.3), v.co.y * (0.992 - jit * 0.3), max(0.02, v.co.z * 0.34)))))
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


def _sculpt_levallois_flint_point(
    name: str,
    base_pos: Vector,
    axis_dir: Vector,
    length: float,
    max_half_w: float,
    max_half_t: float,
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Sculpt a sharp leaf-shaped Levallois stone spear point with pronounced central dorsal ridge."""
    d = axis_dir.normalized()
    ref = Vector((0.0, 1.0, 0.0)) if abs(d.y) < 0.85 else Vector((1.0, 0.0, 0.0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()

    bm = bmesh.new()
    stations = [
        (0.00, 0.44, 0.65),
        (0.18, 0.88, 0.95),
        (0.36, 1.00, 1.00),
        (0.60, 0.78, 0.74),
        (0.82, 0.42, 0.40),
        (0.95, 0.14, 0.15),
    ]
    rings: list[list[bmesh.types.BMVert]] = []
    for t, wf, tf in stations:
        c = base_pos + d * (t * length)
        hw = max_half_w * wf
        ht = max_half_t * tf
        # Diamond cross-section with crisp central Levallois dorsal ridge + beveled cutting edges!
        rings.append(
            [
                bm.verts.new(c - u * hw),
                bm.verts.new(c - u * (hw * 0.45) + v * (ht * 0.68)),
                bm.verts.new(c + v * ht),
                bm.verts.new(c + u * (hw * 0.45) + v * (ht * 0.68)),
                bm.verts.new(c + u * hw),
                bm.verts.new(c + u * (hw * 0.45) - v * (ht * 0.55)),
                bm.verts.new(c - v * (ht * 0.75)),
                bm.verts.new(c - u * (hw * 0.45) - v * (ht * 0.55)),
            ]
        )

    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for s in range(8):
            sn = (s + 1) % 8
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    # Sharp piercing spear tip & flat hafted base
    tip_v = bm.verts.new(base_pos + d * length)
    for s in range(8):
        sn = (s + 1) % 8
        bm.faces.new((rings[-1][s], rings[-1][sn], tip_v))
    bm.faces.new(list(reversed(rings[0])))

    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=30.0)
    add_bevel_and_weighted_normals(obj, width=0.0018, segments=2, angle_deg=32.0)
    return obj


def _build_neanderthal_ice_age_gear(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Author Neanderthal's full 3D beard, stitched fur-pelt cloak, fur-wrapped boots & Levallois spear."""
    body = ctx["body_obj"]
    lm = ctx["landmarks"]
    stature = float(ctx["stature"])

    mat_beard = make_pbr_fur_material(
        "Nean_AuburnBeard",
        base_hex="#5E2D17",
        tip_hex="#8E4D2C",
        dark_hex="#261108",
        belly_hex="#733B1F",
        scale=40.0,
        roughness_range=(0.70, 0.92),
        bump_strength=0.48,
    )
    mat_tunic = make_pbr_leather_fabric_material(
        "Nean_StitchedHideTunic",
        base_hex="#5C3D28",
        worn_hex="#865E40",
        crevice_hex="#25160D",
        scale=18.0,
    )
    mat_fur_cloak = make_pbr_wolf_pelt_material(
        "Nean_ShaggyFurCloak",
        base_hex="#5A4D43",
        tip_hex="#9A8C7E",
        dark_hex="#231D19",
        belly_hex="#B5A89A",
        scale=26.0,
    )
    mat_cord = make_pbr_leather_fabric_material(
        "Nean_SinewLashing",
        base_hex="#3E2819",
        worn_hex="#68462E",
        crevice_hex="#1B1008",
        scale=28.0,
    )
    mat_shaft = make_pbr_wood_material(
        "Nean_AshSpearShaft",
        bark_hex="#4F3722",
        core_hex="#856343",
        charred_ratio=0.05,
        scale=14.0,
    )
    mat_flint = make_pbr_knapped_flint_material(
        "Nean_SpearFlintPoint",
        base_hex="#55606A",
        dark_hex="#21272D",
        edge_hex="#A4B0BA",
    )

    parts: list[bpy.types.Object] = []

    # 1. Rugged sculpted 3D auburn beard positioned STRICTLY along lower jawline & chin (nose & mouth 100% uncovered!)
    head_base = lm["head"]
    neck_base = lm["neck"]
    chin_z = neck_base.z * 0.56 + head_base.z * 0.44
    ok_c, chin_hit, _cn, _cf = body.ray_cast(
        Vector((head_base.x, head_base.y - 0.45, chin_z)),
        Vector((0.0, 1.0, 0.0)),
    )
    chin_pt = chin_hit if ok_c else Vector((head_base.x, head_base.y - 0.095, chin_z))

    # Full rugged jawline & chin beard curving downward below the mouth (leaving eyes, heavy brow & wide nose 100% open!)
    beard_arc = sample_bezier(
        [
            Vector((head_base.x - 0.068, chin_pt.y + 0.062, chin_pt.z + 0.026)),
            Vector((head_base.x - 0.044, chin_pt.y + 0.010, chin_pt.z - 0.018)),
            Vector((head_base.x, chin_pt.y - 0.014, chin_pt.z - 0.048)),
            Vector((head_base.x + 0.044, chin_pt.y + 0.010, chin_pt.z - 0.018)),
            Vector((head_base.x + 0.068, chin_pt.y + 0.062, chin_pt.z + 0.026)),
        ],
        steps=14,
    )
    beard_r = [0.012 + 0.019 * math.sin((k / 13.0) * math.pi) ** 0.78 for k in range(14)]
    parts.append(
        loft_anatomical_tube(
            "nean_full_beard",
            points=beard_arc,
            radii_x=beard_r,
            radii_z_top=[r * 1.25 for r in beard_r],
            segs=12,
            profile_fn=lambda t, th: (1.0 + 0.12 * math.sin(th * 6.0 + t * 10.0), 1.0),
            subsurf_levels=1,
            mat=mat_beard,
        )
    )
    # Tapered lower chin beard descending naturally toward collarbone
    parts.append(
        loft_anatomical_tube(
            "nean_chin_beard_tuft",
            points=[
                Vector((head_base.x, chin_pt.y - 0.002, chin_pt.z - 0.016)),
                Vector((head_base.x, chin_pt.y - 0.014, chin_pt.z - 0.054)),
                Vector((head_base.x, chin_pt.y - 0.006, chin_pt.z - 0.092)),
            ],
            radii_x=[0.032, 0.028, 0.012],
            radii_z_top=[0.018, 0.020, 0.010],
            segs=12,
            subsurf_levels=1,
            mat=mat_beard,
        )
    )
    # Trim mustache tucked cleanly right over upper lip (strictly BELOW broad Neanderthal nostrils!)
    stache_z = chin_pt.z + 0.010
    stache_arc = sample_bezier(
        [
            Vector((head_base.x - 0.034, chin_pt.y + 0.016, stache_z - 0.008)),
            Vector((head_base.x, chin_pt.y - 0.010, stache_z + 0.001)),
            Vector((head_base.x + 0.034, chin_pt.y + 0.016, stache_z - 0.008)),
        ],
        steps=9,
    )
    parts.append(
        loft_anatomical_tube(
            "nean_mustache",
            points=stache_arc,
            radii_x=[0.007 * (0.55 + 0.45 * math.sin((k / 8.0) * math.pi)) for k in range(9)],
            radii_z_top=[0.0075 * (0.55 + 0.45 * math.sin((k / 8.0) * math.pi)) for k in range(9)],
            segs=10,
            mat=mat_beard,
        )
    )

    # 2. Clean stitched Ice Age hide tunic wrapping smoothly from chest down over hips
    #    (cap radial sample against torso max so bent forearms NEVER pull a shelf out of the tunic!)
    pelvis = lm["pelvis"]
    spine3 = lm["spine_03"]
    cx, cy = pelvis.x, pelvis.y
    segs = 44
    z_top_tunic = spine3.z + 0.10
    z_bot_tunic = pelvis.z - 0.34
    rows = 16

    grid: list[list[bmesh.types.BMVert]] = []
    bm_tunic = bmesh.new()
    for ri in range(rows + 1):
        t = ri / float(rows)
        z_lvl = z_top_tunic * (1.0 - t) + z_bot_tunic * t
        r_ring: list[float] = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            # Elliptical max torso bound prevents forearm ray hits from distorting the chest!
            ca, sa = math.cos(ang), math.sin(ang)
            max_torso_r = math.hypot(0.215 * ca, 0.165 * sa) + 0.025 * (1.0 - t)
            r_s = _sample_body_cross_section(body, (cx, cy), z_lvl, ang, fallback_r=max_torso_r * 0.92)
            r_ring.append(min(r_s, max_torso_r))
        for _ in range(4):
            r_ring = [0.25 * r_ring[(i - 1) % segs] + 0.50 * r_ring[i] + 0.25 * r_ring[(i + 1) % segs] for i in range(segs)]

        row_v: list[bmesh.types.BMVert] = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            # Clean diagonal Ice Age hide neckline (high on right shoulder, cleanly clear of chest center)
            neck_slope = 0.068 * (-math.cos(ang)) * ((1.0 - t) ** 1.8)
            hem_flare = 0.044 * (t ** 1.65)
            jagged = (0.020 * math.sin(ang * 7.0 + 0.5) + 0.012 * math.cos(ang * 11.0)) * (t ** 1.4)
            fold = 0.008 * math.sin(ang * 8.0 + t * 2.5) * (0.25 + 0.75 * t)
            r = r_ring[si] + 0.018 + hem_flare + fold
            row_v.append(bm_tunic.verts.new(Vector((cx + math.cos(ang) * r, cy + math.sin(ang) * r, z_lvl + neck_slope - jagged))))
        grid.append(row_v)

    for ri in range(rows):
        for si in range(segs):
            sn = (si + 1) % segs
            bm_tunic.faces.new((grid[ri][si], grid[ri + 1][si], grid[ri + 1][sn], grid[ri][sn]))

    tunic = make_bmesh_obj("nean_hide_tunic", bm_tunic, mat=mat_tunic, smooth_angle_deg=48.0)
    _select_only(tunic)
    sol = tunic.modifiers.new(name="TunicThick", type="SOLIDIFY")
    sol.thickness = 0.014
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    recalculate_normals_outside(tunic)
    set_smooth_by_angle(tunic, 46.0)
    parts.append(tunic)

    # 3. Thick shaggy fur-pelt shoulder cloak draped cleanly OVER both shoulders & back + lush fur collar!
    neck = lm["neck"]
    sh_l = lm["upperarm_l"]
    sh_r = lm["upperarm_r"]
    # Plush 3D shaggy fur collar ruff resting warmly across shoulders & upper chest!
    collar_pts = sample_bezier(
        [
            Vector((cx - 0.24, cy - 0.04, sh_r.z + 0.02)),
            Vector((cx - 0.16, cy + 0.14, neck.z + 0.02)),
            Vector((cx, cy + 0.19, neck.z + 0.03)),
            Vector((cx + 0.16, cy + 0.14, neck.z + 0.02)),
            Vector((cx + 0.24, cy - 0.04, sh_l.z + 0.02)),
        ],
        steps=16,
    )
    parts.append(
        loft_anatomical_tube(
            "nean_fur_collar_ruff",
            points=collar_pts,
            radii_x=[0.056 + 0.022 * math.sin((k / 15.0) * math.pi) for k in range(16)],
            radii_z_top=[0.068 + 0.024 * math.sin((k / 15.0) * math.pi) for k in range(16)],
            segs=14,
            profile_fn=lambda t, th: (1.0 + 0.10 * math.sin(th * 6.0 + t * 14.0), 1.0),
            subsurf_levels=1,
            mat=mat_fur_cloak,
        )
    )
    # Flowing heavy fur cape descending smoothly down his back from the fur collar (0 chest intersection!)
    cloak_rows = 12
    cloak_cols = 24
    bm_clk = bmesh.new()
    c_grid: list[list[bmesh.types.BMVert]] = []
    for ri in range(cloak_rows + 1):
        v = ri / float(cloak_rows)
        z_lvl = (neck.z - 0.01) * (1.0 - v) + (pelvis.z - 0.24) * v
        row_v = []
        for ci in range(cloak_cols + 1):
            u = ci / float(cloak_cols)
            ang = math.radians(10.0 + u * 160.0)  # +10 deg (+X left shoulder) around +Y (back) to +170 deg (-X right shoulder)
            r_body = _sample_body_cross_section(body, (cx, cy), max(pelvis.z - 0.12, z_lvl), ang, fallback_r=0.22)
            shag_wave = 0.014 * math.sin(u * 22.0 + v * 3.5)
            r = r_body + 0.052 + 0.075 * (v ** 1.35) + shag_wave
            hem_drop = 0.10 * math.sin(u * math.pi) * v
            px = cx + math.cos(ang) * r
            py = cy + math.sin(ang) * r
            pz = z_lvl - hem_drop - 0.016 * abs(math.sin(u * 16.0)) * (v ** 1.4)
            row_v.append(bm_clk.verts.new(Vector((px, py, pz))))
        c_grid.append(row_v)

    for ri in range(cloak_rows):
        for ci in range(cloak_cols):
            bm_clk.faces.new((c_grid[ri][ci], c_grid[ri + 1][ci], c_grid[ri + 1][ci + 1], c_grid[ri][ci + 1]))

    cloak = make_bmesh_obj("nean_fur_cloak", bm_clk, mat=mat_fur_cloak, smooth_angle_deg=52.0)
    _select_only(cloak)
    sol_c = cloak.modifiers.new(name="CloakThick", type="SOLIDIFY")
    sol_c.thickness = 0.024
    sol_c.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol_c.name)
    recalculate_normals_outside(cloak)
    set_smooth_by_angle(cloak, 48.0)
    parts.append(cloak)

    # Thick shaggy fur shoulder-sash crossing visibly OVER right shoulder & broad chest!
    # Raycast each sash station against the body surface so it sits cleanly OUTSIDE the chest with 0 clipping!
    raw_sash_ctrl = [
        Vector((cx - 0.22, cy + 0.16, sh_r.z + 0.08)),
        Vector((cx - 0.20, cy - 0.16, sh_r.z + 0.07)),
        Vector((cx - 0.06, cy - 0.23, spine3.z + 0.04)),
        Vector((cx + 0.10, cy - 0.22, pelvis.z + 0.14)),
        Vector((cx + 0.22, cy - 0.08, pelvis.z + 0.06)),
    ]
    sash_pts = sample_bezier(raw_sash_ctrl, steps=14)
    fitted_sash: list[Vector] = []
    for sp in sash_pts:
        out_v = Vector((sp.x - cx, sp.y - cy, 0.0))
        out_v = out_v.normalized() if out_v.length > 1e-4 else Vector((0.0, -1.0, 0.0))
        ok_s, s_hit, _sn, _sf = body.ray_cast(sp + out_v * 0.40, -out_v)
        if ok_s:
            fitted_sash.append(s_hit + out_v * 0.034)
        else:
            fitted_sash.append(sp)
    parts.append(
        loft_anatomical_tube(
            "nean_fur_shoulder_sash",
            points=fitted_sash,
            radii_x=[0.078, 0.086, 0.088, 0.084, 0.078, 0.074, 0.072, 0.070, 0.068, 0.064, 0.062, 0.058, 0.054, 0.048],
            radii_z_top=[0.040] * 14,
            segs=12,
            subsurf_levels=1,
            mat=mat_fur_cloak,
        )
    )

    # Thick stitched rawhide waist belt cinching the hide tunic!
    belt_z = pelvis.z + 0.05
    belt_pts = []
    for si in range(36):
        ang = (2.0 * math.pi * si) / 36.0
        rb = _sample_body_cross_section(body, (cx, cy), belt_z, ang, fallback_r=0.20) + 0.044
        belt_pts.append(Vector((cx + math.cos(ang) * rb, cy + math.sin(ang) * rb, belt_z)))
    belt_pts.append(belt_pts[0])
    parts.append(
        loft_anatomical_tube(
            "nean_waist_belt",
            points=belt_pts,
            radii_x=[0.017] * len(belt_pts),
            radii_z_top=[0.025] * len(belt_pts),
            segs=10,
            cap_start=False,
            cap_end=False,
            mat=mat_cord,
        )
    )

    # 4. Warm Ice Age fur-wrapped winter boots fully enclosing BOTH feet & toes (0 bare toes sticking out!)
    for side_tag in ("l", "r"):
        foot_h = lm[f"foot_{side_tag}"]
        foot_t = lm[f"foot_{side_tag}_t"]
        calf_h = lm[f"calf_{side_tag}"]
        shin_mid = foot_h.lerp(calf_h, 0.50)
        fwd = Vector((foot_t.x - foot_h.x, foot_t.y - foot_h.y, 0.0))
        fwd = fwd.normalized() if fwd.length > 1e-4 else Vector((0.0, -1.0, 0.0))
        heel_pt = foot_h - fwd * 0.065 + Vector((0.0, 0.0, -0.042))
        toe_tip = foot_h + fwd * 0.215 + Vector((0.0, 0.0, -0.042))

        parts.append(
            loft_anatomical_tube(
                f"nean_boot_shin_{side_tag}",
                points=[shin_mid, shin_mid.lerp(foot_h, 0.55), foot_h + Vector((0.0, 0.0, -0.036))],
                radii_x=[0.078, 0.070, 0.074],
                radii_z_top=[0.080, 0.072, 0.078],
                segs=14,
                subsurf_levels=1,
                mat=mat_fur_cloak,
            )
        )
        parts.append(
            loft_anatomical_tube(
                f"nean_boot_foot_{side_tag}",
                points=[
                    heel_pt,
                    heel_pt.lerp(toe_tip, 0.45) + Vector((0.0, 0.0, 0.008)),
                    toe_tip,
                ],
                radii_x=[0.068, 0.074, 0.056],
                radii_z_top=[0.062, 0.060, 0.044],
                segs=14,
                subsurf_levels=1,
                mat=mat_tunic,
            )
        )
        lashing_z = foot_h.lerp(shin_mid, 0.45)
        parts.append(
            loft_anatomical_tube(
                f"nean_boot_lash_{side_tag}",
                points=[lashing_z + Vector((0.0, 0.0, -0.018)), lashing_z + Vector((0.0, 0.0, 0.018))],
                radii_x=[0.078, 0.080],
                radii_z_top=[0.080, 0.082],
                segs=12,
                mat=mat_cord,
            )
        )

    # 5. Neanderthal's heavy ash-wood hunting spear lashed with a sharp grey Levallois flint point!
    hand_l = lm["hand_l"]
    mid_l = lm["middle_02_l"]
    grip = hand_l.lerp(mid_l, 0.55)
    spear_dir = Vector((0.06, -0.06, 0.996)).normalized()
    spear_len = stature * 1.12
    butt_dist = max(0.62, grip.z + 0.04)
    butt_pos = grip - spear_dir * butt_dist
    shaft_top = butt_pos + spear_dir * (spear_len * 0.87)

    parts.append(
        loft_anatomical_tube(
            "nean_spear_shaft",
            points=[butt_pos, butt_pos.lerp(shaft_top, 0.5), shaft_top],
            radii_x=[0.017, 0.020, 0.018],
            radii_z_top=[0.017, 0.020, 0.018],
            segs=14,
            mat=mat_shaft,
        )
    )
    # Sinew hafting binding collar
    parts.append(
        loft_anatomical_tube(
            "nean_spear_lashing",
            points=[shaft_top - spear_dir * 0.06, shaft_top + spear_dir * 0.04],
            radii_x=[0.024, 0.023],
            radii_z_top=[0.024, 0.023],
            segs=14,
            profile_fn=lambda t, _th: (1.0 + 0.08 * math.sin(t * 22.0), 1.0 + 0.08 * math.sin(t * 22.0)),
            mat=mat_cord,
        )
    )
    # Sharp Levallois flint point lashed cleanly onto the top of the spear!
    parts.append(
        _sculpt_levallois_flint_point(
            "nean_spear_flint_head",
            base_pos=shaft_top + spear_dir * 0.01,
            axis_dir=spear_dir,
            length=0.22,
            max_half_w=0.044,
            max_half_t=0.015,
            mat=mat_flint,
        )
    )

    return parts


def _build_glacier_wall(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build faceted crystalline blue-white glacial cliff wall with deep crevasses & beveled facets."""
    mat_ice = make_pbr_glacial_ice_wall_material(
        "Glacier_CrystalBlueWhite",
        deep_ice_hex="#18688E",
        mid_ice_hex="#56C0E4",
        crest_snow_hex="#EDF8FF",
    )
    mat_snow_cap = make_pbr_snow_sparkle_material(
        "Glacier_SnowCornice",
        snow_hex="#EFF7FD",
        shadow_hex="#9CC0DC",
        slate_hex="#4387AC",
        ice_edge_hex="#8CCCE8",
        radius_ice_start=2.0,
    )

    parts: list[bpy.types.Object] = []

    # 6 broad stepped crystalline glacier cliff walls with chiseled crevasse canyons (ZERO pencil spikes!)
    ice_slabs = [
        # (name, r_base, r_top, height, segs, center, rot_deg, seed)
        ("glac_main_wall", 0.34, 0.20, 1.16, 7, (-0.10, 0.08, 0.0), (3.0, -5.0, 14.0), 701.0),
        ("glac_left_cliff", 0.28, 0.17, 0.90, 6, (-0.32, -0.04, 0.0), (-4.0, -8.0, -18.0), 702.0),
        ("glac_front_ledge", 0.24, 0.16, 0.56, 6, (0.14, -0.16, 0.0), (6.0, 5.0, 32.0), 703.0),
        ("glac_right_serac", 0.26, 0.15, 0.86, 6, (0.22, 0.10, 0.0), (-3.0, 7.0, 48.0), 704.0),
        ("glac_crevasse_shelf", 0.20, 0.13, 0.42, 6, (-0.18, -0.22, 0.0), (7.0, -5.0, -34.0), 705.0),
        ("glac_rear_massif", 0.32, 0.21, 1.02, 7, (0.04, 0.24, 0.0), (-4.0, 3.0, 12.0), 706.0),
    ]
    for gname, rb, rt, gh, gsegs, pos, rot, sd in ice_slabs:
        bm = bmesh.new()
        rings_g = 6
        rows_g: list[list[bmesh.types.BMVert]] = []
        for ri in range(rings_g + 1):
            t = ri / float(rings_g)
            # Broad terraced cliff tapering gently then breaking across a sheared angular crest
            rad = rb * (1.0 - t ** 1.35) + rt * (t ** 1.35)
            z = t * gh
            row = []
            for s in range(gsegs):
                ang = (2.0 * math.pi * s) / gsegs + 0.14 * math.sin(sd + s * 1.9)
                facet = 1.0 + 0.22 * math.sin(s * 2.5 + sd) + 0.10 * math.cos(t * 4.5 + s)
                z_slant = (0.12 * math.cos(ang + sd) * t) if ri >= rings_g - 1 else 0.0
                row.append(bm.verts.new(Vector((math.cos(ang) * rad * facet, math.sin(ang) * rad * facet * 0.78, z + z_slant))))
            rows_g.append(row)
        for ri in range(rings_g):
            r0, r1 = rows_g[ri], rows_g[ri + 1]
            for s in range(gsegs):
                sn = (s + 1) % gsegs
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
        bm.faces.new(list(reversed(rows_g[0])))
        bm.faces.new(rows_g[-1])
        rot_m = Euler(tuple(math.radians(a) for a in rot), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(pos)) @ rot_m, verts=bm.verts)
        blk = make_bmesh_obj(gname, bm, mat=mat_ice, smooth_angle_deg=26.0)
        add_bevel_and_weighted_normals(blk, width=0.010, segments=2, angle_deg=28.0)
        parts.append(blk)

    glacier = join_mesh_objects(parts, name="hotspot_glacier", mat=None)
    place_object_xy(
        glacier,
        target_height=1.28,
        max_width=0.78,
        position=(GLACIER_XY[0], GLACIER_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 24.0),
    )
    raycast_ground_object(glacier, ground_obj, sink=0.026)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=glacier,
            asset_key="hotspot_glacier",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.05,
            cache_salt="neanderthal-glacier-crystal-v2-warped",
        )
    return glacier


def _build_living_mammoth(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build towering living shaggy Woolly Mammoth (*Mammuthus primigenius*, 1.92m tall, 0% skeleton!)."""
    mat_fur = make_pbr_mammoth_shaggy_fur_material(
        "Mammoth_RedBrownCoat",
        base_hex="#5A2B18",
        tip_hex="#8E4D2D",
        dark_hex="#261109",
        snow_hex="#E2EFFA",
        snow_amount=0.76,
        scale=18.0,
    )
    mat_fur_dark = make_pbr_mammoth_shaggy_fur_material(
        "Mammoth_DarkUndercoat",
        base_hex="#3E1D10",
        tip_hex="#68351E",
        dark_hex="#1B0B06",
        snow_hex="#D8E8F5",
        snow_amount=0.18,
        scale=20.0,
    )
    mat_ivory = make_pbr_ivory_material(
        "Mammoth_CurvedTusks",
        tip_hex="#EFE6D0",
        mid_hex="#D2BE94",
        root_hex="#7A613F",
    )
    mat_eye = make_pbr_glossy_eye_material("Mammoth_AlertEye", iris_hex="#140E0A", rim_hex="#47301E", roughness=0.05)

    m_parts = build_woolly_mammoth_parts(
        mat_fur=mat_fur,
        mat_fur_dark=mat_fur_dark,
        mat_ivory=mat_ivory,
        mat_eye=mat_eye,
    )
    mammoth = join_mesh_objects(m_parts, name="hotspot_mammoth", mat=None)
    place_object_xy(
        mammoth,
        target_height=1.92,
        max_width=2.35,  # Do NOT clamp megafauna stature down because of sweeping ivory tusks!
        position=(MAMMOTH_XY[0], MAMMOTH_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -40.0),  # Majestic 3/4 FRONT-LEFT view toward viewer & Neanderthal!
    )
    raycast_ground_object(mammoth, ground_obj, sink=0.018, foot_band_height=0.08)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=mammoth,
            asset_key="hotspot_mammoth",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.05,
            cache_salt="woolly-mammoth-living-v1",
        )
    return mammoth


def _build_levallois_spear_hotspot(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build knapped Levallois flint point sinew-lashed to ash-wood shaft resting on tanned wolf pelt."""
    mat_pelt = make_pbr_wolf_pelt_material(
        "Levallois_WolfPeltHide",
        base_hex="#76716B",
        tip_hex="#B8B2A8",
        dark_hex="#2F2C2A",
        belly_hex="#D6D0C6",
        scale=34.0,
    )
    mat_flint = make_pbr_knapped_flint_material(
        "Levallois_GreyFlintBlade",
        base_hex="#56606A",
        dark_hex="#20252B",
        edge_hex="#ACB8C2",
        roughness_range=(0.20, 0.44),
    )
    mat_wood = make_pbr_wood_material(
        "Levallois_AshWoodShaft",
        bark_hex="#543B24",
        core_hex="#8B6845",
        charred_ratio=0.04,
        scale=14.0,
    )
    mat_sinew = make_pbr_leather_fabric_material(
        "Levallois_SinewBinding",
        base_hex="#4A321F",
        worn_hex="#7A5638",
        crevice_hex="#1E130B",
        scale=30.0,
    )

    parts: list[bpy.types.Object] = []

    # 1. Soft draped tanned wolf-fur hide pelt with organic scalloped edge
    bm = bmesh.new()
    rings_p, segs_p = 10, 44
    c_top = bm.verts.new(Vector((0.0, 0.0, 0.042)))
    p_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings_p + 1):
        rn = ri / float(rings_p)
        row = []
        for s in range(segs_p):
            ang = (2.0 * math.pi * s) / segs_p
            # Classic stretched animal pelt silhouette (wider shoulders & hindquarters + neck/tail lobes)
            lobe = 1.0 + 0.16 * math.cos(ang * 2.0) + 0.12 * math.cos(ang * 4.0) + 0.05 * math.sin(ang * 7.0)
            rx = 0.25 * rn * lobe
            ry = 0.18 * rn * lobe
            z = 0.042 * (1.0 - 0.72 * (rn ** 1.8)) + 0.006 * math.sin(ang * 6.0) * rn
            row.append(bm.verts.new(Vector((math.cos(ang) * rx, math.sin(ang) * ry, z))))
        p_rings.append(row)
    for s in range(segs_p):
        sn = (s + 1) % segs_p
        bm.faces.new((c_top, p_rings[0][s], p_rings[0][sn]))
    for ri in range(len(p_rings) - 1):
        r0, r1 = p_rings[ri], p_rings[ri + 1]
        for s in range(segs_p):
            sn = (s + 1) % segs_p
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))
    pelt = make_bmesh_obj("levallois_wolf_pelt", bm, mat=mat_pelt, smooth_angle_deg=55.0)
    _select_only(pelt)
    sol = pelt.modifiers.new(name="PeltThick", type="SOLIDIFY")
    sol.thickness = 0.016
    sol.offset = -1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    recalculate_normals_outside(pelt)
    parts.append(pelt)

    # 2. Ash-wood spear foreshaft resting diagonally across the soft fur pelt
    axis = Vector((0.88, -0.44, 0.14)).normalized()
    haft_start = Vector((-0.24, 0.11, 0.036))
    haft_end = haft_start + axis * 0.26
    parts.append(
        loft_anatomical_tube(
            "levallois_ash_shaft",
            points=[haft_start, haft_start.lerp(haft_end, 0.5), haft_end],
            radii_x=[0.019, 0.021, 0.020],
            radii_z_top=[0.019, 0.021, 0.020],
            segs=14,
            mat=mat_wood,
        )
    )

    # 3. Coiled sinew criss-cross lashing binding the Levallois stone blade to the notched shaft!
    parts.append(
        loft_anatomical_tube(
            "levallois_sinew_wrap",
            points=[haft_end - axis * 0.055, haft_end + axis * 0.040],
            radii_x=[0.027, 0.025],
            radii_z_top=[0.026, 0.024],
            segs=14,
            profile_fn=lambda t, _th: (1.0 + 0.10 * math.sin(t * 28.0), 1.0 + 0.10 * math.sin(t * 28.0)),
            mat=mat_sinew,
        )
    )

    # 4. Crisp leaf-shaped Levallois knapped grey flint spearhead!
    parts.append(
        _sculpt_levallois_flint_point(
            "levallois_flint_point",
            base_pos=haft_end + axis * 0.012,
            axis_dir=axis,
            length=0.22,
            max_half_w=0.052,
            max_half_t=0.017,
            mat=mat_flint,
        )
    )

    # 5. Spare prepared Levallois tortoise-shell flint core resting beside the spear on the pelt
    core = make_faceted_rock(
        "levallois_flint_core",
        radii=(0.058, 0.044, 0.026),
        center=(-0.09, -0.08, 0.056),
        rot_deg=(6.0, -8.0, 32.0),
        seed=742.0,
        cragginess=0.26,
        subdiv=2,
        flatten_bottom=True,
        mat=mat_flint,
    )
    add_bevel_and_weighted_normals(core, width=0.002, segments=2, angle_deg=32.0)
    parts.append(core)

    hotspot = join_mesh_objects(parts, name="hotspot_levallois_spear", mat=None)
    place_object_xy(
        hotspot,
        target_height=0.25,
        max_width=0.66,
        position=(LEVALLOIS_XY[0], LEVALLOIS_XY[1], 0.17),
        rot_deg=(0.0, 0.0, -16.0),
    )
    raycast_ground_object(hotspot, ground_obj, sink=0.012)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=hotspot,
            asset_key="hotspot_levallois_spear",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.05,
            cache_salt="levallois-spear-pelt-v1",
        )
    return hotspot


def _build_cave_shelter(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build snow-topped limestone cave shelter arch with hanging crystal icicles & HDR warm embers."""
    mat_limestone = make_pbr_rock_material(
        "Cave_FrostedLimestone",
        base_hex="#545B63",
        dark_hex="#1C2026",
        highlight_hex="#8C96A0",
        scale=6.4,
        roughness_range=(0.68, 0.94),
        bump_strength=0.56,
        stratified=True,
    )
    mat_snow = make_pbr_snow_sparkle_material(
        "Cave_RoofSnowdrift",
        snow_hex="#ECF6FD",
        shadow_hex="#92B8D6",
        slate_hex="#46505A",
        ice_edge_hex="#96CCE8",
        radius_ice_start=2.0,
    )
    mat_icicle = make_pbr_ice_glass_material(
        "Cave_HangingIcicles",
        base_hex="#DAF5FF",
        deep_hex="#489EC4",
        roughness_range=(0.06, 0.18),
        coat_weight=0.95,
        bump_strength=0.14,
    )
    mat_embers = make_pbr_ember_charcoal_material(
        "Cave_WarmHearthEmbers",
        char_hex="#0C0908",
        ash_hex="#26201E",
        ember_mid_hex="#FF440A",
        ember_hot_hex="#FFBA34",
        emission_strength=2.6,
        scale=18.0,
    )

    parts: list[bpy.types.Object] = []

    # 1. Multi-block sculpted cavernous limestone arch enclosing a real deep dark sheltered alcove!
    arch_blocks = [
        # Left cave pillar wall
        ("cave_wall_l1", (0.20, 0.34, 0.34), (-0.42, 0.04, 0.26), (4, -6, 8), 761.0),
        ("cave_wall_l2", (0.18, 0.30, 0.32), (-0.36, 0.02, 0.62), (-4, 8, -10), 762.0),
        # Right cave pillar wall
        ("cave_wall_r1", (0.20, 0.34, 0.34), (0.42, 0.04, 0.26), (-3, 7, -12), 763.0),
        ("cave_wall_r2", (0.18, 0.30, 0.32), (0.36, 0.02, 0.62), (5, -8, 12), 764.0),
        # Deep darkened rear cave wall
        ("cave_rear_wall", (0.46, 0.16, 0.44), (0.00, 0.32, 0.38), (6, 2, 0), 765.0),
        # Cantilevered vault keystone lintel crowning the cave mouth
        ("cave_vault_l", (0.30, 0.32, 0.18), (-0.18, 0.04, 0.86), (6, -12, 8), 766.0),
        ("cave_vault_r", (0.30, 0.32, 0.18), (0.18, 0.04, 0.86), (6, 12, -8), 767.0),
        ("cave_vault_cap", (0.36, 0.28, 0.16), (0.00, 0.08, 0.96), (8, 0, 4), 768.0),
    ]
    for bname, rads, pos, rot, sd in arch_blocks:
        blk = make_faceted_rock(
            bname,
            radii=rads,
            center=pos,
            rot_deg=rot,
            seed=sd,
            cragginess=0.22,
            subdiv=3,
            flatten_bottom=False,
            stratify_z=0.32,
            mat=mat_limestone,
        )
        add_bevel_and_weighted_normals(blk, width=0.008, segments=2, angle_deg=36.0)
        parts.append(blk)

    # 2. Thick wind-swept snow blanket crowning the limestone cave arch roof
    for si, (pos, rads) in enumerate(
        [
            ((0.00, 0.04, 1.07), (0.38, 0.28, 0.10)),
            ((-0.26, 0.00, 0.96), (0.24, 0.22, 0.09)),
            ((0.26, 0.00, 0.96), (0.24, 0.22, 0.09)),
        ]
    ):
        parts.append(
            make_faceted_rock(
                f"cave_roof_snow_{si}",
                radii=rads,
                center=pos,
                seed=772.0 + si * 2.4,
                cragginess=0.16,
                subdiv=2,
                flatten_bottom=True,
                mat=mat_snow,
            )
        )

    # 3. 11 crystalline tapered icicles hanging along the cave mouth eyebrow arch!
    icicle_specs = [
        (-0.32, -0.22, 0.78, 0.14),
        (-0.25, -0.24, 0.82, 0.19),
        (-0.18, -0.25, 0.84, 0.15),
        (-0.11, -0.26, 0.86, 0.22),
        (-0.04, -0.26, 0.87, 0.16),
        (0.03, -0.26, 0.87, 0.21),
        (0.10, -0.25, 0.85, 0.14),
        (0.17, -0.24, 0.83, 0.19),
        (0.24, -0.22, 0.80, 0.16),
        (0.31, -0.20, 0.76, 0.13),
        (-0.37, -0.18, 0.72, 0.12),
    ]
    for ii, (ix, iy, iz, ilen) in enumerate(icicle_specs):
        parts.append(
            loft_anatomical_tube(
                f"cave_icicle_{ii}",
                points=[(ix, iy, iz), (ix, iy, iz - ilen * 0.48), (ix, iy, iz - ilen)],
                radii_x=[0.018, 0.011, 0.0022],
                radii_z_top=[0.018, 0.011, 0.0022],
                segs=8,
                mat=mat_icicle,
            )
        )

    # 4. Warm incandescent hearth embers tucked inside the sheltered cave floor (HDR > 1.3 -> Bloom!)
    ember_bed = make_faceted_rock(
        "cave_ember_mound",
        radii=(0.17, 0.15, 0.055),
        center=(0.0, 0.02, 0.042),
        seed=780.0,
        cragginess=0.28,
        subdiv=3,
        flatten_bottom=True,
        mat=mat_embers,
    )
    parts.append(ember_bed)
    for ci in range(7):
        ang = (2.0 * math.pi * ci) / 7.0
        parts.append(
            make_faceted_rock(
                f"cave_hearth_stone_{ci}",
                radii=(0.056, 0.048, 0.042),
                center=(math.cos(ang) * 0.19, 0.02 + math.sin(ang) * 0.17, 0.038),
                rot_deg=(4.0, -4.0, math.degrees(ang)),
                seed=785.0 + ci * 1.9,
                cragginess=0.24,
                subdiv=2,
                flatten_bottom=True,
                mat=mat_limestone,
            )
        )

    cave = join_mesh_objects(parts, name="hotspot_cave_shelter", mat=None)
    place_object_xy(
        cave,
        target_height=1.18,
        max_width=1.04,
        position=(CAVE_XY[0], CAVE_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 22.0),  # Angled clearly toward camera in open gap between glacier & Neanderthal!
    )
    raycast_ground_object(cave, ground_obj, sink=0.026)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=cave,
            asset_key="hotspot_cave_shelter",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.6,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="neanderthal-cave-embers-v1",
        )
    return cave


def _build_tundra_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build dark Arctic slate boulders & frost-crusted ice shards peeking through snow (`habitat_props`)."""
    mat_slate = make_pbr_rock_material(
        "Tundra_DarkSlate",
        base_hex="#39434E",
        dark_hex="#151A20",
        highlight_hex="#7A8A9A",
        scale=10.5,
        roughness_range=(0.56, 0.84),
        bump_strength=0.50,
        stratified=True,
    )
    mat_ice_shard = make_pbr_ice_glass_material(
        "Tundra_IceBlocks",
        base_hex="#CBEFFF",
        deep_hex="#3683AA",
        roughness_range=(0.08, 0.22),
        coat_weight=0.90,
    )

    parts: list[bpy.types.Object] = []
    boulders = [
        ((0.46, -0.74), (0.14, 0.11, 0.072), 26.0, 791.0, mat_slate),
        ((0.28, -0.86), (0.09, 0.07, 0.048), -40.0, 792.0, mat_slate),
        ((-0.08, -0.88), (0.11, 0.08, 0.052), 18.0, 793.0, mat_slate),
        ((-0.96, -0.24), (0.12, 0.09, 0.075), 54.0, 794.0, mat_ice_shard),
        ((0.92, -0.22), (0.11, 0.09, 0.064), -22.0, 795.0, mat_slate),
    ]
    for idx, (xy, rads, rz, sd, rmat) in enumerate(boulders):
        rk = make_faceted_rock(
            f"tundra_prop_{idx}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(4.0, -4.0, rz),
            seed=sd,
            cragginess=0.24,
            subdiv=2,
            flatten_bottom=True,
            stratify_z=0.25 if rmat == mat_slate else 0.0,
            mat=rmat,
        )
        add_bevel_and_weighted_normals(rk, width=0.004, segments=2, angle_deg=36.0)
        raycast_ground_object(rk, ground_obj, sink=0.014)
        parts.append(rk)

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
            cache_salt="neanderthal-props-v1",
        )
    return props


def build_stage_07_neanderthal(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-07-neanderthal` Ice Age Glacial Tundra diorama."""
    # 1. Sculpted glacial tundra snow island with crystal sparkle & icy-blue edge
    ground_mat = make_pbr_snow_sparkle_material("Tundra_GlacialGround")
    ground = _sculpt_tundra_ground(ground_mat)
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
            cache_salt="neanderthal-tundra-ground-v1",
        )

    # 2. Tier 3 Hero: MPFB2 *Homo neanderthalensis* — stocky barrel-chested Ice Age hunter (`1.32m`)
    nean_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="homo_neanderthalensis",
        target_height_m=1.32,
        macro_details={
            "gender": 0.98,
            "age": 0.56,
            "muscle": 0.94,
            "weight": 0.66,
            "proportions": 0.42,
            "height": 0.36,
            "race": {"caucasian": 0.90, "asian": 0.06, "african": 0.04},
        },
        morph_targets={
            # Unmistakable stocky barrel-chested, broad-shouldered, thick-necked cold-adapted build
            "torso-scale-horiz-incr": 0.85,
            "torso-scale-depth-incr": 0.88,
            "measure-bust-circ-incr": 0.85,
            "measure-shoulder-dist-incr": 0.78,
            "torso-muscle-pectoral-incr": 0.80,
            "torso-muscle-dorsi-incr": 0.75,
            "measure-neck-circ-incr": 0.85,
            "measure-neck-height-decr": 0.55,
            "l-upperarm-shoulder-muscle-incr": 0.85,
            "r-upperarm-shoulder-muscle-incr": 0.85,
            "l-lowerarm-muscle-incr": 0.75,
            "r-lowerarm-muscle-incr": 0.75,
            # Heavy brow ridge, wide cold-warming nose, occipital bun, strong jaw
            "eyebrows-trans-forward": 1.00,
            "eyebrows-angle-down": 0.60,
            "forehead-trans-backward": 0.78,
            "head-back-scale-depth-incr": 0.80,
            "nose-width1-incr": 0.78,
            "nose-width2-incr": 0.80,
            "nose-width3-incr": 0.75,
            "nose-flaring-incr": 0.85,
            "nose-scale-depth-incr": 0.55,
            "chin-prominent-decr": 0.65,
            "chin-bones-incr": 0.65,
        },
        skin_keyword="Middleage caucasian male",
        hair_keyword="short01",  # Thick rugged Ice Age hair with open forehead revealing heavy brow ridge & eyes!
        hair_tint_hex="#68331B",
        hair_scale_xyz=(1.06, 1.06, 1.05),
        eyebrow_keyword="eyebrow007",
        eyebrow_tint_hex="#5A2B16",
        eye_variant="low-poly",
        skin_grime_hex="#4A352A",
        skin_grime_amount=0.14,
        skin_cold_flush=0.45,
        skin_roughness_range=(0.48, 0.74),
        # Braced resolute hunter stance against glacial blizzard, gripping stone-tipped spear in left hand!
        pose_world_rotations={
            "spine_01": [("X", 4.0), ("Z", -4.0)],
            "spine_02": [("X", 4.0), ("Z", -4.0)],
            "spine_03": [("X", 3.0), ("Z", -3.0)],
            "neck_01": [("X", 2.0), ("Z", 6.0)],
            "head": [("X", 3.0), ("Z", 10.0)],
            # Wide grounded cold-tundra stance
            "thigh_l": [("X", -10.0), ("Y", -5.0), ("Z", 6.0)],
            "calf_l": [("X", 14.0)],
            "foot_l": [("X", -4.0)],
            "thigh_r": [("X", 9.0), ("Y", 5.0), ("Z", -6.0)],
            "calf_r": [("X", 12.0)],
            "foot_r": [("X", -18.0)],
            # Left arm (+X): firmly gripping upright Levallois hunting spear clear of face
            "clavicle_l": [("Y", 4.0)],
            "upperarm_l": [("Y", 16.0), ("X", -18.0), ("Z", -10.0)],
            "lowerarm_l": [("X", -58.0), ("Z", 16.0)],
            "hand_l": [("Y", 22.0), ("Z", 10.0)],
            # Right arm (-X): braced muscular stance pulling fur cloak shoulder steady
            "clavicle_r": [("Y", -4.0)],
            "upperarm_r": [("Y", -36.0), ("X", -16.0), ("Z", -10.0)],
            "lowerarm_r": [("X", -32.0), ("Z", 10.0)],
            "hand_r": [("X", -8.0)],
        },
        finger_curl_l=0.92,
        finger_curl_r=0.52,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=1024,
        spear_hand="l",
        gear_cache_salt="neanderthal-fur-cloak-beard-v6-sash",
        custom_gear_builder=_build_neanderthal_ice_age_gear,
    )

    specimen = build_mpfb_hominin(
        spec=nean_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-10.0,
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.008, foot_band_height=0.070)

    # 3. Tier 2: Crystalline fractured blue-white glacier wall
    _build_glacier_wall(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 3: Towering LIVING furry Woolly Mammoth (`1.92m` — ZERO Smithsonian skeleton!)
    _build_living_mammoth(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 2: Levallois flint spear point lashed to ash shaft on soft wolf fur hide
    _build_levallois_spear_hotspot(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Tier 2: Snow-capped limestone cave arch + icicles + HDR warm glowing embers
    _build_cave_shelter(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 7. Grounded dark slate boulders & ice blocks
    _build_tundra_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_07_LIGHTING_THEME,
    }
