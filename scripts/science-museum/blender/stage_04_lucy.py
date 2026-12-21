"""Stage 04 (`stage-04-lucy`) — Pliocene East African Savanna Diorama (Blender 5.3 PBR).

Also renders the flagship Museum Lobby Hero poster (`stage-04-lucy.v2.webp`):
- `habitat_ground`: Sculpted cracked red-orange/ochre East African savanna earth with rocky
  ledges and a moist grey volcanic-ash tuff swath in the front-right corner for Laetoli (`1024px`).
- `specimen_main` (*Australopithecus afarensis* — "Lucy" — Tier 3 MPFB2):
  * Anatomically distinct from modern humans: petite stature (`1.18m`, ~68% of *H. erectus*),
    noticeably longer arms & fingers, shorter legs, smaller low cranial vault, projecting lower jaw,
    expressive glossy eyes, Smithsonian-style natural chestnut-brown body fur (bare weathered face,
    palms & bare soles; combed chestnut fur over torso/limbs/shoulders + subtle 3D shoulder/forearm
    fur tufts + chestnut head hair), striding naturally upright with bare feet raycast grounded.
- `hotspot_savanna`: East African flat-topped umbrella thorn acacia (*Acacia tortilis*) with dark
  gnarled fissured trunk, spreading structural boughs, and 24 organic multi-tiered olive-green
  foliage clusters (never a flat pancake disc, `1024px`).
- `hotspot_dinofelis`: Sub-D stalking sabre-toothed cat crouched low on a beveled savanna boulder,
  thick muscular shoulders, sandy-gold rosette-spotted fur, sharp ivory sabre canines (`1024px`).
- `hotspot_laetoli_footprints`: Chiseled moist volcanic-tuff stone slab sculpted with 4 unmistakable
  anatomical barefoot footprints (deep heel strike, medial arch, ball, 5 distinct toes with inline
  adducted big toe & displaced ash rims — retiring the legacy bread-tray slab forever, `1024px`).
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
from mpfb_lib import HomininSpec, build_mpfb_hominin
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
    make_pbr_rock_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    sculpt_terrain_island,
)
from wildlife_lib import (
    build_dinofelis_parts,
    make_pbr_acacia_foliage_material,
    make_pbr_ivory_material,
    make_pbr_spotted_cat_fur_material,
    sample_bezier,
)

STAGE_ID = "stage-04-lucy"
EXPECTED_HOTSPOTS = ["savanna", "dinofelis", "laetoli_footprints"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
SPECIMEN_XY = (-0.06, 0.00)
SAVANNA_XY = (-0.78, 0.42)
DINOFELIS_XY = (0.76, 0.34)
LAETOLI_XY = (0.56, -0.58)

# Golden Pliocene East African twilight-sunset matching `stages.ts` & hero Lobby aesthetic
STAGE_04_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#141D30",
    "skyHorizon": "#8C522B",
    "skyNadir": "#1F140D",
    "keyLightColor": "#FFCC88",
    "keyLightEnergy": 465.0,
    "keyLightPos": (5.2, -3.4, 4.6),
    "rimLightColor": "#FFA04A",
    "rimLightEnergy": 290.0,
    "rimLightPos": (-4.4, 3.6, 3.4),
    "fillLightColor": "#E2B27E",
    "fillLightEnergy": 115.0,
    "fillLightPos": (-2.6, -3.8, 2.2),
    "worldStrength": 0.88,
    "cameraPos": (0.04, -3.55, 1.36),
    "cameraTarget": (0.00, 0.02, 0.72),
    "cameraLensMm": 40.0,
    "addPosterFlame": False,
}


def _make_savanna_tuff_ground_material() -> bpy.types.Material:
    """Photographic cracked East African ochre soil (domain-warped!) + moist grey volcanic tuff at Laetoli."""
    mat, nt, bsdf, _out = _new_material_tree("Savanna_OchreAndAsh")
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Dry sun-baked East African sienna/ochre + fine dusty grit
    n_soil = nt.nodes.new("ShaderNodeTexNoise")
    n_soil.noise_type = "MULTIFRACTAL"
    n_soil.inputs["Scale"].default_value = 5.8
    n_soil.inputs["Detail"].default_value = 10.0
    n_soil.inputs["Roughness"].default_value = 0.68
    nt.links.new(tc.outputs["Object"], n_soil.inputs["Vector"])

    # Domain-warp Voronoi mud cracks with organic FBM noise so cracks never look like uniform polygon tiles!
    n_warp = nt.nodes.new("ShaderNodeTexNoise")
    n_warp.noise_type = "FBM"
    n_warp.inputs["Scale"].default_value = 4.2
    n_warp.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], n_warp.inputs["Vector"])

    warp_vec = nt.nodes.new("ShaderNodeMix")
    warp_vec.data_type = "VECTOR"
    warp_vec.inputs["Factor"].default_value = 0.38
    nt.links.new(tc.outputs["Object"], warp_vec.inputs["A"])
    nt.links.new(n_warp.outputs["Color"], warp_vec.inputs["B"])

    vor_crack = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_crack.feature = "DISTANCE_TO_EDGE"
    vor_crack.inputs["Scale"].default_value = 8.2
    nt.links.new(warp_vec.outputs["Result"], vor_crack.inputs["Vector"])

    soil_ramp = nt.nodes.new("ShaderNodeValToRGB")
    soil_ramp.color_ramp.elements[0].position = 0.22
    soil_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#3D2414")
    e_m = soil_ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba("#824C2B")
    soil_ramp.color_ramp.elements[2].position = 0.88
    soil_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#AE7646")
    nt.links.new(n_soil.outputs["Fac"], soil_ramp.inputs["Fac"])

    crack_fac = nt.nodes.new("ShaderNodeValToRGB")
    crack_fac.color_ramp.elements[0].position = 0.0
    crack_fac.color_ramp.elements[0].color = (0.64, 0.64, 0.64, 1.0)
    crack_fac.color_ramp.elements[1].position = 0.055
    crack_fac.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor_crack.outputs["Distance"], crack_fac.inputs["Fac"])

    mix_crk = nt.nodes.new("ShaderNodeMix")
    mix_crk.data_type = "RGBA"
    mix_crk.inputs["A"].default_value = hex_to_linear_rgba("#321C10")
    nt.links.new(soil_ramp.outputs["Color"], mix_crk.inputs["B"])
    nt.links.new(crack_fac.outputs["Color"], mix_crk.inputs["Factor"])

    # Radial moist volcanic ash tuff swath centered around LAETOLI_XY
    dx = nt.nodes.new("ShaderNodeMath")
    dx.operation = "SUBTRACT"
    dx.inputs[1].default_value = LAETOLI_XY[0]
    nt.links.new(sep.outputs["X"], dx.inputs[0])

    dy = nt.nodes.new("ShaderNodeMath")
    dy.operation = "SUBTRACT"
    dy.inputs[1].default_value = LAETOLI_XY[1]
    nt.links.new(sep.outputs["Y"], dy.inputs[0])

    dx2 = nt.nodes.new("ShaderNodeMath")
    dx2.operation = "MULTIPLY"
    nt.links.new(dx.outputs["Value"], dx2.inputs[0])
    nt.links.new(dx.outputs["Value"], dx2.inputs[1])

    dy2 = nt.nodes.new("ShaderNodeMath")
    dy2.operation = "MULTIPLY"
    nt.links.new(dy.outputs["Value"], dy2.inputs[0])
    nt.links.new(dy.outputs["Value"], dy2.inputs[1])

    r2 = nt.nodes.new("ShaderNodeMath")
    r2.operation = "ADD"
    nt.links.new(dx2.outputs["Value"], r2.inputs[0])
    nt.links.new(dy2.outputs["Value"], r2.inputs[1])

    dist = nt.nodes.new("ShaderNodeMath")
    dist.operation = "SQRT"
    nt.links.new(r2.outputs["Value"], dist.inputs[0])

    ash_jit = nt.nodes.new("ShaderNodeMath")
    ash_jit.operation = "MULTIPLY"
    ash_jit.inputs[1].default_value = 0.16
    nt.links.new(n_soil.outputs["Fac"], ash_jit.inputs[0])

    dist_j = nt.nodes.new("ShaderNodeMath")
    dist_j.operation = "ADD"
    nt.links.new(dist.outputs["Value"], dist_j.inputs[0])
    nt.links.new(ash_jit.outputs["Value"], dist_j.inputs[1])

    ash_mask = nt.nodes.new("ShaderNodeMapRange")
    ash_mask.clamp = True
    ash_mask.inputs["From Min"].default_value = 0.34
    ash_mask.inputs["From Max"].default_value = 0.66
    ash_mask.inputs["To Min"].default_value = 0.0  # 0 = volcanic ash
    ash_mask.inputs["To Max"].default_value = 1.0  # 1 = red savanna earth
    nt.links.new(dist_j.outputs["Value"], ash_mask.inputs["Value"])

    ash_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ash_ramp.color_ramp.elements[0].position = 0.25
    ash_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#454341")
    ash_ramp.color_ramp.elements[1].position = 0.78
    ash_ramp.color_ramp.elements[1].color = hex_to_linear_rgba("#76726D")
    nt.links.new(n_soil.outputs["Fac"], ash_ramp.inputs["Fac"])

    mix_ash = nt.nodes.new("ShaderNodeMix")
    mix_ash.data_type = "RGBA"
    nt.links.new(ash_ramp.outputs["Color"], mix_ash.inputs["A"])
    nt.links.new(mix_crk.outputs["Result"], mix_ash.inputs["B"])
    nt.links.new(ash_mask.outputs["Result"], mix_ash.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_ash.outputs["Result"],
        cavity_hex="#341E11",
        edge_hex="#D29E63",
        ao_distance=0.30,
        ao_strength=0.44,
        edge_strength=0.18,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    # Moist volcanic ash is subtly smoother (0.62) than sun-parched savanna dirt (0.88)
    mix_r = nt.nodes.new("ShaderNodeMix")
    mix_r.data_type = "FLOAT"
    mix_r.inputs["A"].default_value = 0.60
    mix_r.inputs["B"].default_value = 0.88
    nt.links.new(ash_mask.outputs["Result"], mix_r.inputs["Factor"])
    nt.links.new(mix_r.outputs["Result"], bsdf.inputs["Roughness"])

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.30
    nt.links.new(n_soil.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(crack_fac.outputs["Color"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.48, distance=0.014)
    return mat


def _build_lucy_fur_accents(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Sculpt subtle 3D chestnut-brown fur tufts along Lucy's shoulders, nape & outer forearms."""
    lm = ctx["landmarks"]
    mat_tuft = make_pbr_fur_material(
        "Lucy_ChestnutFurTufts",
        base_hex="#5A331C",
        tip_hex="#945F38",
        dark_hex="#281409",
        belly_hex="#7A4929",
        scale=34.0,
        roughness_range=(0.68, 0.90),
        bump_strength=0.45,
    )
    parts: list[bpy.types.Object] = []

    # Gentle layered fur mantle ridges hugging shoulders & upper back so silhouette catches sunset rim!
    sh_l = lm["upperarm_l"]
    sh_r = lm["upperarm_r"]
    neck = lm["neck"]
    spine3 = lm["spine_03"]
    lo_l = lm["lowerarm_l"]
    lo_r = lm["lowerarm_r"]

    tuft_specs = [
        # Left shoulder & upper arm ruff
        (sh_l + Vector((0.025, 0.020, 0.035)), sh_l + Vector((0.055, 0.032, -0.055)), 0.026),
        (sh_l + Vector((0.010, 0.042, 0.025)), sh_l + Vector((0.038, 0.058, -0.070)), 0.024),
        # Right shoulder & upper arm ruff
        (sh_r + Vector((-0.025, 0.020, 0.035)), sh_r + Vector((-0.055, 0.032, -0.055)), 0.026),
        (sh_r + Vector((-0.010, 0.042, 0.025)), sh_r + Vector((-0.038, 0.058, -0.070)), 0.024),
        # Nape / upper-back scruff
        (neck + Vector((0.0, 0.045, 0.015)), spine3 + Vector((0.0, 0.078, 0.010)), 0.030),
        (neck + Vector((0.035, 0.042, 0.005)), spine3 + Vector((0.055, 0.072, -0.010)), 0.024),
        (neck + Vector((-0.035, 0.042, 0.005)), spine3 + Vector((-0.055, 0.072, -0.010)), 0.024),
        # Subtle outer forearm fringe tufts
        (lo_l + Vector((0.018, 0.016, 0.010)), lo_l + Vector((0.028, 0.024, -0.085)), 0.018),
        (lo_r + Vector((-0.018, 0.016, 0.010)), lo_r + Vector((-0.028, 0.024, -0.085)), 0.018),
    ]
    for ti, (p0, p1, rad) in enumerate(tuft_specs):
        mid = p0.lerp(p1, 0.5) + Vector((0.0, 0.014, 0.006))
        parts.append(
            loft_anatomical_tube(
                f"lucy_fur_tuft_{ti}",
                points=[p0, mid, p1],
                radii_x=[rad * 0.9, rad * 0.72, rad * 0.16],
                radii_z_top=[rad * 0.65, rad * 0.52, rad * 0.14],
                segs=8,
                mat=mat_tuft,
            )
        )
    return parts


