"""Pilot Stage 06 (`stage-06-erectus`) — Golden Standard 3-Tier Blender 5.3 PBR Diorama.

Validates all 3 v4.1 asset tiers simultaneously:
- Tier 1 (Smithsonian CC0): `hotspot_acheulean_handaxe` preserving 100% authentic 1K stone textures
  propped on a beveled knapping anvil stone with chipped flint flakes.
- Tier 2 (Blender 5.3 bpy + Cycles Bake):
  * `habitat_ground`: Sculpted dark volcanic-earth & stratified basalt highland island with recessed
    campfire ash pit and back ridge (`1024x1024` PBR).
  * `hotspot_campfire`: 11 beveled soot-blackened hearth stones + 5 charred gnarled logs + glowing
    HDR incandescent charcoal bed (`Emission Strength = 2.8`, 0 solid clay flames blocking WebGL
    `BiomeEnvironment` volumetric GLSL flame, `512x512` PBR + emissive).
  * `hotspot_out_of_africa`: Stratified weathered highland rock-shelter overhang + stacked 5-stone
    trail cairn standing beside it (`1024x1024` PBR).
- Tier 3 (MPFB2 + MakeHuman System Assets + PBR Bake):
  * `specimen_main`: Tall athletic *Homo erectus* (`1.74m`) with archaic brow ridge, sloping
    forehead, contrapposto campfire stance, MakeHuman photographic skin/eyes/eyebrows/hair,
    sculpted draped rawhide loincloth + chest strap + fire-hardened hunting spear, raycast grounded.
"""

from __future__ import annotations

import math
import os
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from mpfb_lib import HomininSpec, build_mpfb_hominin
from pbr_lib import (
    CC0_DIR,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    get_world_bbox,
    import_tier1_cc0_preserve_pbr,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_organic_log,
    make_pbr_ember_charcoal_material,
    make_pbr_rock_material,
    make_pbr_terrain_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    sculpt_terrain_island,
)

STAGE_ID = "stage-06-erectus"
EXPECTED_HOTSPOTS = ["campfire", "acheulean_handaxe", "out_of_africa"]

# World XY layout (Blender coords: +X right, -Y front toward viewer, +Z up)
# Note: glTF export_yup=True maps Blender (x, y, z) -> Three.js (x, z, -y)
CAMPFIRE_XY = (-0.54, -0.56)
HANDAXE_XY = (0.66, -0.48)
OUT_OF_AFRICA_XY = (0.76, 0.56)
SPECIMEN_XY = (-0.02, 0.04)

# Matching `stages.ts` `stage-06-erectus.cinematicTheme` for 1:1 Cycles AgX <-> WebGL AgX parity
STAGE_06_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#0C1528",
    "skyHorizon": "#3A2A35",
    "skyNadir": "#120C0E",
    "keyLightColor": "#96BBE8",
    "keyLightEnergy": 310.0,
    "keyLightPos": (3.2, -1.8, 5.4),
    "rimLightColor": "#7BA8E0",
    "rimLightEnergy": 220.0,
    "rimLightPos": (-2.4, 3.6, 3.8),
    "fillLightColor": "#697FA6",
    "fillLightEnergy": 75.0,
    "fillLightPos": (3.2, -3.2, 2.2),
    "firePointColor": "#FF7A28",
    "firePointEnergy": 125.0,
    "firePointPos": (CAMPFIRE_XY[0], CAMPFIRE_XY[1], 0.44),
    "worldStrength": 0.92,
    "cameraPos": (0.14, -4.55, 1.66),
    "cameraTarget": (0.04, 0.0, 0.94),
    "cameraLensMm": 40.0,
}


