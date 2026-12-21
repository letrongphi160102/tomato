"""Stage 01 (`stage-01-pikaia`) — Cambrian Abyssal Shallows Diorama (Blender 5.3 PBR).

Refined after Pass 1 Clay QA:
- `habitat_ground`: Multi-tiered stepped dark blue-slate seabed with crisp sedimentary current
  sand ripples (`0.022m`) and layered back rock benches (`1024x1024` PBR).
- `specimen_main` (*Pikaia gracilens* — Tier 3): Free-swimming at `z ~ 0.46m` (ZERO pedestal
  stick!), high-density 72-station ribbon body with sharp sculpted V-shaped myomere chevron
  grooves, dorsal notochord ridge, twin anterior tentacles, wet iridescent teal-silver skin
  (`1024x1024` PBR), and dedicated core glTF 2.0 `alphaMode=BLEND` translucent dorsal/tail fin.
- `hotspot_anomalocaris` (Tier 3): Free-swimming on left cleanly separated from Pikaia (ZERO
  stick!), wide undulating overlapping paddle-like swimming flaps, broad segmented amber-brown
  chitin carapace, stalked compound eyes, and curved spiny grasping appendages (`1024x1024` PBR).
- `hotspot_microbial_mat`: Coalesced laminated stromatolite domes with concentric mineral ridges
  and wet emerald-teal biofilm (`512x512` PBR).
- `hotspot_burgess_shale`: Naturally cleaved polygonal dark charcoal-grey shale outcrop at
  back-right (0 overlap with Pikaia!) with beveled fracture steps and sculpted silvery-carbon
  soft-body trilobite + Pikaia + Marrella fossil reliefs (`1024x1024` PBR).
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
    make_eyeball,
    make_gltf_translucent_fin_material,
    make_pbr_burgess_fossil_material,
    make_pbr_chitin_material,
    make_pbr_glossy_eye_material,
    make_pbr_stromatolite_material,
    make_pbr_wet_marine_material,
    make_sculpted_fin_blade,
    voxel_fuse_and_sculpt,
)
from pbr_lib import (
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_pbr_rock_material,
    place_object_xy,
    raycast_ground_object,
)

STAGE_ID = "stage-01-pikaia"
EXPECTED_HOTSPOTS = ["anomalocaris", "microbial_mat", "burgess_shale"]

# Cleanly separated spatial layout (Blender: +X right, -Y front toward viewer, +Z up)
PIKAIA_POS = (0.04, -0.14, 0.47)
ANOMALOCARIS_POS = (-0.86, -0.16, 0.48)
MICROBIAL_XY = (0.76, -0.44)
BURGESS_XY = (0.76, 0.62)

STAGE_01_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#041624",
    "skyHorizon": "#0D3B4C",
    "skyNadir": "#04131C",
    "keyLightColor": "#94E8F0",
    "keyLightEnergy": 430.0,
    "keyLightPos": (2.2, -2.6, 6.2),
    "rimLightColor": "#3CEFD0",
    "rimLightEnergy": 290.0,
    "rimLightPos": (-4.0, 3.8, 4.0),
    "fillLightColor": "#4BB4C8",
    "fillLightEnergy": 120.0,
    "fillLightPos": (3.2, -3.5, 2.0),
    "worldStrength": 0.84,
    "cameraPos": (0.20, -3.98, 1.54),
    "cameraTarget": (0.02, -0.02, 0.44),
    "cameraLensMm": 40.0,
    "addPosterFlame": False,
}


def _sculpt_cambrian_seabed(mat: bpy.types.Material) -> bpy.types.Object:
    """Sculpt terraced dark blue-slate seabed with pronounced current sand ripples & rock benches."""
    rings = 30
    segs = 80
    radius = 1.42
    base_height = 0.165
    bm = bmesh.new()

    def relief(x: float, y: float, rn: float) -> float:
        fade = max(0.0, 1.0 - (rn ** 3.6))
        # Pronounced rhythmic oceanic sand ripples running diagonally across seafloor
        ripple_phase = (x * 10.5 + y * 6.2) + 0.85 * math.sin(y * 3.0 - x * 1.8)
        ripple = 0.020 * math.sin(ripple_phase) + 0.005 * math.cos(ripple_phase * 2.0)
        # Multi-tiered shale rock benches in back-right (Burgess Shale) & back-left
        bench_br = 0.095 * math.exp(-((x - 0.72) ** 2 + (y - 0.58) ** 2) / 0.36)
        bench_bl = 0.072 * math.exp(-((x + 0.66) ** 2 + (y - 0.56) ** 2) / 0.32)
        bench_front_r = 0.035 * math.exp(-((x - 0.72) ** 2 + (y + 0.42) ** 2) / 0.24)
        trough = -0.032 * math.exp(-((x * 0.75) ** 2 + (y + 0.10) ** 2) / 0.40)
        # Stepped geological rock strata quantization on high benches
        macro = bench_br + bench_bl + bench_front_r + trough
        strata_step = 0.012 * math.sin(macro * 72.0)
        rim_drop = -0.052 * (max(0.0, rn - 0.78) / 0.22) ** 1.6
        return fade * (ripple + macro + strata_step) + rim_drop

    center_top = bm.verts.new(Vector((0.0, 0.0, base_height + relief(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            rim_mod = (
                1.0
                + 0.056 * math.sin(ang * 3.0 + 1.2)
                + 0.036 * math.cos(ang * 5.0 - 0.8)
                + 0.020 * math.sin(ang * 8.0 + 2.1)
            )
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, base_height + relief(x, y, rn)))))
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
    ledge_a, ledge_b, bottom_ring = [], [], []
    for idx, v in enumerate(outer_top):
        ang = (2.0 * math.pi * idx) / segs
        jit = 0.020 * math.sin(ang * 10.0 + 0.5) + 0.012 * math.cos(ang * 15.0)
        ledge_a.append(bm.verts.new(Vector((v.co.x * (1.02 + jit * 0.35), v.co.y * (1.02 + jit * 0.35), max(0.045, v.co.z * 0.72)))))
        ledge_b.append(bm.verts.new(Vector((v.co.x * (0.99 - jit * 0.35), v.co.y * (0.99 - jit * 0.35), max(0.02, v.co.z * 0.35)))))
        bottom_ring.append(bm.verts.new(Vector((v.co.x * 0.94, v.co.y * 0.94, 0.0))))

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((outer_top[s], ledge_a[s], ledge_a[sn], outer_top[sn]))
        bm.faces.new((ledge_a[s], ledge_b[s], ledge_b[sn], ledge_a[sn]))
        bm.faces.new((ledge_b[s], bottom_ring[s], bottom_ring[sn], ledge_b[sn]))

    center_bot = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_bot, bottom_ring[sn], bottom_ring[s]))

    obj = make_bmesh_obj("habitat_ground", bm, mat=mat, smooth_angle_deg=42.0)
    apply_all_transforms(obj)
    return obj


def _build_pikaia(bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build free-swimming *Pikaia gracilens* (`specimen_main`) with crisp V-myomeres & BLEND fin."""
    mat_skin = make_pbr_wet_marine_material(
        "Pikaia_WetSkin",
        dorsal_hex="#22798C",
        flank_hex="#7DE0E2",
        belly_hex="#D4F4F4",
        groove_hex="#103642",
        scale=16.0,
        roughness_range=(0.14, 0.32),
        metallic=0.18,
        coat_weight=0.92,
        bump_strength=0.40,
    )
    mat_tentacle = make_pbr_wet_marine_material(
        "Pikaia_Tentacles",
        dorsal_hex="#60D0D8",
        flank_hex="#A6EEF2",
        belly_hex="#DCF8F8",
        groove_hex="#236674",
        scale=22.0,
        roughness_range=(0.18, 0.34),
        metallic=0.10,
        coat_weight=0.85,
        bump_strength=0.20,
    )
    mat_dorsal_fin = make_gltf_translucent_fin_material(
        "PBR_pikaia_dorsal_fin",
        color_hex="#84EFEF",
        alpha=0.46,
        roughness=0.14,
        metallic=0.08,
    )

    # 1. High-resolution 76-station graceful S-curve ribbon body (tail t=0 -> head t=1)
    # No subsurf wash-out -> every single V-shaped myomere chevron ridge stays razor-readable in Clay & AgX!
    n_pts = 76
    spine_pts: list[tuple[float, float, float]] = []
    rx_list: list[float] = []
    rz_top_list: list[float] = []
    rz_bot_list: list[float] = []

    for i in range(n_pts):
        t = i / float(n_pts - 1)
        x = (t - 0.5) * 0.94
        y = 0.125 * math.sin(t * math.pi * 2.0 - 0.45)
        z = 0.052 * math.sin(t * math.pi * 1.4 + 0.3)
        spine_pts.append((x, y, z))

        if t < 0.84:
            env = math.sin(max(0.03, t / 0.89) * math.pi) ** 0.55
        else:
            head_t = (t - 0.84) / 0.16
            env = 0.58 * math.cos(head_t * math.pi * 0.46) ** 0.72 + 0.09

        rx_list.append(max(0.008, 0.036 * env + 0.004))
        rz_top_list.append(max(0.012, 0.082 * env + 0.006))
        rz_bot_list.append(max(0.010, 0.068 * env + 0.005))

    def pikaia_myomere_profile(t: float, theta: float) -> tuple[float, float]:
        # Sculpt 19 unmistakable V-shaped myomere muscle blocks along both flanks!
        flank_w = abs(math.cos(theta)) ** 1.15
        body_mask = max(0.0, min(1.0, (t - 0.06) * 14.0)) * max(0.0, min(1.0, (0.84 - t) * 12.0))
        # V-apex points forward (+t) at lateral midline (sin(theta) = 0)
        v_coord = t * 19.0 - abs(math.sin(theta)) * 0.78
        frac = v_coord - math.floor(v_coord)
        # Sharper sculpted muscle block with recessed inter-myomere septum furrow
        myo_bulge = math.sin(frac * math.pi) ** 0.48
        myo_disp = (-0.22 + 0.40 * myo_bulge) * flank_w * body_mask

        # Distinct flexible notochord dorsal rod running along upper spine!
        dorsal_rod = 0.0
        if math.sin(theta) > 0.56:
            dorsal_rod = 0.18 * ((math.sin(theta) - 0.56) / 0.44) ** 1.25 * body_mask

        # Lateral midline groove accentuating the V-apex
        mid_groove = -0.06 * math.exp(-((math.sin(theta) * 5.0) ** 2)) * flank_w * body_mask

        return (1.0 + myo_disp + mid_groove, 1.0 + dorsal_rod)

    body_obj = loft_anatomical_tube(
        "pikaia_body_core",
        points=spine_pts,
        radii_x=rx_list,
        radii_z_top=rz_top_list,
        radii_z_bot=rz_bot_list,
        segs=28,
        profile_fn=pikaia_myomere_profile,
        subsurf_levels=0,
        mat=mat_skin,
    )

    # 2. Twin delicate curved anterior tentacles on the cephalic lobe (+X end)
    head_p = Vector(spine_pts[-1])
    head_dir = (Vector(spine_pts[-1]) - Vector(spine_pts[-4])).normalized()
    head_right = head_dir.cross(Vector((0.0, 0.0, 1.0))).normalized()
    tentacles: list[bpy.types.Object] = []
    for side in (-1.0, 1.0):
        t_pts, t_r = [], []
        for k in range(10):
            u = k / 9.0
            p = (
                head_p
                + head_dir * (0.010 + u * 0.125)
                + head_right * (side * (0.012 + u * 0.056 + 0.014 * math.sin(u * math.pi)))
                + Vector((0.0, 0.0, 0.010 + u * 0.044 - 0.014 * u * u))
            )
            t_pts.append(p)
            t_r.append(0.0075 * (1.0 - 0.74 * u))
        tentacles.append(
            loft_anatomical_tube(
                f"pikaia_tentacle_{'r' if side > 0 else 'l'}",
                points=t_pts,
                radii_x=t_r,
                radii_z_top=t_r,
                segs=10,
                mat=mat_tentacle,
            )
        )

    # Small anterior pharyngeal gill-bar appendages
    gills: list[bpy.types.Object] = []
    for gi in range(5):
        idx = n_pts - 11 - gi * 2
        base = Vector(spine_pts[idx])
        for side in (-1.0, 1.0):
            g_pts = [
                base + Vector((0.0, side * 0.014, -0.025)),
                base + Vector((-0.010, side * 0.024, -0.042)),
                base + Vector((-0.020, side * 0.028, -0.054)),
            ]
            gills.append(
                loft_anatomical_tube(
                    f"pikaia_gill_{gi}_{'r' if side > 0 else 'l'}",
                    points=g_pts,
                    radii_x=[0.004, 0.003, 0.0016],
                    radii_z_top=[0.004, 0.003, 0.0016],
                    segs=8,
                    mat=mat_tentacle,
                )
            )

    opaque_body = join_mesh_objects([body_obj] + tentacles + gills, name="pikaia_opaque_body", mat=None)

    # 3. Core glTF 2.0 `alphaMode=BLEND` translucent dorsal + caudal fin membrane
    fin_root, fin_tip = [], []
    for i in range(0, n_pts - 7, 2):
        t = i / float(n_pts - 1)
        p = Vector(spine_pts[i])
        rzt = rz_top_list[i]
        # Smooth continuous silk dorsal-to-caudal fin contour (zero notch near tail!)
        caudal_swell = 0.026 * math.exp(-(((t - 0.08) / 0.09) ** 2))
        fin_h = 0.056 * math.sin(min(1.0, t / 0.89) * math.pi) ** 0.62 + caudal_swell
        sway_y = 0.012 * math.sin(t * math.pi * 4.5)
        fin_root.append(p + Vector((0.0, 0.0, rzt * 0.88)))
        fin_tip.append(p + Vector((-0.024 * (1.0 - t), sway_y, rzt * 0.88 + fin_h)))

    dorsal_fin = make_sculpted_fin_blade(
        "pikaia_dorsal_fin",
        root_pts=fin_root,
        tip_pts=fin_tip,
        span_steps=5,
        ray_ridges=24,
        ray_amp=0.0035,
        mat=mat_dorsal_fin,
        double_sided_sheet=True,
    )

    vfin_root, vfin_tip = [], []
    for i in range(0, 22, 2):
        t = i / 20.0
        p = Vector(spine_pts[i])
        rzb = rz_bot_list[i]
        v_h = 0.042 * math.sin(t * math.pi) ** 0.70 + (0.016 if i < 4 else 0.0)
        vfin_root.append(p + Vector((0.0, 0.0, -rzb * 0.84)))
        vfin_tip.append(p + Vector((-0.020, 0.006 * math.sin(t * math.pi * 2.0), -rzb * 0.84 - v_h)))

    ventral_tail_fin = make_sculpted_fin_blade(
        "pikaia_ventral_fin",
        root_pts=vfin_root,
        tip_pts=vfin_tip,
        span_steps=4,
        ray_ridges=10,
        ray_amp=0.002,
        mat=mat_dorsal_fin,
        double_sided_sheet=True,
    )
    fins_combined = join_mesh_objects([dorsal_fin, ventral_tail_fin], name="pikaia_fins", mat=mat_dorsal_fin)

    # Free-swimming in midwater at z ~ 0.47m (ZERO pedestal stick!)
    rot_m = Euler((math.radians(8.0), math.radians(-3.0), math.radians(-10.0)), "XYZ").to_matrix().to_4x4()
    trans_m = Matrix.Translation(Vector(PIKAIA_POS)) @ rot_m
    for part in (opaque_body, fins_combined):
        part.matrix_world = trans_m @ part.matrix_world
        apply_all_transforms(part)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=opaque_body,
            asset_key="specimen_main_pikaia",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="pikaia-v4-crisp-chevrons",
        )

    return join_mesh_objects([opaque_body, fins_combined], name="specimen_main", mat=None)