def _build_acacia_tree(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build iconic East African umbrella thorn acacia (*Acacia tortilis*) with multi-cluster canopy."""
    mat_bark = make_pbr_wood_material(
        "Acacia_DarkFissuredBark",
        bark_hex="#2B1F16",
        core_hex="#523E2D",
        charred_ratio=0.14,
        scale=16.0,
        roughness_range=(0.74, 0.96),
        bump_strength=0.58,
    )
    mat_foliage = make_pbr_acacia_foliage_material(
        "Acacia_OliveCanopy",
        dark_hex="#263617",
        olive_hex="#586C2F",
        sun_hex="#A4AA4E",
    )

    parts: list[bpy.types.Object] = []

    # 1. Twisted gnarled trunk rising from buttress roots into dramatic V-forked umbrella skeleton
    trunk_pts = sample_bezier(
        [(0.0, 0.0, 0.0), (0.04, 0.03, 0.34), (-0.03, -0.02, 0.66), (0.01, 0.01, 0.92)],
        steps=14,
    )
    parts.append(
        loft_anatomical_tube(
            "acacia_trunk",
            points=trunk_pts,
            radii_x=[0.115 * (1.0 - 0.58 * (k / 13.0) ** 0.75) for k in range(14)],
            radii_z_top=[0.105 * (1.0 - 0.58 * (k / 13.0) ** 0.75) for k in range(14)],
            segs=14,
            profile_fn=lambda t, th: (1.0 + 0.12 * math.sin(th * 6.0 + t * 7.0), 1.0 + 0.10 * math.cos(th * 5.0)),
            subsurf_levels=1,
            mat=mat_bark,
        )
    )

    # Spreading surface buttress roots anchoring solidly into savanna dirt
    for ri in range(4):
        ang = math.radians(ri * 90.0 + 25.0)
        r_pts = sample_bezier(
            [
                (math.cos(ang) * 0.05, math.sin(ang) * 0.05, 0.16),
                (math.cos(ang) * 0.15, math.sin(ang) * 0.15, 0.07),
                (math.cos(ang) * 0.25, math.sin(ang) * 0.25, -0.02),
            ],
            steps=8,
        )
        parts.append(
            loft_anatomical_tube(
                f"acacia_root_{ri}",
                points=r_pts,
                radii_x=[0.046 * (1.0 - 0.75 * (k / 7.0)) for k in range(8)],
                radii_z_top=[0.040 * (1.0 - 0.75 * (k / 7.0)) for k in range(8)],
                segs=8,
                mat=mat_bark,
            )
        )

    # 6 diverging umbrella skeletal boughs fanning outward + secondary sub-branches
    bough_specs = [
        # (start_z, mid_xy, end_xy, end_z, r0)
        (0.76, (-0.22, -0.10), (-0.48, -0.22), 1.18, 0.046),
        (0.80, (0.24, -0.08), (0.50, -0.18), 1.22, 0.045),
        (0.78, (-0.18, 0.22), (-0.42, 0.44), 1.20, 0.044),
        (0.82, (0.18, 0.20), (0.44, 0.40), 1.24, 0.042),
        (0.86, (0.02, -0.24), (0.06, -0.46), 1.16, 0.038),
        (0.88, (-0.04, 0.12), (-0.06, 0.22), 1.32, 0.040),
    ]
    canopy_centers: list[tuple[float, float, float, float]] = []
    for bi, (sz, mxy, exy, ez, r0) in enumerate(bough_specs):
        b_pts = sample_bezier(
            [(0.0, 0.0, sz), (mxy[0], mxy[1], sz + (ez - sz) * 0.62), (exy[0], exy[1], ez)],
            steps=10,
        )
        parts.append(
            loft_anatomical_tube(
                f"acacia_bough_{bi}",
                points=b_pts,
                radii_x=[r0 * (1.0 - 0.70 * (k / 9.0)) for k in range(10)],
                radii_z_top=[r0 * 0.92 * (1.0 - 0.70 * (k / 9.0)) for k in range(10)],
                segs=10,
                mat=mat_bark,
            )
        )
        canopy_centers.append((exy[0], exy[1], ez + 0.04, 0.24))
        # Forked secondary twig off each main bough
        twig_end = (exy[0] * 0.72 + (0.14 if bi % 2 == 0 else -0.14), exy[1] * 0.72 + 0.10, ez + 0.08)
        t_pts = sample_bezier(
            [(mxy[0], mxy[1], sz + (ez - sz) * 0.62), (twig_end[0] * 0.85, twig_end[1] * 0.85, ez + 0.04), twig_end],
            steps=7,
        )
        parts.append(
            loft_anatomical_tube(
                f"acacia_twig_{bi}",
                points=t_pts,
                radii_x=[0.024 * (1.0 - 0.72 * (k / 6.0)) for k in range(7)],
                radii_z_top=[0.022 * (1.0 - 0.72 * (k / 6.0)) for k in range(7)],
                segs=8,
                mat=mat_bark,
            )
        )
        canopy_centers.append((twig_end[0], twig_end[1], twig_end[2] + 0.03, 0.20))

    # 2. Multi-tiered airy organic olive-green foliage clusters (30 subdivided billowing leaf puffs!)
    extra_crown_clusters = [
        (0.00, 0.00, 1.38, 0.24),
        (-0.24, 0.08, 1.34, 0.21),
        (0.24, 0.10, 1.36, 0.21),
        (0.04, -0.22, 1.28, 0.19),
        (-0.32, -0.26, 1.22, 0.18),
        (0.32, -0.24, 1.26, 0.18),
        (-0.18, 0.34, 1.30, 0.20),
        (0.20, 0.32, 1.32, 0.20),
        (-0.52, 0.08, 1.22, 0.17),
        (0.54, 0.10, 1.25, 0.17),
        (0.00, 0.44, 1.24, 0.18),
        (-0.14, -0.36, 1.20, 0.16),
        (0.16, -0.36, 1.21, 0.16),
        (-0.42, 0.28, 1.26, 0.17),
        (0.42, 0.26, 1.27, 0.17),
        (-0.10, 0.16, 1.44, 0.19),
        (0.12, -0.06, 1.42, 0.18),
        (-0.36, -0.06, 1.28, 0.18),
    ]
    all_clusters = canopy_centers + extra_crown_clusters
    for ci, (cx, cy, cz, rad) in enumerate(all_clusters):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        sd = 40.0 + ci * 2.9
        for v in bm.verts:
            p = v.co
            billow = (
                1.0
                + 0.18 * math.sin(p.x * 5.2 + sd) * math.cos(p.y * 4.8 - sd)
                + 0.12 * math.cos(p.z * 7.0 + p.x * 4.2 + sd)
            )
            rx = rad * (1.16 + 0.14 * math.sin(ci * 1.7))
            ry = rad * (1.12 + 0.12 * math.cos(ci * 2.1))
            rz = rad * (0.46 if p.z > 0.0 else 0.26)
            v.co = Vector((cx + p.x * rx * billow, cy + p.y * ry * billow, cz + p.z * rz * billow))
        parts.append(make_bmesh_obj(f"acacia_leaf_cluster_{ci}", bm, mat=mat_foliage, smooth_angle_deg=70.0))

    acacia = join_mesh_objects(parts, name="hotspot_savanna", mat=None)
    place_object_xy(
        acacia,
        target_height=1.54,
        max_width=1.46,
        position=(SAVANNA_XY[0], SAVANNA_XY[1], 0.17),
        rot_deg=(0.0, 0.0, 22.0),
    )
    raycast_ground_object(acacia, ground_obj, sink=0.018)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=acacia,
            asset_key="hotspot_savanna",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="savanna-acacia-v1",
        )
    return acacia


def _build_dinofelis(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build crouching sabre-toothed *Dinofelis* prowling atop a savanna lookout boulder."""
    mat_fur = make_pbr_spotted_cat_fur_material("Dinofelis_SavannaCoat")
    mat_ivory = make_pbr_ivory_material("Dinofelis_SabreFangs", tip_hex="#F4ECDC", mid_hex="#DCD0B4", root_hex="#A4906C")
    mat_eye = make_pbr_glossy_eye_material("Dinofelis_AmberEye", iris_hex="#181208", rim_hex="#E09B24", roughness=0.05)
    mat_dark = make_pbr_fur_material(
        "Dinofelis_DarkPad",
        base_hex="#261A14",
        tip_hex="#402C20",
        dark_hex="#140D0A",
        belly_hex="#332219",
        scale=36.0,
    )
    mat_rock = make_pbr_rock_material(
        "Dinofelis_SavannaBoulder",
        base_hex="#7A5236",
        dark_hex="#362114",
        highlight_hex="#B5855A",
        scale=9.5,
        roughness_range=(0.68, 0.92),
        bump_strength=0.52,
        stratified=True,
    )

    cat_parts = build_dinofelis_parts(mat_fur=mat_fur, mat_ivory=mat_ivory, mat_eye=mat_eye, mat_dark=mat_dark)
    cat_obj = join_mesh_objects(cat_parts, name="dinofelis_cat_tmp", mat=None)
    place_object_xy(cat_obj, target_height=0.44, max_width=0.76, position=(0.0, 0.0, 0.14), rot_deg=(0.0, 0.0, 0.0))

    # Faceted beveled savanna lookout rock supporting Dinofelis's crouched paws above the grass!
    boulder = make_faceted_rock(
        "dinofelis_lookout_rock",
        radii=(0.24, 0.42, 0.14),
        center=(0.0, 0.06, 0.085),
        rot_deg=(2.0, -3.0, 4.0),
        seed=44.0,
        cragginess=0.20,
        subdiv=3,
        flatten_bottom=True,
        stratify_z=0.22,
        mat=mat_rock,
    )
    add_bevel_and_weighted_normals(boulder, width=0.006, segments=2, angle_deg=38.0)
    raycast_ground_object(cat_obj, boulder, sink=0.010, foot_band_height=0.04)

    dino = join_mesh_objects([boulder, cat_obj], name="hotspot_dinofelis", mat=None)
    place_object_xy(
        dino,
        target_height=0.66,
        max_width=0.92,
        position=(DINOFELIS_XY[0], DINOFELIS_XY[1], 0.17),
        rot_deg=(0.0, 0.0, -48.0),  # Crouched facing 3/4 FRONT-LEFT toward Lucy & viewer (sabre fangs clearly visible!)
    )
    raycast_ground_object(dino, ground_obj, sink=0.016)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=dino,
            asset_key="hotspot_dinofelis",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="dinofelis-savanna-v1",
        )
    return dino