def _build_campfire(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build `hotspot_campfire`: beveled soot stones + charred crossed logs + glowing HDR coal bed."""
    mat_hearth_stone = make_pbr_rock_material(
        "Erectus_HearthStone",
        base_hex="#2E2723",
        dark_hex="#0F0C0B",
        highlight_hex="#4D433C",
        scale=11.0,
        roughness_range=(0.74, 0.95),
        bump_strength=0.56,
    )
    mat_charred_log = make_pbr_wood_material(
        "Erectus_CharredLog",
        bark_hex="#241810",
        core_hex="#452E1D",
        charred_ratio=0.68,
        scale=15.0,
        roughness_range=(0.72, 0.96),
        bump_strength=0.50,
    )
    mat_coals = make_pbr_ember_charcoal_material(
        "Erectus_GlowingCoals",
        char_hex="#0B0908",
        ash_hex="#1E1A18",
        ember_mid_hex="#FF3606",
        ember_hot_hex="#FFAE28",
        emission_strength=2.5,
        scale=20.0,
    )

    parts: list[bpy.types.Object] = []

    # 1. Ring of 11 varied chiseled hearth stones
    ring_count = 11
    for i in range(ring_count):
        ang = (2.0 * math.pi * i) / ring_count + 0.12 * math.sin(i * 2.1)
        r = 0.235 + 0.018 * math.cos(i * 3.0)
        sx = 0.072 + 0.016 * ((i % 3) * 0.5)
        sy = 0.056 + 0.012 * (((i + 1) % 3) * 0.5)
        sz = 0.048 + 0.014 * ((i % 2) * 0.6)
        stone = make_faceted_rock(
            f"hearth_stone_{i}",
            radii=(sx, sy, sz),
            center=(math.cos(ang) * r, math.sin(ang) * r, sz * 0.44),
            rot_deg=(4.0 * math.sin(i), 5.0 * math.cos(i), math.degrees(ang) + 90.0),
            seed=10.0 + i * 1.7,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_hearth_stone,
        )
        add_bevel_and_weighted_normals(stone, width=0.004, segments=2, angle_deg=40.0)
        parts.append(stone)

    # 2. Sculpted mound of glowing coals & cracked charcoal chunks in the hearth core
    coal_bed = make_faceted_rock(
        "hearth_coal_mound",
        radii=(0.185, 0.175, 0.052),
        center=(0.0, 0.0, 0.028),
        seed=61.0,
        cragginess=0.28,
        subdiv=3,
        flatten_bottom=True,
        mat=mat_coals,
    )
    parts.append(coal_bed)
    for ci in range(6):
        c_ang = ci * (2.0 * math.pi / 6.0) + 0.4
        chunk = make_faceted_rock(
            f"hearth_coal_chunk_{ci}",
            radii=(0.046, 0.036, 0.028),
            center=(math.cos(c_ang) * 0.085, math.sin(c_ang) * 0.085, 0.042),
            rot_deg=(12 * ci, 18 * ci, 35 * ci),
            seed=70.0 + ci * 2.3,
            cragginess=0.30,
            subdiv=2,
            flatten_bottom=False,
            mat=mat_coals,
        )
        parts.append(chunk)

    # 3. Five crossed charred firewood logs converging over the glowing embers (tepee/star lay)
    log_specs = [
        (0.38, 0.032, 0.025, (-0.06, -0.05, 0.075), (68, 12, 28)),
        (0.36, 0.030, 0.024, (0.06, -0.04, 0.082), (65, -14, 142)),
        (0.39, 0.033, 0.025, (0.02, 0.06, 0.078), (72, 8, 255)),
        (0.32, 0.026, 0.020, (-0.04, 0.05, 0.095), (60, -18, 315)),
        (0.30, 0.024, 0.018, (0.05, 0.02, 0.105), (56, 16, 82)),
    ]
    for idx, (length, ra, rb, pos, rot) in enumerate(log_specs):
        log = make_organic_log(
            f"hearth_log_{idx}",
            length=length,
            radius_a=ra,
            radius_b=rb,
            center=pos,
            rot_deg=rot,
            seed=31.0 + idx * 3.1,
            segs=14,
            rings=8,
            mat=mat_charred_log,
        )
        parts.append(log)

    campfire = join_mesh_objects(parts, name="hotspot_campfire", mat=None)
    place_object_xy(campfire, max_width=0.62, position=(CAMPFIRE_XY[0], CAMPFIRE_XY[1], 0.14), rot_deg=(0, 0, 14))
    raycast_ground_object(campfire, ground_obj, sink=0.012)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=campfire,
            asset_key="hotspot_campfire",
            resolution=512,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.5,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="campfire-hdr-v3",
        )
    return campfire


def _build_acheulean_handaxe(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_acheulean_handaxe`: Tier 1 Smithsonian CC0 scan propped on a knapping stone + flakes."""
    cc0_path = os.path.join(CC0_DIR, "stage-06-erectus__hotspot_acheulean_handaxe.glb")
    handaxe = import_tier1_cc0_preserve_pbr(
        glb_path=cc0_path,
        node_name="handaxe_smithsonian_scan",
        target_height=0.25,
        max_width=0.24,
        position=(0.0, 0.0, 0.078),
        rot_deg=(-18.0, 14.0, -28.0),
        max_tris=10000,
        min_roughness=0.64,
        override_roughness=0.66,
    )

    # Sculpt a natural flat basalt knapping anvil stone + chipped flint debitage flakes beneath it
    mat_anvil = make_pbr_rock_material(
        "Erectus_AnvilRock",
        base_hex="#5A5046",
        dark_hex="#241F1B",
        highlight_hex="#887B6C",
        scale=12.0,
        roughness_range=(0.64, 0.88),
        bump_strength=0.45,
    )
    mat_flake = make_pbr_rock_material(
        "Erectus_FlintFlakes",
        base_hex="#6D5C4C",
        dark_hex="#2E251D",
        highlight_hex="#A4917B",
        scale=20.0,
        roughness_range=(0.42, 0.68),
        bump_strength=0.35,
        coat_weight=0.18,
    )

    base_parts: list[bpy.types.Object] = []
    anvil = make_faceted_rock(
        "handaxe_knapping_anvil",
        radii=(0.165, 0.135, 0.068),
        center=(0.0, 0.015, 0.044),
        rot_deg=(2.0, -3.0, 12.0),
        seed=88.0,
        cragginess=0.18,
        subdiv=3,
        flatten_bottom=True,
        mat=mat_anvil,
    )
    add_bevel_and_weighted_normals(anvil, width=0.005, segments=2, angle_deg=38.0)
    base_parts.append(anvil)

    # Small backrest prop stone cradling the handaxe upright at natural exhibition angle
    cradle = make_faceted_rock(
        "handaxe_cradle_stone",
        radii=(0.068, 0.056, 0.058),
        center=(0.035, 0.075, 0.082),
        rot_deg=(10.0, -8.0, 40.0),
        seed=91.0,
        cragginess=0.22,
        subdiv=2,
        flatten_bottom=True,
        mat=mat_anvil,
    )
    base_parts.append(cradle)

    # 5 thin knapped stone debitage flakes scattered beside the anvil
    flake_coords = [
        (-0.14, -0.09, 0.018, (0.034, 0.022, 0.008), 22.0),
        (-0.08, -0.13, 0.016, (0.028, 0.019, 0.007), -48.0),
        (0.13, -0.10, 0.017, (0.032, 0.020, 0.008), 64.0),
        (0.17, -0.02, 0.016, (0.025, 0.017, 0.007), 115.0),
        (-0.16, 0.02, 0.016, (0.030, 0.018, 0.007), -18.0),
    ]
    for fi, (fx, fy, fz, rads, rz) in enumerate(flake_coords):
        flake = make_faceted_rock(
            f"handaxe_flake_{fi}",
            radii=rads,
            center=(fx, fy, fz),
            rot_deg=(6.0, -5.0, rz),
            seed=95.0 + fi * 1.9,
            cragginess=0.25,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_flake,
        )
        base_parts.append(flake)

    anvil_group = join_mesh_objects(base_parts, name="handaxe_anvil_base", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=anvil_group,
            asset_key="hotspot_acheulean_handaxe_base",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=0.95,
            cache_salt="handaxe-anvil-v2",
        )

    # Join Smithsonian scan + baked anvil base preserving BOTH material slots & authentic Smithsonian UV/textures!
    combined = join_mesh_objects([handaxe, anvil_group], name="hotspot_acheulean_handaxe", mat=None)
    place_object_xy(
        combined,
        target_height=0.33,
        max_width=0.42,
        position=(HANDAXE_XY[0], HANDAXE_XY[1], 0.16),
        rot_deg=(0.0, 0.0, -14.0),
    )
    raycast_ground_object(combined, ground_obj, sink=0.008)
    return combined


def _build_out_of_africa(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_out_of_africa`: stratified highland rock-shelter overhang + stacked trail cairn."""
    mat_cliff = make_pbr_rock_material(
        "Erectus_StratifiedCliff",
        base_hex="#6B523F",
        dark_hex="#2B1F17",
        highlight_hex="#A48466",
        scale=5.8,
        roughness_range=(0.66, 0.92),
        bump_strength=0.56,
        stratified=True,
    )
    mat_cairn = make_pbr_rock_material(
        "Erectus_CairnStones",
        base_hex="#7D6A56",
        dark_hex="#332920",
        highlight_hex="#B59E84",
        scale=10.5,
        roughness_range=(0.62, 0.88),
        bump_strength=0.46,
        stratified=False,
    )

    parts: list[bpy.types.Object] = []

    # 1. Multi-layered stratified highland cliff overhang (rock shelter forming recessed alcove)
    strata_blocks = [
        # Base bedrock pedestal
        ("ooa_base_l", (0.30, 0.24, 0.18), (-0.12, 0.10, 0.12), (2, -3, 12), 101.0),
        ("ooa_base_r", (0.28, 0.22, 0.20), (0.18, 0.14, 0.14), (-3, 4, -15), 102.0),
        # Rear cliff spine rising upward
        ("ooa_mid_back", (0.34, 0.20, 0.26), (0.04, 0.20, 0.36), (6, -2, 8), 103.0),
        ("ooa_mid_buttress", (0.22, 0.24, 0.28), (0.24, 0.08, 0.34), (-4, 8, -18), 104.0),
        # Upper cantilevered overhang shelf (creates dramatic shadow shelter alcove underneath!)
        ("ooa_overhang_1", (0.40, 0.28, 0.16), (0.02, 0.04, 0.66), (8, -5, 10), 105.0),
        ("ooa_overhang_2", (0.32, 0.24, 0.15), (-0.06, -0.06, 0.78), (11, -7, 16), 106.0),
        ("ooa_cap_ridge", (0.24, 0.18, 0.14), (0.08, 0.08, 0.89), (5, 4, -8), 107.0),
    ]
    for bname, rads, pos, rot, sd in strata_blocks:
        blk = make_faceted_rock(
            bname,
            radii=rads,
            center=pos,
            rot_deg=rot,
            seed=sd,
            cragginess=0.20,
            subdiv=3,
            flatten_bottom=False,
            stratify_z=0.30,
            mat=mat_cliff,
        )
        add_bevel_and_weighted_normals(blk, width=0.008, segments=2, angle_deg=36.0)
        parts.append(blk)

    # 2. Stacked 5-stone highland migration trail cairn (cột đá dẫn đường) standing proudly on left fore-ledge
    cairn_x, cairn_y = -0.32, -0.14
    cairn_layers = [
        ((0.125, 0.105, 0.055), 0.040, 12.0, 201.0),
        ((0.102, 0.088, 0.048), 0.115, -24.0, 202.0),
        ((0.082, 0.072, 0.044), 0.185, 38.0, 203.0),
        ((0.062, 0.054, 0.040), 0.248, -16.0, 204.0),
        ((0.042, 0.036, 0.052), 0.312, 22.0, 205.0),  # Upright pointer capstone
    ]
    for ci, (rads, cz, rz, sd) in enumerate(cairn_layers):
        cstone = make_faceted_rock(
            f"ooa_cairn_{ci}",
            radii=rads,
            center=(cairn_x + 0.006 * math.sin(ci * 1.9), cairn_y + 0.005 * math.cos(ci * 2.1), cz),
            rot_deg=(2.0 * math.sin(ci), -2.0 * math.cos(ci), rz),
            seed=sd,
            cragginess=0.20,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_cairn,
        )
        add_bevel_and_weighted_normals(cstone, width=0.004, segments=2, angle_deg=38.0)
        parts.append(cstone)

    outcrop = join_mesh_objects(parts, name="hotspot_out_of_africa", mat=None)
    place_object_xy(
        outcrop,
        target_height=1.12,
        max_width=0.98,
        position=(OUT_OF_AFRICA_XY[0], OUT_OF_AFRICA_XY[1], 0.16),
        rot_deg=(0.0, 0.0, 28.0),
    )
    raycast_ground_object(outcrop, ground_obj, sink=0.025)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=outcrop,
            asset_key="hotspot_out_of_africa",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="out-of-africa-cairn-v2",
        )
    return outcrop


def _build_habitat_props(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build subtle perimeter highland rocks & spare dry firewood bundle (`habitat_props`)."""
    mat_rock = make_pbr_rock_material(
        "Erectus_PropRocks",
        base_hex="#5A4B3E",
        dark_hex="#231B15",
        highlight_hex="#8A7662",
        scale=10.0,
        roughness_range=(0.68, 0.92),
        bump_strength=0.44,
    )
    mat_kindling = make_pbr_wood_material(
        "Erectus_DryKindling",
        bark_hex="#543B27",
        core_hex="#7A5B3E",
        charred_ratio=0.06,
        scale=14.0,
    )

    parts: list[bpy.types.Object] = []
    rock_placements = [
        ((-0.88, 0.34), (0.14, 0.11, 0.07), 18.0, 301.0),
        ((-0.72, 0.44), (0.09, 0.07, 0.05), -40.0, 302.0),
        ((-0.34, 0.86), (0.13, 0.10, 0.06), 62.0, 303.0),
        ((0.12, 0.94), (0.10, 0.08, 0.05), -14.0, 304.0),
        ((-0.94, -0.22), (0.11, 0.08, 0.055), 35.0, 305.0),
    ]
    for idx, (xy, rads, rz, sd) in enumerate(rock_placements):
        rk = make_faceted_rock(
            f"prop_rock_{idx}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(4.0, -3.0, rz),
            seed=sd,
            cragginess=0.22,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_rock,
        )
        add_bevel_and_weighted_normals(rk, width=0.004, segments=2, angle_deg=38.0)
        raycast_ground_object(rk, ground_obj, sink=0.012)
        parts.append(rk)

    # Small bundle of spare firewood stacked near the hearth (-0.92, -0.42)
    for bi, (ox, oy, oz, rot) in enumerate(
        [
            (-0.92, -0.44, 0.21, (88, 4, 24)),
            (-0.88, -0.40, 0.21, (86, -6, 36)),
            (-0.90, -0.42, 0.25, (84, 5, 30)),
        ]
    ):
        lg = make_organic_log(
            f"prop_firewood_{bi}",
            length=0.34,
            radius_a=0.025,
            radius_b=0.020,
            center=(ox, oy, oz),
            rot_deg=rot,
            seed=320.0 + bi * 2.5,
            segs=12,
            rings=6,
            mat=mat_kindling,
        )
        raycast_ground_object(lg, ground_obj, sink=0.006 if bi < 2 else -0.028)
        parts.append(lg)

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
            cache_salt="erectus-props-v2",
        )
    return props


def build_stage_06_erectus(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-06-erectus` diorama (Tier 1 + Tier 2 + Tier 3)."""
    # 1. Sculpted dark volcanic-earth highland terrain island with recessed campfire pit & broad soot halo
    ground_mat = make_pbr_terrain_material(
        "Erectus_HighlandGround",
        soil_hex="#2E2219",
        dark_hex="#15100C",
        accent_hex="#4E3B2B",
        ash_center_xy=CAMPFIRE_XY,
        ash_radius=0.62,
        scale=5.8,
        roughness_range=(0.80, 0.96),
        bump_strength=0.52,
    )
    ground = sculpt_terrain_island(
        name="habitat_ground",
        mat=ground_mat,
        radius=1.42,
        base_height=0.17,
        seed=6.6,
        hearth_xy=CAMPFIRE_XY,
        hearth_radius=0.34,
        hearth_depth=0.042,
        ridge_xy=OUT_OF_AFRICA_XY,
        ridge_height=0.085,
    )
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
            cache_salt="erectus-ground-v2",
        )

    # 2. Tier 3 Hero: MPFB2 Homo erectus (tall, lean athletic, pronounced brow, holding spear by fire)
    erectus_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="homo_erectus",
        target_height_m=1.74,
        macro_details={
            "gender": 0.95,
            "age": 0.48,
            "muscle": 0.78,
            "weight": 0.36,
            "proportions": 0.58,
            "height": 0.58,
            "race": {"african": 0.85, "asian": 0.10, "caucasian": 0.05},
        },
        morph_targets={
            # Archaic Homo erectus cranial morphology: heavy brow, sloping low forehead, projecting jaw
            "eyebrows-trans-forward": 0.85,
            "eyebrows-angle-down": 0.45,
            "forehead-trans-backward": 0.72,
            "forehead-scale-vert-decr": 0.55,
            "chin-prognathism-incr": 0.62,
            "chin-prominent-decr": 0.48,
            "head-back-scale-depth-incr": 0.58,
            "nose-flaring-incr": 0.52,
            "nose-base-down": 0.25,
        },
        skin_keyword="Middleage african male",
        hair_keyword="afro01",
        hair_tint_hex="#33261C",
        eyebrow_keyword="eyebrow003",
        eyebrow_tint_hex="#2E2219",
        eye_variant="low-poly",
        skin_grime_hex="#3D291C",
        skin_grime_amount=0.15,
        skin_roughness_range=(0.54, 0.78),
        # Natural grounded campfire contrapposto stance:
        # Facing -Y (viewer); left hand (+X, viewer's right) grips upright wooden hunting spear;
        # right hand (-X, viewer's left) reaches gently toward campfire warmth; head angled toward fire!
        pose_world_rotations={
            # Subtle alert torso twist toward campfire (-X) & forward poise
            "spine_01": [("X", 3.0), ("Z", -4.0)],
            "spine_02": [("X", 3.0), ("Z", -5.0)],
            "spine_03": [("X", 2.0), ("Z", -4.0)],
            "neck_01": [("X", 4.0), ("Z", -6.0)],
            "head": [("X", 5.0), ("Z", -8.0)],
            # Natural athletic stance (right leg slightly forward toward fire, left leg planted back)
            "thigh_r": [("X", -10.0), ("Y", 2.0), ("Z", -4.0)],
            "calf_r": [("X", 14.0)],
            "foot_r": [("X", -4.0)],
            "thigh_l": [("X", 8.0), ("Y", -2.0), ("Z", 5.0)],
            "calf_l": [("X", 10.0)],
            "foot_l": [("X", -18.0)],
            # Left arm (+X, viewer's right): held cleanly out to left side gripping vertical spear clear of face!
            "clavicle_l": [("Y", 3.0)],
            "upperarm_l": [("Y", 14.0), ("X", -14.0), ("Z", -8.0)],
            "lowerarm_l": [("X", -52.0), ("Z", 18.0)],
            "hand_l": [("Y", 26.0), ("Z", 10.0)],
            # Right arm (-X, viewer's left): natural relaxed athletic drape angled gently toward campfire!
            "clavicle_r": [("Y", -3.0)],
            "upperarm_r": [("Y", -35.0), ("X", -14.0), ("Z", -10.0)],
            "lowerarm_r": [("X", -22.0), ("Z", 8.0)],
            "hand_r": [("X", -6.0), ("Y", 10.0)],
        },
        finger_curl_r=0.35,
        finger_curl_l=0.92,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=512,
        spear_hand="l",
    )

    specimen = build_mpfb_hominin(
        spec=erectus_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-16.0,  # Turned subtly toward campfire on viewer's left (-X)
        with_paleolithic_gear=True,
        with_spear=True,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.005, foot_band_height=0.065)

    # 3. Tier 2: Campfire hearth (stones + charred logs + HDR glowing coals)
    _build_campfire(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 1 CC0: Smithsonian Acheulean Handaxe on knapping anvil stone
    _build_acheulean_handaxe(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 2: Stratified highland rock-shelter overhang + migration trail cairn
    _build_out_of_africa(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Subtle grounded habitat props
    _build_habitat_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_06_LIGHTING_THEME,
    }