def _build_anomalocaris(bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build free-swimming *Anomalocaris* (`hotspot_anomalocaris`, wide overlapping flaps, 0 stick!)."""
    mat_carapace = make_pbr_chitin_material(
        "Anom_Carapace",
        base_hex="#7D3E1E",
        amber_hex="#C87C3C",
        dark_hex="#261008",
        scale=16.0,
        roughness_range=(0.15, 0.34),
        metallic=0.14,
        coat_weight=0.88,
        bump_strength=0.34,
    )
    mat_flaps = make_pbr_chitin_material(
        "Anom_SwimFlaps",
        base_hex="#9E582C",
        amber_hex="#DF9E5E",
        dark_hex="#3E1D0E",
        scale=20.0,
        roughness_range=(0.17, 0.36),
        metallic=0.10,
        coat_weight=0.82,
        bump_strength=0.22,
    )
    mat_claws = make_pbr_chitin_material(
        "Anom_Claws",
        base_hex="#683217",
        amber_hex="#B56B32",
        dark_hex="#1E0D06",
        scale=24.0,
        roughness_range=(0.14, 0.32),
        metallic=0.16,
        coat_weight=0.90,
        bump_strength=0.35,
    )
    mat_eye = make_pbr_glossy_eye_material(
        "Anom_CompoundEye",
        iris_hex="#141114",
        rim_hex="#473226",
        roughness=0.08,
    )

    parts: list[bpy.types.Object] = []

    # 1. Broad dorsoventrally flattened segmented torso + eyestalk bases organically fused via Voxel Remesh!
    anom_fuse_parts: list[bpy.types.Object] = []
    n_pts = 32
    spine: list[tuple[float, float, float]] = []
    rx_l, rzt_l, rzb_l = [], [], []
    for i in range(n_pts):
        t = i / float(n_pts - 1)
        y = 0.28 - t * 0.56
        z = 0.022 * math.sin(t * math.pi * 1.4)
        x = 0.018 * math.sin(t * math.pi * 1.6)
        spine.append((x, y, z))
        env = math.sin(max(0.08, min(0.95, t)) * math.pi) ** 0.52
        if t > 0.76:
            env = max(env, 0.78 * math.cos((t - 0.76) / 0.24 * math.pi * 0.44))
        rx_l.append(max(0.020, 0.104 * env))
        rzt_l.append(max(0.014, 0.048 * env))
        rzb_l.append(max(0.011, 0.028 * env))

    def anom_segment_profile(t: float, theta: float) -> tuple[float, float]:
        dorsal = max(0.0, math.sin(theta))
        seg_bump = 0.20 * (0.5 + 0.5 * math.cos(t * 11.0 * 2.0 * math.pi)) * dorsal
        flat_bot = 0.84 if math.sin(theta) < -0.2 else 1.0
        return (1.0 + 0.06 * seg_bump, (1.0 + seg_bump) * flat_bot)

    anom_fuse_parts.append(
        loft_anatomical_tube(
            "anom_torso",
            points=spine,
            radii_x=rx_l,
            radii_z_top=rzt_l,
            radii_z_bot=rzb_l,
            segs=24,
            profile_fn=anom_segment_profile,
            subsurf_levels=1,
            mat=mat_carapace,
        )
    )
    # Sculpted dorsal cephalic carapace shield & muscular eyestalk sockets fused seamlessly into head!
    head_c = Vector(spine[-3])
    anom_fuse_parts.append(
        loft_anatomical_tube(
            "anom_head_shield",
            points=[
                head_c + Vector((0.0, 0.065, 0.016)),
                head_c + Vector((0.0, 0.00, 0.022)),
                head_c + Vector((0.0, -0.068, 0.012)),
            ],
            radii_x=[0.088, 0.094, 0.062],
            radii_z_top=[0.030, 0.032, 0.018],
            radii_z_bot=[0.016, 0.016, 0.012],
            segs=16,
            mat=mat_carapace,
        )
    )
    stalk_tips: list[tuple[float, Vector]] = []
    for side in (-1.0, 1.0):
        stalk_pts = [
            head_c + Vector((side * 0.048, -0.008, 0.014)),
            head_c + Vector((side * 0.096, -0.032, 0.038)),
            head_c + Vector((side * 0.126, -0.048, 0.056)),
        ]
        stalk_tips.append((side, stalk_pts[-1]))
        anom_fuse_parts.append(
            loft_anatomical_tube(
                f"anom_eyestalk_{'r' if side > 0 else 'l'}",
                points=stalk_pts,
                radii_x=[0.018, 0.013, 0.014],
                radii_z_top=[0.016, 0.012, 0.014],
                segs=10,
                mat=mat_carapace,
            )
        )

    parts.append(
        voxel_fuse_and_sculpt(
            anom_fuse_parts,
            name="anom_fused_carapace",
            voxel_size=0.0042,
            smooth_iters=2,
            smooth_factor=0.42,
            displace_strength=0.0012,
            displace_scale=0.035,
            target_tris=9000,
            mat=mat_carapace,
        )
    )

    # 2. Eleven pairs of BROAD overlapping undulating paddle-like lateral swimming flaps!
    for fi in range(11):
        tf = 0.14 + (fi / 10.0) * 0.64
        idx = int(tf * (n_pts - 1))
        c = Vector(spine[idx])
        body_w = rx_l[idx]
        # Generous overlapping chord so flaps read as graceful layered manta-like swimming lobes!
        flap_span = 0.165 * (0.48 + 0.52 * math.sin((fi + 1) / 12.0 * math.pi))
        flap_chord = 0.094 * (0.76 + 0.24 * math.sin((fi + 1) / 12.0 * math.pi))
        undulate_z = 0.022 * math.sin(fi * 0.68)

        for side in (-1.0, 1.0):
            r_pts = [
                c + Vector((side * body_w * 0.72, -flap_chord * 0.50, -0.004)),
                c + Vector((side * body_w * 0.84, -flap_chord * 0.15, 0.002)),
                c + Vector((side * body_w * 0.84, flap_chord * 0.20, 0.001)),
                c + Vector((side * body_w * 0.70, flap_chord * 0.55, -0.005)),
            ]
            t_pts = [
                c + Vector((side * (body_w + flap_span * 0.76), -flap_chord * 0.24, undulate_z + 0.007)),
                c + Vector((side * (body_w + flap_span * 1.02), 0.0, undulate_z + 0.002)),
                c + Vector((side * (body_w + flap_span * 0.96), flap_chord * 0.36, undulate_z - 0.003)),
                c + Vector((side * (body_w + flap_span * 0.66), flap_chord * 0.64, undulate_z - 0.008)),
            ]
            parts.append(
                make_sculpted_fin_blade(
                    f"anom_flap_{fi}_{'r' if side > 0 else 'l'}",
                    root_pts=r_pts,
                    tip_pts=t_pts,
                    thickness_root=0.012,
                    thickness_tip=0.0035,
                    span_steps=4,
                    ray_ridges=4,
                    mat=mat_flaps,
                )
            )

    # 3. Broad upturned tripartite tail fan
    tail_base = Vector(spine[0])
    for side_idx, (sx, sz_tilt) in enumerate(((-1.0, 0.050), (0.0, 0.064), (1.0, 0.050))):
        r_pts = [
            tail_base + Vector((sx * 0.015 - 0.016, -0.025, 0.0)),
            tail_base + Vector((sx * 0.020, 0.0, 0.005)),
            tail_base + Vector((sx * 0.015 + 0.016, -0.025, 0.0)),
        ]
        t_pts = [
            tail_base + Vector((sx * 0.115 - 0.032, 0.125, sz_tilt)),
            tail_base + Vector((sx * 0.138, 0.165, sz_tilt + 0.015)),
            tail_base + Vector((sx * 0.115 + 0.032, 0.125, sz_tilt)),
        ]
        parts.append(
            make_sculpted_fin_blade(
                f"anom_tail_{side_idx}",
                root_pts=r_pts,
                tip_pts=t_pts,
                thickness_root=0.012,
                thickness_tip=0.0035,
                span_steps=4,
                mat=mat_flaps,
            )
        )

    # 4. Prominent stalked compound eyes (attached cleanly to fused eyestalk tips!)
    for side, stalk_tip in stalk_tips:
        parts.append(
            make_eyeball(
                f"anom_eye_{'r' if side > 0 else 'l'}",
                center=stalk_tip + Vector((side * 0.014, -0.006, 0.008)),
                radius=0.028,
                scale_xyz=(1.25, 1.05, 0.92),
                rot_deg=(0.0, 0.0, side * 22.0),
                mat=mat_eye,
            )
        )

    # 5. Ventral oral cone disc
    bm_mouth = bmesh.new()
    bmesh.ops.create_cone(
        bm_mouth, cap_ends=True, cap_tris=False, segments=16, radius1=0.040, radius2=0.024, depth=0.020
    )
    bmesh.ops.transform(bm_mouth, matrix=Matrix.Translation(head_c + Vector((0.0, -0.02, -0.030))), verts=bm_mouth.verts)
    parts.append(make_bmesh_obj("anom_oral_cone", bm_mouth, mat=mat_claws, smooth_angle_deg=35.0))

    # 6. Twin curved 9-segment spiny frontal grasping appendages
    front_base = Vector(spine[-1])
    for side in (-1.0, 1.0):
        claw_pts, claw_r = [], []
        for k in range(10):
            u = k / 9.0
            ang = u * math.pi * 0.88
            px = side * (0.040 + 0.036 * math.sin(u * math.pi) - 0.020 * u)
            py = -0.01 - 0.148 * math.sin(ang * 0.72) - 0.04 * u
            pz = -0.006 - 0.108 * (1.0 - math.cos(ang))
            claw_pts.append(front_base + Vector((px, py, pz)))
            claw_r.append(0.020 * (1.0 - 0.62 * u))

        parts.append(
            loft_anatomical_tube(
                f"anom_claw_{'r' if side > 0 else 'l'}",
                points=claw_pts,
                radii_x=claw_r,
                radii_z_top=[r * 1.15 for r in claw_r],
                segs=10,
                profile_fn=lambda t, th: (1.0 + 0.12 * math.cos(t * 9.0 * 2.0 * math.pi), 1.0),
                mat=mat_claws,
            )
        )
        for k in range(1, 8):
            p = claw_pts[k]
            sp_len = 0.036 * (1.0 - 0.35 * (k / 8.0))
            for sp_off in (-0.006, 0.006):
                sp_pts = [
                    p + Vector((sp_off, 0.005, -0.006)),
                    p + Vector((sp_off * 1.2 - side * 0.008, 0.022, -sp_len * 0.55)),
                    p + Vector((sp_off * 1.1 - side * 0.016, 0.034, -sp_len)),
                ]
                parts.append(
                    loft_anatomical_tube(
                        f"anom_spine_{'r' if side > 0 else 'l'}_{k}_{int(sp_off * 1000)}",
                        points=sp_pts,
                        radii_x=[0.0045, 0.003, 0.0012],
                        radii_z_top=[0.0045, 0.003, 0.0012],
                        segs=6,
                        mat=mat_claws,
                    )
                )

    anom = join_mesh_objects(parts, name="hotspot_anomalocaris", mat=None)
    # Tilted banking swoop on left cleanly separated from Pikaia's tail, showcasing broad swimming flaps!
    place_object_xy(
        anom,
        max_width=0.66,
        position=(ANOMALOCARIS_POS[0], ANOMALOCARIS_POS[1], ANOMALOCARIS_POS[2] - 0.10),
        rot_deg=(16.0, 22.0, -24.0),
    )

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=anom,
            asset_key="hotspot_anomalocaris",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="anomalocaris-v3-voxel-carapace",
        )
    return anom


def _build_microbial_mat(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build coalesced laminated stromatolite microbial domes (`hotspot_microbial_mat`)."""
    mat_strom = make_pbr_stromatolite_material("Cambrian_Stromatolite")
    parts: list[bpy.types.Object] = []

    dome_cfgs = [
        ((0.0, 0.0, 0.0), 0.15, 0.21, 1.1),
        ((0.17, -0.07, 0.0), 0.12, 0.16, 2.4),
        ((-0.16, 0.08, 0.0), 0.115, 0.145, 3.8),
        ((0.06, 0.15, 0.0), 0.095, 0.12, 5.1),
        ((-0.09, -0.14, 0.0), 0.088, 0.105, 6.7),
    ]
    for di, (pos, rad, h, sd) in enumerate(dome_cfgs):
        rings_n = 16
        pts = [(pos[0], pos[1], pos[2] + (k / float(rings_n - 1)) * h) for k in range(rings_n)]
        rxs, rzs = [], []
        for k in range(rings_n):
            u = k / float(rings_n - 1)
            dome_shape = math.sin(min(1.0, 0.24 + u * 0.76) * math.pi * 0.92) ** 0.55
            ledge = 1.0 + 0.10 * math.sin(u * 20.0 + sd)
            r = max(0.012, rad * dome_shape * ledge)
            rxs.append(r)
            rzs.append(r * (0.88 + 0.12 * math.cos(sd)))

        def strom_profile(t: float, th: float, seed_val: float = sd) -> tuple[float, float]:
            flute = 1.0 + 0.07 * math.sin(th * 5.0 + seed_val) + 0.04 * math.cos(th * 9.0 - t * 6.0)
            return (flute, flute)

        parts.append(
            loft_anatomical_tube(
                f"strom_dome_{di}",
                points=pts,
                radii_x=rxs,
                radii_z_top=rzs,
                segs=22,
                cap_start=True,
                cap_end=True,
                profile_fn=strom_profile,
                mat=mat_strom,
                smooth_angle_deg=44.0,
            )
        )

    mat_obj = join_mesh_objects(parts, name="hotspot_microbial_mat", mat=None)
    place_object_xy(
        mat_obj,
        target_height=0.28,
        max_width=0.58,
        position=(MICROBIAL_XY[0], MICROBIAL_XY[1], 0.16),
        rot_deg=(0.0, 0.0, 22.0),
    )
    raycast_ground_object(mat_obj, ground_obj, sink=0.014)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=mat_obj,
            asset_key="hotspot_microbial_mat",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="microbial-mat-v2",
        )
    return mat_obj