def _build_laetoli_footprints(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build chiseled moist volcanic-tuff slab with 4 unmistakable anatomical barefoot footprints.

    Directly sculpts high-resolution barefoot depressions (heel strike, medial arch, metatarsal ball,
    5 distinct toes with inline adducted hallux + raised displaced ash rims) onto a broken rock slab.
    """
    # Custom volcanic tuff shader that darkens deep footprint recesses cleanly so every toe pops!
    mat_tuff, nt, bsdf, _out = _new_material_tree("Laetoli_VolcanicTuff")
    bsdf.inputs["Metallic"].default_value = 0.0
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    n_ash = nt.nodes.new("ShaderNodeTexNoise")
    n_ash.noise_type = "MULTIFRACTAL"
    n_ash.inputs["Scale"].default_value = 18.0
    n_ash.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Object"], n_ash.inputs["Vector"])

    n_fine = nt.nodes.new("ShaderNodeTexNoise")
    n_fine.noise_type = "FBM"
    n_fine.inputs["Scale"].default_value = 65.0
    n_fine.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], n_fine.inputs["Vector"])

    tuff_ramp = nt.nodes.new("ShaderNodeValToRGB")
    tuff_ramp.color_ramp.elements[0].position = 0.24
    tuff_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#4A4744")
    e_m = tuff_ramp.color_ramp.elements.new(0.56)
    e_m.color = hex_to_linear_rgba("#76726C")
    tuff_ramp.color_ramp.elements[2].position = 0.86
    tuff_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#9B958C")
    nt.links.new(n_ash.outputs["Fac"], tuff_ramp.inputs["Fac"])

    # Darken recessed footprint interiors (z < 0.068) to accentuate wet compacted ash shadows!
    pit_mask = nt.nodes.new("ShaderNodeMapRange")
    pit_mask.clamp = True
    pit_mask.inputs["From Min"].default_value = 0.052
    pit_mask.inputs["From Max"].default_value = 0.074
    pit_mask.inputs["To Min"].default_value = 0.0
    pit_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], pit_mask.inputs["Value"])

    mix_pit = nt.nodes.new("ShaderNodeMix")
    mix_pit.data_type = "RGBA"
    mix_pit.inputs["A"].default_value = hex_to_linear_rgba("#2D2A27")
    nt.links.new(tuff_ramp.outputs["Color"], mix_pit.inputs["B"])
    nt.links.new(pit_mask.outputs["Result"], mix_pit.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_pit.outputs["Result"],
        cavity_hex="#23201E",
        edge_hex="#ABA59B",
        ao_distance=0.09,
        ao_strength=0.58,
        edge_strength=0.25,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, pit_mask.outputs["Result"], 0.44, 0.84)
    _wire_bump(nt, bsdf, n_fine.outputs["Fac"], strength=0.38, distance=0.008)

    # High-res sculpted organic volcanic tuff slab (top grid 72 x 48 -> ultra-crisp barefoot toes!)
    nx, ny = 72, 48
    half_x, half_y = 0.31, 0.205
    base_z = 0.082

    # 4 alternating bipedal footprints marching from left (-X) to right (+X): (cx, cy, side: +1=left, -1=right, yaw_deg)
    footprints = [
        (-0.200, 0.052, 1.0, -4.0),
        (-0.068, -0.048, -1.0, 5.0),
        (0.066, 0.050, 1.0, -4.0),
        (0.198, -0.050, -1.0, 5.0),
    ]

    def footprint_displacement(x: float, y: float) -> float:
        disp = 0.0
        for cx, cy, side, yaw_deg in footprints:
            ang = math.radians(-yaw_deg)
            dx = x - cx
            dy = y - cy
            # Local foot frame: +u = toward toes, +v = medial (big toe side, flipped by `side`)
            u = dx * math.cos(ang) - dy * math.sin(ang)
            v = (dx * math.sin(ang) + dy * math.cos(ang)) * side

            if abs(u) > 0.115 or abs(v) > 0.075:
                continue

            # 1. Deep unmistakable heel strike depression (u ~ -0.044, v ~ 0.0)
            d_heel = ((u + 0.044) / 0.026) ** 2 + (v / 0.020) ** 2
            # 2. Outer lateral midfoot bridge (raised medial arch on +v side, deeper lateral -v side!)
            d_mid = ((u + 0.006) / 0.028) ** 2 + ((v + 0.007) / 0.016) ** 2
            # 3. Broad deep metatarsal ball pad (u ~ +0.026, v ~ +0.002)
            d_ball = ((u - 0.026) / 0.024) ** 2 + ((v - 0.002) / 0.027) ** 2

            foot_depth = 0.0
            if d_heel < 1.9:
                foot_depth = max(foot_depth, 0.030 * math.exp(-d_heel * 1.40))
            if d_mid < 1.9:
                foot_depth = max(foot_depth, 0.017 * math.exp(-d_mid * 1.55))
            if d_ball < 1.9:
                foot_depth = max(foot_depth, 0.029 * math.exp(-d_ball * 1.40))

            # 4. Five crisp individual barefoot toes (big toe adducted & inline at +v = +0.018!)
            toes = [
                # (u_pos, v_pos, ru, rv, depth)
                (0.060, 0.018, 0.0125, 0.0102, 0.027),   # Hallux (inline big toe!)
                (0.064, 0.002, 0.0095, 0.0062, 0.022),   # 2nd toe
                (0.059, -0.009, 0.0088, 0.0056, 0.020),  # 3rd toe
                (0.052, -0.019, 0.0080, 0.0052, 0.017),  # 4th toe
                (0.044, -0.027, 0.0072, 0.0048, 0.014),  # 5th pinky toe
            ]
            for tu, tv, ru, rv, td in toes:
                dt = ((u - tu) / ru) ** 2 + ((v - tv) / rv) ** 2
                if dt < 1.9:
                    foot_depth = max(foot_depth, td * math.exp(-dt * 1.80))

            # Raised displaced volcanic ash lip immediately surrounding footprint outline!
            d_rim = ((u - 0.005) / 0.078) ** 2 + (v / 0.042) ** 2
            rim_lift = 0.0065 * math.exp(-((math.sqrt(d_rim) - 1.04) ** 2) / 0.050) if 0.72 < d_rim < 1.75 else 0.0

            disp += rim_lift - foot_depth
        return disp

    bm = bmesh.new()
    top_grid: list[list[bmesh.types.BMVert]] = []
    for iy in range(ny):
        ty = iy / float(ny - 1)
        row: list[bmesh.types.BMVert] = []
        for ix in range(nx):
            tx = ix / float(nx - 1)
            # Map rectangular grid onto irregular natural broken sedimentary tuff slab outline
            ux = (tx - 0.5) * 2.0
            uy = (ty - 0.5) * 2.0
            ang = math.atan2(uy, ux)
            edge_r = max(abs(ux), abs(uy))
            # Soft rounded organic broken stone slab contour
            slab_mod = (
                1.0
                + 0.055 * math.sin(ang * 3.0 + 0.7)
                + 0.035 * math.cos(ang * 5.0 - 0.4)
                + 0.020 * math.sin(ang * 7.0 + 1.2)
            )
            # Pull corners slightly inward so slab reads as natural broken stone plate, NEVER a rectangle!
            corner_round = 1.0 - 0.14 * (ux * ux * uy * uy)
            x = ux * half_x * slab_mod * corner_round
            y = uy * half_y * slab_mod * corner_round

            # Chiseled natural beveled edge drop near slab boundary
            edge_drop = -0.026 * (max(0.0, edge_r - 0.84) / 0.16) ** 1.8
            rock_und = 0.0035 * math.sin(x * 16.0 + 1.1) * math.cos(y * 19.0 - 0.6)
            fp_disp = footprint_displacement(x, y)
            z = base_z + rock_und + edge_drop + fp_disp
            row.append(bm.verts.new(Vector((x, y, z))))
        top_grid.append(row)

    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new(
                (
                    top_grid[iy][ix],
                    top_grid[iy][ix + 1],
                    top_grid[iy + 1][ix + 1],
                    top_grid[iy + 1][ix],
                )
            )

    # Collect perimeter verts clockwise to build stratified broken tuff cliff edge down to z=0.0
    perim: list[bmesh.types.BMVert] = []
    for ix in range(nx):
        perim.append(top_grid[0][ix])
    for iy in range(1, ny):
        perim.append(top_grid[iy][nx - 1])
    for ix in range(nx - 2, -1, -1):
        perim.append(top_grid[ny - 1][ix])
    for iy in range(ny - 2, 0, -1):
        perim.append(top_grid[iy][0])

    mid_ring: list[bmesh.types.BMVert] = []
    bot_ring: list[bmesh.types.BMVert] = []
    for idx, v in enumerate(perim):
        strata = 1.018 + 0.015 * math.sin(idx * 0.45)
        mid_ring.append(bm.verts.new(Vector((v.co.x * strata, v.co.y * strata, max(0.018, v.co.z * 0.48)))))
        bot_ring.append(bm.verts.new(Vector((v.co.x * 0.96, v.co.y * 0.96, 0.0))))

    pn = len(perim)
    for idx in range(pn):
        nxt = (idx + 1) % pn
        bm.faces.new((perim[idx], mid_ring[idx], mid_ring[nxt], perim[nxt]))
        bm.faces.new((mid_ring[idx], bot_ring[idx], bot_ring[nxt], mid_ring[nxt]))

    c_bot = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    for idx in range(pn):
        nxt = (idx + 1) % pn
        bm.faces.new((c_bot, bot_ring[nxt], bot_ring[idx]))

    slab = make_bmesh_obj("hotspot_laetoli_footprints", bm, mat=mat_tuff, smooth_angle_deg=44.0)
    place_object_xy(
        slab,
        max_width=0.68,
        position=(LAETOLI_XY[0], LAETOLI_XY[1], 0.16),
        rot_deg=(10.0, 0.0, 22.0),  # Gently tilted +10 deg toward viewer so all 4 barefoot tracks read clearly!
    )
    raycast_ground_object(slab, ground_obj, sink=0.014)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=slab,
            asset_key="hotspot_laetoli_footprints",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.15,
            cache_salt="laetoli-tuff-barefoot-v1",
        )
    return slab


def _build_savanna_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build cracked red savanna stones & fallen dry acacia branch (`habitat_props`)."""
    mat_rock = make_pbr_rock_material(
        "Savanna_RedOutcropStones",
        base_hex="#7D4C2F",
        dark_hex="#361E11",
        highlight_hex="#B88255",
        scale=10.5,
        roughness_range=(0.70, 0.92),
        bump_strength=0.48,
    )
    mat_wood = make_pbr_wood_material(
        "Savanna_DryAcaciaBranch",
        bark_hex="#3E2B1E",
        core_hex="#694E38",
        charred_ratio=0.06,
        scale=14.0,
    )

    parts: list[bpy.types.Object] = []
    stones = [
        ((-0.62, -0.62), (0.14, 0.10, 0.065), 24.0, 411.0),
        ((-0.44, -0.72), (0.09, 0.07, 0.048), -38.0, 412.0),
        ((0.06, 0.84), (0.15, 0.11, 0.072), 48.0, 413.0),
        ((-0.24, 0.92), (0.10, 0.08, 0.052), -15.0, 414.0),
        ((-0.96, -0.14), (0.12, 0.09, 0.058), 64.0, 415.0),
    ]
    for idx, (xy, rads, rz, sd) in enumerate(stones):
        st = make_faceted_rock(
            f"sav_prop_rock_{idx}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(4.0, -3.0, rz),
            seed=sd,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_rock,
        )
        add_bevel_and_weighted_normals(st, width=0.004, segments=2, angle_deg=38.0)
        raycast_ground_object(st, ground_obj, sink=0.012)
        parts.append(st)

    # Weathered fallen acacia branch near the tree base
    branch_pts = sample_bezier([(-0.92, 0.02, 0.21), (-0.76, -0.10, 0.20), (-0.58, -0.14, 0.19)], steps=8)
    branch = loft_anatomical_tube(
        "sav_fallen_branch",
        points=branch_pts,
        radii_x=[0.028 * (1.0 - 0.55 * (k / 7.0)) for k in range(8)],
        radii_z_top=[0.025 * (1.0 - 0.55 * (k / 7.0)) for k in range(8)],
        segs=10,
        mat=mat_wood,
    )
    raycast_ground_object(branch, ground_obj, sink=0.008)
    parts.append(branch)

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
            cache_salt="lucy-props-v1",
        )
    return props


def build_stage_04_lucy(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-04-lucy` Pliocene East African Savanna diorama."""
    # 1. Sculpted savanna island with red-orange ochre soil + moist volcanic tuff patch at Laetoli
    ground_mat = _make_savanna_tuff_ground_material()
    ground = sculpt_terrain_island(
        name="habitat_ground",
        mat=ground_mat,
        radius=1.44,
        base_height=0.17,
        seed=4.4,
        hearth_xy=LAETOLI_XY,
        hearth_radius=0.38,
        hearth_depth=0.016,
        ridge_xy=DINOFELIS_XY,
        ridge_height=0.075,
    )
    # Gently level a natural flat savanna walking patch right under Lucy's bare feet so ALL 10 toes sit cleanly!
    for v in ground.data.vertices:
        if v.co.z > 0.12:
            d = math.hypot(v.co.x - SPECIMEN_XY[0], v.co.y - SPECIMEN_XY[1])
            if d < 0.44:
                blend = max(0.0, min(1.0, (0.44 - d) / 0.24))
                blend = blend * blend * (3.0 - 2.0 * blend)
                v.co.z = v.co.z * (1.0 - blend) + 0.172 * blend
    ground.data.update()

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
            cache_salt="lucy-savanna-ground-v2-warped",
        )

    # 2. Tier 3 Hero: MPFB2 *Australopithecus afarensis* ("Lucy") — petite, long-armed, chestnut-furred biped
    lucy_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="australopithecus_lucy",
        target_height_m=1.18,
        macro_details={
            "gender": 0.28,  # Natural museum Australopithecus silhouette (modest bust, archaic funnel torso)
            "age": 0.36,
            "muscle": 0.56,
            "weight": 0.34,
            "proportions": 0.45,
            "height": 0.18,
            "race": {"african": 0.90, "asian": 0.05, "caucasian": 0.05},
        },
        morph_targets={
            # Unmistakable Australopithecus afarensis proportions: long arms & fingers, shorter legs
            "measure-upperarm-length-incr": 0.95,
            "measure-lowerarm-length-incr": 0.95,
            "l-hand-fingers-length-incr": 0.78,
            "r-hand-fingers-length-incr": 0.78,
            "lowerlegs-height-decr": 0.65,
            "measure-upperleg-height-decr": 0.50,
            "measure-waist-circ-incr": 0.44,
            "measure-hips-circ-incr": 0.32,
            # Archaic small low cranium, heavy brow, strongly projecting lower jaw & wide nose
            "head-scale-vert-decr": 0.45,
            "forehead-trans-backward": 0.85,
            "forehead-scale-vert-decr": 0.68,
            "eyebrows-trans-forward": 0.76,
            "eyebrows-angle-down": 0.32,
            "chin-prognathism-incr": 0.95,
            "chin-prominent-decr": 0.85,
            "nose-flaring-incr": 0.68,
            "nose-scale-depth-decr": 0.42,
        },
        skin_keyword="Young african female",
        hair_keyword="afro01",  # Natural prehistoric tousled crown (replaces modern swoop bangs!)
        hair_tint_hex="#472816",
        hair_scale_xyz=(0.98, 0.98, 0.94),
        eyebrow_keyword="eyebrow005",
        eyebrow_tint_hex="#361E10",
        eye_variant="low-poly",
        skin_grime_hex="#4A2F1D",
        skin_grime_amount=0.18,
        skin_roughness_range=(0.52, 0.76),
        body_fur_mode="smithsonian_chestnut",
        body_fur_hex="#5A331C",
        body_fur_tip_hex="#925D36",
        body_fur_dark_hex="#2A150A",
        # Natural upright bipedal walking stride across the savanna:
        # Both bare soles level for 0% sinking/floating, long arms swinging OPEN at sides!
        pose_world_rotations={
            "spine_01": [("X", 4.0), ("Z", 3.0)],
            "spine_02": [("X", 4.0), ("Z", 4.0)],
            "spine_03": [("X", 2.0), ("Z", 2.0)],
            "neck_01": [("X", -3.0), ("Z", 5.0)],
            "head": [("X", -3.0), ("Z", 8.0)],
            # Balanced bipedal walking stride (left foot lifted ~2cm to match gentle terrain rise so ALL 10 bare toes show!)
            "thigh_l": [("X", -14.0), ("Y", -3.0), ("Z", 3.0)],
            "calf_l": [("X", 22.0)],
            "foot_l": [("X", -8.0)],
            "thigh_r": [("X", 6.0), ("Y", 3.0), ("Z", -3.0)],
            "calf_r": [("X", 6.0)],
            "foot_r": [("X", -10.0)],
            # Long arms hanging naturally clear of hips (right swinging gently forward, left slightly back!)
            "clavicle_l": [("Y", 2.0)],
            "upperarm_l": [("Y", 22.0), ("X", 12.0), ("Z", -6.0)],
            "lowerarm_l": [("X", -18.0), ("Z", 6.0)],
            "hand_l": [("X", -6.0)],
            "clavicle_r": [("Y", -2.0)],
            "upperarm_r": [("Y", -24.0), ("X", -14.0), ("Z", 8.0)],
            "lowerarm_r": [("X", -22.0), ("Z", -6.0)],
            "hand_r": [("X", -8.0)],
        },
        finger_curl_l=0.45,
        finger_curl_r=0.42,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=512,
        gear_cache_salt="lucy-clean-fur-v2",
        custom_gear_builder=None,
    )

    specimen = build_mpfb_hominin(
        spec=lucy_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-8.0,
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    # Ground Lucy cleanly using average contact plane (both soles flat on the leveled walking patch!)
    raycast_ground_object(specimen, ground, sink=-0.004, foot_band_height=0.055)

    # 3. Tier 2: East African Umbrella Acacia tree
    _build_acacia_tree(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 3: Stalking *Dinofelis* sabre-toothed cat on savanna boulder
    _build_dinofelis(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 2: Sculpted Laetoli volcanic tuff slab with 4 crisp barefoot footprints
    _build_laetoli_footprints(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Grounded savanna stone & dry branch props
    _build_savanna_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_04_LIGHTING_THEME,
    }