def _make_polygonal_cleaved_shale(
    name: str,
    poly_xz: list[tuple[float, float]],
    thickness_y: float,
    center: tuple[float, float, float],
    rot_deg: tuple[float, float, float],
    mat: bpy.types.Material,
) -> bpy.types.Object:
    """Create an organic broken-edge cleaved shale slab from an explicit irregular rock polygon."""
    bm = bmesh.new()
    half_y = thickness_y * 0.5
    front_v = [bm.verts.new(Vector((x, -half_y, z))) for x, z in poly_xz]
    # Slight geological cleavage step on back vertices
    back_v = [bm.verts.new(Vector((x * 1.04, half_y, z * 1.03))) for x, z in poly_xz]
    bm.faces.new(front_v)
    bm.faces.new(list(reversed(back_v)))
    n = len(poly_xz)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((front_v[i], back_v[i], back_v[ni], front_v[ni]))

    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=32.0)
    add_bevel_and_weighted_normals(obj, width=0.012, segments=2, angle_deg=32.0)
    return obj


def _build_burgess_shale(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build jagged cleaved dark Burgess Shale slabs with crisp silver soft-body fossil reliefs."""
    mat_shale = make_pbr_rock_material(
        "Cambrian_BurgessShale",
        base_hex="#2D333A",
        dark_hex="#121519",
        highlight_hex="#5A6672",
        scale=9.5,
        roughness_range=(0.54, 0.84),
        bump_strength=0.54,
        coat_weight=0.26,
        stratified=True,
    )
    mat_fossil = make_pbr_burgess_fossil_material("Cambrian_BurgessSilverFossil")

    parts: list[bpy.types.Object] = []

    # 1. Irregular fractured polygonal slate slabs (natural quarry cleavage, NOT a square gravestone!)
    main_poly = [
        (-0.26, -0.18),
        (0.24, -0.20),
        (0.30, -0.02),
        (0.22, 0.16),
        (0.04, 0.24),
        (-0.18, 0.19),
        (-0.29, 0.03),
    ]
    parts.append(
        _make_polygonal_cleaved_shale(
            "shale_main_slab",
            poly_xz=main_poly,
            thickness_y=0.09,
            center=(0.0, 0.0, 0.23),
            rot_deg=(-15.0, 0.0, 0.0),
            mat=mat_shale,
        )
    )

    back_poly = [
        (-0.22, -0.16),
        (0.26, -0.17),
        (0.32, 0.05),
        (0.16, 0.22),
        (-0.12, 0.20),
        (-0.26, 0.02),
    ]
    parts.append(
        _make_polygonal_cleaved_shale(
            "shale_back_slab",
            poly_xz=back_poly,
            thickness_y=0.095,
            center=(0.12, 0.088, 0.22),
            rot_deg=(-12.0, 6.0, -9.0),
            mat=mat_shale,
        )
    )

    step_poly = [
        (-0.34, -0.10),
        (0.30, -0.12),
        (0.26, 0.04),
        (-0.28, 0.06),
    ]
    parts.append(
        _make_polygonal_cleaved_shale(
            "shale_base_step",
            poly_xz=step_poly,
            thickness_y=0.22,
            center=(0.02, 0.03, 0.06),
            rot_deg=(-5.0, -3.0, 8.0),
            mat=mat_shale,
        )
    )

    # 2. Crisp raised silvery carbon-film soft-body fossils flush on the tilted front face of `main_slab`
    tilt_m = Matrix.Translation(Vector((0.0, 0.0, 0.23))) @ Euler((math.radians(-15.0), 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    face_y = -0.047

    # 2a. Detailed curved *Pikaia* fossil impression with sharp myomere segments across lower face
    f_pts, f_rx, f_rz = [], [], []
    for i in range(28):
        t = i / 27.0
        lx = -0.17 + t * 0.34
        lz = -0.08 + 0.052 * math.sin(t * math.pi * 1.75)
        f_pts.append(tilt_m @ Vector((lx, face_y, lz)))
        env = math.sin(max(0.05, t) * math.pi) ** 0.62
        f_rx.append(0.0055 + 0.003 * env)
        f_rz.append(0.010 + 0.018 * env)
    parts.append(
        loft_anatomical_tube(
            "fossil_pikaia_relief",
            points=f_pts,
            radii_x=f_rx,
            radii_z_top=f_rz,
            segs=10,
            profile_fn=lambda t, th: (0.48, 1.0 + 0.22 * math.cos(t * 18.0 * 2.0 * math.pi)),
            mat=mat_fossil,
            smooth_angle_deg=45.0,
        )
    )

    # 2b. Detailed ribbed Burgess Trilobite fossil on upper-left face (cephalon + 8 thoracic ribs!)
    tri_c = Vector((-0.095, face_y, 0.075))
    # Central axial lobe
    ax_pts = [tilt_m @ (tri_c + Vector((0.0, -0.002, -0.062 + k * 0.014))) for k in range(10)]
    parts.append(
        loft_anatomical_tube(
            "fossil_tri_axis",
            points=ax_pts,
            radii_x=[0.008, 0.011, 0.013, 0.014, 0.015, 0.016, 0.017, 0.022, 0.026, 0.018],
            radii_z_top=[0.0065] * 10,
            segs=8,
            mat=mat_fossil,
        )
    )
    # 7 distinct curved pleural thoracic ribs fanning symmetrically left/right
    for ri in range(7):
        rz_off = -0.044 + ri * 0.015
        span = 0.048 * math.sin((ri + 1.5) / 9.0 * math.pi)
        for side in (-1.0, 1.0):
            rib_p = [
                tilt_m @ (tri_c + Vector((side * 0.010, -0.001, rz_off))),
                tilt_m @ (tri_c + Vector((side * span * 0.65, -0.002, rz_off - 0.003))),
                tilt_m @ (tri_c + Vector((side * span, -0.001, rz_off - 0.010))),
            ]
            parts.append(
                loft_anatomical_tube(
                    f"fossil_tri_rib_{ri}_{'r' if side > 0 else 'l'}",
                    points=rib_p,
                    radii_x=[0.0045, 0.004, 0.0022],
                    radii_z_top=[0.0045, 0.004, 0.0022],
                    segs=6,
                    mat=mat_fossil,
                )
            )
    # Crescent cephalon head shield with sweeping genal spines
    ceph_pts = [
        tilt_m @ (tri_c + Vector((-0.056, -0.001, 0.024))),
        tilt_m @ (tri_c + Vector((-0.046, -0.002, 0.064))),
        tilt_m @ (tri_c + Vector((0.0, -0.003, 0.084))),
        tilt_m @ (tri_c + Vector((0.046, -0.002, 0.064))),
        tilt_m @ (tri_c + Vector((0.056, -0.001, 0.024))),
    ]
    parts.append(
        loft_anatomical_tube(
            "fossil_tri_cephalon",
            points=ceph_pts,
            radii_x=[0.003, 0.007, 0.011, 0.007, 0.003],
            radii_z_top=[0.003, 0.006, 0.008, 0.006, 0.003],
            segs=8,
            mat=mat_fossil,
        )
    )

    # 2c. Secondary *Marrella* lace-crab silver impression on upper-right face
    mar_c = Vector((0.105, face_y, 0.068))
    for side in (-1.0, 1.0):
        for hi, (hx, hz) in enumerate(((0.042, 0.048), (0.066, 0.020))):
            horn_pts = [
                tilt_m @ (mar_c + Vector((0.0, -0.001, 0.022))),
                tilt_m @ (mar_c + Vector((side * hx * 0.65, -0.002, hz * 0.85))),
                tilt_m @ (mar_c + Vector((side * hx, -0.001, hz - 0.018))),
            ]
            parts.append(
                loft_anatomical_tube(
                    f"fossil_marrella_horn_{hi}_{'r' if side > 0 else 'l'}",
                    points=horn_pts,
                    radii_x=[0.005, 0.004, 0.0018],
                    radii_z_top=[0.004, 0.0035, 0.0018],
                    segs=6,
                    mat=mat_fossil,
                )
            )
    mar_body = [tilt_m @ (mar_c + Vector((0.0, -0.002, 0.028 - k * 0.015))) for k in range(6)]
    parts.append(
        loft_anatomical_tube(
            "fossil_marrella_body",
            points=mar_body,
            radii_x=[0.014, 0.013, 0.011, 0.009, 0.006, 0.003],
            radii_z_top=[0.0045] * 6,
            segs=8,
            mat=mat_fossil,
        )
    )

    shale = join_mesh_objects(parts, name="hotspot_burgess_shale", mat=None)
    place_object_xy(
        shale,
        target_height=0.52,
        max_width=0.68,
        position=(BURGESS_XY[0], BURGESS_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -32.0),
    )
    raycast_ground_object(shale, ground_obj, sink=0.020)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=shale,
            asset_key="hotspot_burgess_shale",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="burgess-shale-v2-polygonal",
        )
    return shale


def _build_cambrian_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Beveled stratified seafloor rock outcrops & cobbles (`habitat_props`)."""
    mat_slate = make_pbr_rock_material(
        "Cambrian_PropSlate",
        base_hex="#22414C",
        dark_hex="#0C1C23",
        highlight_hex="#467582",
        scale=10.5,
        roughness_range=(0.48, 0.80),
        bump_strength=0.45,
        coat_weight=0.32,
        stratified=True,
    )
    parts: list[bpy.types.Object] = []
    rock_specs = [
        ((-0.68, 0.56), (0.20, 0.15, 0.095), 24.0, 41.0),
        ((-0.42, 0.74), (0.14, 0.10, 0.065), -32.0, 42.0),
        ((0.06, 0.84), (0.15, 0.11, 0.055), 14.0, 43.0),
        ((-0.26, -0.82), (0.11, 0.08, 0.042), 52.0, 44.0),
        ((0.32, -0.80), (0.11, 0.08, 0.044), -18.0, 45.0),
        ((-0.94, 0.36), (0.15, 0.11, 0.075), 68.0, 46.0),
    ]
    for i, (xy, rads, rz, sd) in enumerate(rock_specs):
        rk = make_faceted_rock(
            f"cambrian_rock_{i}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(3.0, -4.0, rz),
            seed=sd,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=True,
            stratify_z=0.28,
            mat=mat_slate,
        )
        add_bevel_and_weighted_normals(rk, width=0.004, segments=2, angle_deg=38.0)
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
            cache_salt="cambrian-props-v2",
        )
    return props


def build_stage_01_pikaia(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble Stage 01 (`stage-01-pikaia`) — Cambrian Abyssal Shallows."""
    mat_ground = make_pbr_rock_material(
        "Cambrian_SeabedSlate",
        base_hex="#1E3F4A",
        dark_hex="#0A1B22",
        highlight_hex="#3F707D",
        scale=6.2,
        roughness_range=(0.50, 0.84),
        bump_strength=0.52,
        coat_weight=0.38,
        stratified=True,
    )
    ground = _sculpt_cambrian_seabed(mat_ground)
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
            cache_salt="cambrian-ground-v2-ripples",
        )

    _build_pikaia(bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_anomalocaris(bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_microbial_mat(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_burgess_shale(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_cambrian_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_01_LIGHTING_THEME,
    }
