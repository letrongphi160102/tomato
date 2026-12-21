"""Stage 11 (`stage-11-digital`) — 21st-Century Connected & Space Age Diorama (Blender 5.3 PBR).

- `habitat_ground`: Sleek circular modern architectural plinth in brushed dark basalt & precision
  slate with chamfered `BEVEL` steps, a recessed concentric **emerald-green biophilic moss garden
  ring**, and hairline **luminous cyan optical-fiber trace channels** — PERMANENTLY deleting the
  broken legacy beige macaroni arch (`1024px` PBR + Emissive).
- `specimen_main` (21st-Century Modern Human — Female, `1.68m`, Tier 3 `MPFB2`):
  * Calm, upright stance gazing subtly upward toward the horizon; natural features & sleek `bob01`
    hair; dressed in a minimalist architectural light-slate tailored jacket over midnight-navy top,
    charcoal straight-leg trousers & modern shoes (`shoes03`) planted cleanly on the basalt plinth
    (`1024px` body + `1024px` gear).
- `hotspot_microchip`: Macro beveled dark silicon die seated on a glossy obsidian PCB pedestal,
  40 gleaming metallic 24k gold pins (`Metallic = 0.96`), and **luminous cyan HDR circuit veins
  (`Emission Strength = 2.8 > 1.5`)** triggering Selective Bloom (`1024px` PBR + Emissive).
- `hotspot_green_city` + child animation node **`anim_turbine_blades`**:
  * Cluster of curved white-glass biophilic eco-towers draped in vibrant **emerald-green vertical
    terrace gardens**, angled deep-blue rooftop solar arrays, warm glowing window bands, and a
    slender white wind turbine whose 3-blade rotor is exported as child mesh **`anim_turbine_blades`**
    with local origin `(0, 0, 0)` strictly at the rotor hub center (blades in Blender local `XZ` =
    glTF local `XY`, spinner facing Blender `-Y` = glTF `+Z`) for 0.000mm-wobble rotation!
- `hotspot_rocket_telescope` (**Tier 1 — NASA JWST Public Domain**):
  * `.museum-assets-raw/02-downloaded-cc0/stage-11-digital__hotspot_rocket_telescope.glb` cleaned
    of ALL stray detached `aft_flap*`/`flap_hinge*` bars on the left, consolidated from 46 legacy
    `m=0` Blinn materials into **4 gleaming metallic PBR materials** (18 hexagonal 24k Gold mirrors,
    5-layer Silver-Violet Kapton sunshield, Brushed Silver MLI, Matte Carbon frame), floating
    poised at `y ≈ 0.72m` for graceful `DioramaAnimator` orbital motion!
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
    import_cleaned_jwst_pbr,
    make_beveled_box,
    make_beveled_cylinder,
    make_pbr_emissive_hdr_material,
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
    assign_material,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_pbr_ice_glass_material,
    make_pbr_leather_fabric_material,
    make_pbr_metal_material,
    make_pbr_rock_material,
    place_object_xy,
    raycast_ground_object,
    recalculate_normals_outside,
    set_smooth_by_angle,
)
from wildlife_lib import sample_bezier

STAGE_ID = "stage-11-digital"
EXPECTED_HOTSPOTS = ["microchip", "green_city", "rocket_telescope"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
SPECIMEN_XY = (0.02, 0.02)
MICROCHIP_XY = (-0.68, -0.58)
GREEN_CITY_XY = (0.78, 0.28)
JWST_XYZ = (-0.72, 0.34, 0.72)

# Luminous Anthropocene Nocturne studio + cyber-cyan & biophilic-emerald accents matching `stages.ts`
STAGE_11_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#050C18",
    "skyHorizon": "#132B44",
    "skyNadir": "#060B12",
    "keyLightColor": "#DCEEFF",
    "keyLightEnergy": 420.0,
    "keyLightPos": (4.8, -4.4, 6.4),
    "rimLightColor": "#42DCFF",
    "rimLightEnergy": 280.0,
    "rimLightPos": (-4.6, 4.2, 4.6),
    "fillLightColor": "#86B8E6",
    "fillLightEnergy": 140.0,
    "fillLightPos": (-3.0, -3.8, 2.6),
    "extraPointLights": [
        {"pos": (MICROCHIP_XY[0], MICROCHIP_XY[1] - 0.12, 0.42), "energy": 52.0, "color": "#28E8FF", "radius": 0.14},
        {"pos": (GREEN_CITY_XY[0] - 0.18, GREEN_CITY_XY[1] - 0.24, 0.72), "energy": 28.0, "color": "#44EE9A", "radius": 0.22},
        {"pos": (JWST_XYZ[0] + 0.22, JWST_XYZ[1] - 0.46, JWST_XYZ[2] + 0.32), "energy": 64.0, "color": "#FFDD94", "radius": 0.24},
    ],
    "worldStrength": 0.92,
    "cameraPos": (0.04, -4.38, 1.66),
    "cameraTarget": (0.02, 0.0, 0.94),
    "cameraLensMm": 39.0,
}


def _build_modern_basalt_plinth(bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build sleek circular architectural basalt & brushed-slate plinth with moss garden ring & optical traces."""
    mat_basalt = make_pbr_rock_material(
        "Dig11_BrushedDarkBasalt",
        base_hex="#232A34",
        dark_hex="#11161D",
        highlight_hex="#3E4958",
        scale=14.0,
        roughness_range=(0.34, 0.56),
        bump_strength=0.22,
        coat_weight=0.28,
    )
    mat_slate_inner = make_pbr_rock_material(
        "Dig11_BrushedSlateDeck",
        base_hex="#2E3744",
        dark_hex="#181F28",
        highlight_hex="#4C5868",
        scale=18.0,
        roughness_range=(0.30, 0.48),
        bump_strength=0.16,
        coat_weight=0.35,
    )
    mat_moss = make_pbr_woven_cloth_material(
        "Dig11_BiophilicMossGarden",
        base_hex="#237D48",
        highlight_hex="#42B56E",
        dark_hex="#104224",
        weave_scale=52.0,
        roughness_range=(0.74, 0.94),
        bump_strength=0.46,
    )
    mat_trim_silver = make_pbr_metal_material(
        "Dig11_ArchitecturalTrim",
        base_hex="#9AA8B8",
        tarnish_hex="#4A5460",
        metallic=0.88,
        roughness_range=(0.24, 0.42),
    )
    mat_optical_cyan = make_pbr_emissive_hdr_material(
        "Dig11_OpticalFiberCyanHDR",
        base_hex="#3CE8FF",
        emissive_hex="#22DCFF",
        emission_strength=2.3,
        roughness=0.18,
    )

    parts: list[bpy.types.Object] = [
        # Stepped circular chamfered dark basalt outer architectural drum (radius = 1.44m, top at z = 0.18m)
        make_beveled_cylinder("dig_plinth_base", 1.38, 1.44, 0.09, segs=72, center=(0.0, 0.0, 0.045), bevel_width=0.014, mat=mat_basalt),
        make_beveled_cylinder("dig_plinth_upper", 1.43, 1.41, 0.09, segs=72, center=(0.0, 0.0, 0.135), bevel_width=0.012, mat=mat_basalt),
        # Brushed inner architectural slate court plate (z top = 0.184m)
        make_beveled_cylinder("dig_inner_deck", 1.04, 1.03, 0.014, segs=64, center=(0.0, 0.0, 0.178), bevel_width=0.004, mat=mat_slate_inner),
    ]

    # Concentric recessed emerald-green biophilic moss garden ring (`r = 1.07..1.24m`) with sleek aluminum trim borders!
    moss_segs = 72
    bm_moss = bmesh.new()
    inner_v, outer_v = [], []
    for s in range(moss_segs):
        ang = (2.0 * math.pi * s) / moss_segs
        ca, sa = math.cos(ang), math.sin(ang)
        mound = 0.006 * math.sin(ang * 14.0) + 0.004 * math.cos(ang * 23.0)
        inner_v.append(bm_moss.verts.new(Vector((ca * 1.06, sa * 1.06, 0.181 + mound))))
        outer_v.append(bm_moss.verts.new(Vector((ca * 1.24, sa * 1.24, 0.181 - mound * 0.5))))
    for s in range(moss_segs):
        sn = (s + 1) % moss_segs
        bm_moss.faces.new((inner_v[s], outer_v[s], outer_v[sn], inner_v[sn]))
    moss_ring = make_bmesh_obj("dig_moss_ring", bm_moss, mat=mat_moss, smooth_angle_deg=42.0)
    _select_only(moss_ring)
    sol = moss_ring.modifiers.new(name="MossThick", type="SOLIDIFY")
    sol.thickness = 0.014
    sol.offset = -1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    parts.append(moss_ring)

    # Organic miniature moss cushions dotting the green garden ring for tactile ecological depth
    for mi in range(18):
        ang = (2.0 * math.pi * mi) / 18.0 + 0.15
        r_m = 1.15 + 0.025 * math.sin(mi * 2.7)
        parts.append(
            make_faceted_rock(
                f"dig_moss_tuft_{mi}",
                radii=(0.062, 0.048, 0.024),
                center=(math.cos(ang) * r_m, math.sin(ang) * r_m, 0.184),
                rot_deg=(0.0, 0.0, math.degrees(ang)),
                seed=1110.0 + mi,
                cragginess=0.18,
                subdiv=2,
                flatten_bottom=True,
                mat=mat_moss,
            )
        )

    # Precision brushed metallic curb rings bordering the moss garden (`r = 1.05` and `r = 1.255`)
    for tag, rad in (("in", 1.05), ("out", 1.255)):
        pts = [Vector((math.cos((2.0 * math.pi * s) / 64.0) * rad, math.sin((2.0 * math.pi * s) / 64.0) * rad, 0.185)) for s in range(65)]
        parts.append(
            loft_anatomical_tube(
                f"dig_curb_ring_{tag}",
                points=pts,
                radii_x=[0.008] * 65,
                radii_z_top=[0.007] * 65,
                segs=8,
                cap_start=False,
                cap_end=False,
                mat=mat_trim_silver,
            )
        )

    # Crisp hairline luminous cyan optical-fiber ring (`r = 1.32m`) + 4 radial architectural circuit lines!
    opt_pts = [Vector((math.cos((2.0 * math.pi * s) / 64.0) * 1.32, math.sin((2.0 * math.pi * s) / 64.0) * 1.32, 0.183)) for s in range(65)]
    parts.append(
        loft_anatomical_tube(
            "dig_optical_ring",
            points=opt_pts,
            radii_x=[0.007] * 65,
            radii_z_top=[0.004] * 65,
            segs=8,
            cap_start=False,
            cap_end=False,
            mat=mat_optical_cyan,
        )
    )
    for deg in (20.0, 140.0, 222.0, 315.0):
        rad = math.radians(deg)
        p0 = Vector((math.cos(rad) * 0.28, math.sin(rad) * 0.28, 0.186))
        p1 = Vector((math.cos(rad) * 1.02, math.sin(rad) * 1.02, 0.186))
        parts.append(
            loft_anatomical_tube(
                f"dig_optical_spoke_{deg:.0f}",
                points=[p0, p1],
                radii_x=[0.006, 0.006],
                radii_z_top=[0.003, 0.003],
                segs=6,
                mat=mat_optical_cyan,
            )
        )

    ground = join_mesh_objects(parts, name="habitat_ground", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=ground,
            asset_key="habitat_ground",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.3,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="digital11-basalt-moss-optical-ground-v1",
        )
    return ground


def _build_modern_shoes_mat(cl_kw: str, cl_obj: bpy.types.Object) -> None:
    """Enhance MPFB2 rigged `female_casualsuit01` (sleek architectural jacket + dark trousers) & `shoes03`."""
    if "shoes" in cl_kw.lower():
        mat_shoe = make_pbr_leather_fabric_material(
            "Dig11_ModernMinimalistShoes",
            base_hex="#DCE2E8",
            worn_hex="#F2F6FA",
            crevice_hex="#7A8694",
            scale=36.0,
            roughness_range=(0.34, 0.56),
            bump_strength=0.14,
            sheen_weight=0.10,
        )
        assign_material(cl_obj, mat_shoe)
        return

    from pbr_lib import _new_material_tree, hex_to_linear_rgba

    src_mat = cl_obj.data.materials[0] if cl_obj.data.materials else None
    src_norm_img = None
    src_ao_img = None
    if src_mat and src_mat.node_tree:
        for n in src_mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image:
                low = n.image.name.lower()
                if "normal" in low:
                    src_norm_img = n.image
                elif "ao" in low:
                    src_ao_img = n.image

    mat, nt, bsdf, _out = _new_material_tree("Dig11_MinimalistContemporarySuitPBR")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.30

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep_g = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep_g.inputs["Vector"])

    weave = nt.nodes.new("ShaderNodeTexNoise")
    weave.noise_type = "FBM"
    weave.inputs["Scale"].default_value = 92.0
    weave.inputs["Detail"].default_value = 7.0
    nt.links.new(tc.outputs["Object"], weave.inputs["Vector"])

    # Gently puff lower trouser cuffs outward by 4.5mm so ankles/calves never poke through
    for v in cl_obj.data.vertices:
        if v.co.z < 0.42:
            v.co += v.normal * 0.0045
    cl_obj.data.update()

    # Refined minimalist 21st-century split: tailored charcoal trousers below shirt hemline (`Z_gen < 0.635`) +
    # crisp architectural ice-slate light top/jacket (`#CDD7E2`) above!
    z_split = nt.nodes.new("ShaderNodeMapRange")
    z_split.clamp = True
    z_split.inputs["From Min"].default_value = 0.625
    z_split.inputs["From Max"].default_value = 0.648
    nt.links.new(sep_g.outputs["Z"], z_split.inputs["Value"])

    mix_outfit = nt.nodes.new("ShaderNodeMix")
    mix_outfit.data_type = "RGBA"
    mix_outfit.inputs["A"].default_value = hex_to_linear_rgba("#242B36")
    mix_outfit.inputs["B"].default_value = hex_to_linear_rgba("#CDD7E2")
    nt.links.new(z_split.outputs["Result"], mix_outfit.inputs["Factor"])

    col_sock = mix_outfit.outputs["Result"]
    if src_ao_img is not None:
        tex_ao = nt.nodes.new("ShaderNodeTexImage")
        tex_ao.image = src_ao_img
        tex_ao.image.colorspace_settings.name = "Non-Color"
        nt.links.new(tc.outputs["UV"], tex_ao.inputs["Vector"])
        mix_ao = nt.nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = 0.55
        nt.links.new(col_sock, mix_ao.inputs["A"])
        nt.links.new(tex_ao.outputs["Color"], mix_ao.inputs["B"])
        col_sock = mix_ao.outputs["Result"]

    nt.links.new(col_sock, bsdf.inputs["Base Color"])

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["To Min"].default_value = 0.58
    r_map.inputs["To Max"].default_value = 0.80
    nt.links.new(weave.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    if src_norm_img is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = src_norm_img
        tex_n.image.colorspace_settings.name = "Non-Color"
        nt.links.new(tc.outputs["UV"], tex_n.inputs["Vector"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.80
        nt.links.new(tex_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    assign_material(cl_obj, mat)


def _build_modern_human_gear(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Minimalist 21st-century wristwatch accent cleanly aligned around left wrist."""
    lm = ctx["landmarks"]
    mat_watch_metal = make_pbr_metal_material(
        "Dig11_SmartWatchSilver",
        base_hex="#C8D4E0",
        tarnish_hex="#5A6674",
        metallic=0.92,
        roughness_range=(0.14, 0.28),
    )
    forearm_vec = (lm["hand_l"] - lm["lowerarm_l"]).normalized()
    wrist = lm["lowerarm_l"].lerp(lm["hand_l"], 0.86)
    p0 = wrist - forearm_vec * 0.011
    p1 = wrist + forearm_vec * 0.011
    return [
        loft_anatomical_tube(
            "dig11_smartwatch_band",
            points=[p0, p1],
            radii_x=[0.029, 0.029],
            radii_z_top=[0.026, 0.026],
            segs=14,
            mat=mat_watch_metal,
        )
    ]


def _build_microchip(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build `hotspot_microchip`: macro silicon die on glossy obsidian PCB, 40 metallic gold pins & HDR cyan circuit traces!"""
    mat_obsidian_pcb = make_pbr_metal_material(
        "Dig11_ObsidianPCB",
        base_hex="#131A24",
        tarnish_hex="#0A0E14",
        metallic=0.32,
        roughness_range=(0.14, 0.28),
        bump_strength=0.08,
        coat_weight=0.80,
    )
    mat_silicon_die = make_pbr_metal_material(
        "Dig11_SiliconDie",
        base_hex="#28384A",
        tarnish_hex="#121C28",
        metallic=0.78,
        roughness_range=(0.10, 0.22),
        bump_strength=0.10,
        coat_weight=0.85,
    )
    mat_gold_pins = make_pbr_metal_material(
        "Dig11_GoldContactPins",
        base_hex="#F4C444",
        tarnish_hex="#A47A1C",
        metallic=0.96,
        roughness_range=(0.12, 0.24),
        bump_strength=0.06,
    )
    mat_cyan_hdr = make_pbr_emissive_hdr_material(
        "Dig11_CyanCircuitHDR",
        base_hex="#4CF0FF",
        emissive_hex="#1CE2FF",
        emission_strength=2.9,
        roughness=0.14,
    )

    parts: list[bpy.types.Object] = [
        # Angled obsidian display stand pedestal + beveled dark PCB substrate
        make_beveled_box("chip_pedestal", (0.20, 0.16, 0.10), (0.0, 0.04, 0.05), bevel_width=0.010, mat=mat_obsidian_pcb),
        make_beveled_box("chip_pcb_board", (0.44, 0.44, 0.036), (0.0, 0.0, 0.145), bevel_width=0.008, mat=mat_obsidian_pcb),
        # Central beveled silicon processor carrier + glossy monocrystalline die core + gold frame!
        make_beveled_box("chip_gold_collar", (0.235, 0.235, 0.022), (0.0, 0.0, 0.172), bevel_width=0.004, mat=mat_gold_pins),
        make_beveled_box("chip_silicon_die", (0.205, 0.205, 0.028), (0.0, 0.0, 0.178), bevel_width=0.005, mat=mat_silicon_die),
        # Central glowing cyan AI neural-core ring + inner grid traces atop the silicon die!
        make_beveled_box("chip_core_glow_ring", (0.14, 0.14, 0.010), (0.0, 0.0, 0.193), bevel_width=0.002, mat=mat_cyan_hdr),
        make_beveled_box("chip_core_die_cap", (0.112, 0.112, 0.014), (0.0, 0.0, 0.195), bevel_width=0.003, mat=mat_silicon_die),
    ]

    # 40 sharp metallic 24k gold pins arrayed evenly around all 4 edges + glowing cyan circuit traces radiating outward!
    for side in (-1.0, 1.0):
        for k in range(-4, 5):
            off = k * 0.038
            # Gold lead pins along X and Y edges
            parts.append(make_beveled_box(f"chip_pin_x_{side}_{k}", (0.052, 0.013, 0.012), (side * 0.238, off, 0.144), bevel_width=0.002, mat=mat_gold_pins))
            parts.append(make_beveled_box(f"chip_pin_y_{side}_{k}", (0.013, 0.052, 0.012), (off, side * 0.238, 0.144), bevel_width=0.002, mat=mat_gold_pins))
            # Luminous HDR cyan circuit bus lines etched across the glossy obsidian PCB!
            if k % 2 == 0:
                parts.append(make_beveled_box(f"chip_trace_x_{side}_{k}", (0.105, 0.007, 0.006), (side * 0.165, off, 0.165), bevel_width=0.001, mat=mat_cyan_hdr))
                parts.append(make_beveled_box(f"chip_trace_y_{side}_{k}", (0.007, 0.105, 0.006), (off, side * 0.165, 0.165), bevel_width=0.001, mat=mat_cyan_hdr))

    # Diagonal corner gold vias & cyan node pads
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            parts.append(make_beveled_cylinder(f"chip_via_{sx}_{sy}", 0.016, 0.016, 0.010, segs=12, center=(sx * 0.175, sy * 0.175, 0.166), bevel_width=0.002, mat=mat_gold_pins))
            parts.append(make_beveled_cylinder(f"chip_node_{sx}_{sy}", 0.009, 0.009, 0.012, segs=10, center=(sx * 0.175, sy * 0.175, 0.168), bevel_width=0.001, mat=mat_cyan_hdr))

    # Tilt entire board gracefully toward camera (+34 deg X -> +Z normal leans forward toward -Y viewer!)
    board_assembly = join_mesh_objects(parts[1:], name="chip_tilted_board", mat=None)
    board_assembly.rotation_euler = Euler((math.radians(34.0), 0.0, 0.0), "XYZ")
    apply_all_transforms(board_assembly)
    chip = join_mesh_objects([parts[0], board_assembly], name="hotspot_microchip", mat=None)

    place_object_xy(
        chip,
        target_height=0.34,
        max_width=0.52,
        position=(MICROCHIP_XY[0], MICROCHIP_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 20.0),
    )
    raycast_ground_object(chip, ground_obj, sink=0.008)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=chip,
            asset_key="hotspot_microchip",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.9,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="digital11-microchip-gold-cyan-hdr-v2",
        )
    return chip


def _build_green_city_and_turbine(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Build `hotspot_green_city` (curved white-glass towers + emerald vertical gardens + solar panels) & child `anim_turbine_blades`."""
    mat_white_arch = make_pbr_rock_material(
        "Dig11_WhiteEcoConcrete",
        base_hex="#E4EBF0",
        dark_hex="#9AA8B4",
        highlight_hex="#FFFFFF",
        scale=16.0,
        roughness_range=(0.28, 0.48),
        bump_strength=0.14,
        coat_weight=0.35,
    )
    mat_glass = make_pbr_ice_glass_material(
        "Dig11_ArchitecturalGlass",
        base_hex="#8AD0EC",
        deep_hex="#2A6588",
        roughness_range=(0.08, 0.18),
        coat_weight=0.92,
        bump_strength=0.06,
    )
    mat_emerald_garden = make_pbr_woven_cloth_material(
        "Dig11_EmeraldVerticalGarden",
        base_hex="#1D8E4E",
        highlight_hex="#46CE7C",
        dark_hex="#0C4525",
        weave_scale=44.0,
        roughness_range=(0.62, 0.86),
        bump_strength=0.48,
    )
    mat_solar_blue = make_pbr_metal_material(
        "Dig11_SolarPhotovoltaic",
        base_hex="#143266",
        tarnish_hex="#091836",
        metallic=0.62,
        roughness_range=(0.12, 0.24),
        bump_strength=0.12,
        coat_weight=0.85,
    )
    mat_warm_window = make_pbr_emissive_hdr_material(
        "Dig11_EcoTowerWarmWindows",
        base_hex="#FFE2A4",
        emissive_hex="#FFC462",
        emission_strength=1.9,
        roughness=0.18,
    )
    mat_turbine_white = make_pbr_rock_material(
        "Dig11_WindTurbineWhite",
        base_hex="#EDF2F6",
        dark_hex="#B0BCC8",
        highlight_hex="#FFFFFF",
        scale=20.0,
        roughness_range=(0.22, 0.38),
        bump_strength=0.08,
        coat_weight=0.45,
    )
    mat_blade_tip = make_pbr_woven_cloth_material(
        "Dig11_TurbineEmeraldTip",
        base_hex="#26B87A",
        highlight_hex="#5CE8AA",
        dark_hex="#146E48",
        weave_scale=60.0,
        roughness_range=(0.30, 0.48),
    )

    city_parts: list[bpy.types.Object] = [
        # Terraced white eco-plaza podium base
        make_beveled_cylinder("gc_plaza_base", 0.40, 0.38, 0.055, segs=32, center=(-0.02, 0.02, 0.028), bevel_width=0.010, mat=mat_white_arch),
    ]

    # 3 Curved Biophilic White-Glass Eco-Towers wrapped with cantilevered emerald garden terraces!
    towers = [
        # (tag, cx, cy, r_x, r_y, height, floors)
        ("main", -0.10, 0.06, 0.145, 0.125, 0.68, 5),
        ("mid", 0.10, -0.04, 0.115, 0.105, 0.46, 4),
        ("low", -0.22, -0.10, 0.095, 0.088, 0.30, 3),
    ]
    for tag, tx, ty, rx, ry, th, floors in towers:
        # Curved glass core cylinder scaled softly into an organic architectural oval
        core = make_beveled_cylinder(f"gc_glass_{tag}", rx, rx * 0.88, th, segs=24, center=(tx, ty, 0.05 + th * 0.5), bevel_width=0.008, mat=mat_glass)
        for v in core.data.vertices:
            v.co.y = ty + (v.co.y - ty) * (ry / rx)
        core.data.update()
        city_parts.append(core)

        # Warm glowing interior architectural light bands + white cantilevered floor slabs + lush emerald planters!
        for fl in range(1, floors + 1):
            fz = 0.05 + (fl / float(floors)) * th
            t_f = fl / float(floors)
            r_fl = rx * (1.02 - 0.10 * t_f)
            # Warm luminous window ribbon peeking softly right under each cantilevered white slab
            win_ring = make_beveled_cylinder(f"gc_win_{tag}_{fl}", r_fl * 0.99, r_fl * 0.99, 0.018, segs=24, center=(tx, ty, fz - 0.030), bevel_width=0.002, mat=mat_warm_window)
            for v in win_ring.data.vertices:
                v.co.y = ty + (v.co.y - ty) * (ry / rx)
            win_ring.data.update()
            city_parts.append(win_ring)

            # Sleek white cantilevered concrete balcony slab
            slab = make_beveled_cylinder(f"gc_slab_{tag}_{fl}", r_fl * 1.12, r_fl * 1.10, 0.022, segs=24, center=(tx, ty, fz), bevel_width=0.005, mat=mat_white_arch)
            for v in slab.data.vertices:
                v.co.y = ty + (v.co.y - ty) * (ry / rx)
            slab.data.update()
            city_parts.append(slab)

            # Continuous sleek emerald-green biophilic vertical-garden planter ribbon wrapping each terrace!
            hedge_pts = [
                Vector((tx + math.cos((2.0 * math.pi * s) / 28.0) * (r_fl * 1.05), ty + math.sin((2.0 * math.pi * s) / 28.0) * (r_fl * (ry / rx) * 1.05), fz + 0.020))
                for s in range(29)
            ]
            city_parts.append(
                loft_anatomical_tube(
                    f"gc_hedge_{tag}_{fl}",
                    points=hedge_pts,
                    radii_x=[0.024 + 0.006 * math.sin(s * 1.9 + fl) for s in range(29)],
                    radii_z_top=[0.022 + 0.005 * math.cos(s * 2.3 + fl) for s in range(29)],
                    segs=10,
                    cap_start=False,
                    cap_end=False,
                    mat=mat_emerald_garden,
                )
            )
            # Accent lush miniature terrace canopy trees on front-facing setback corners
            if fl in (2, floors):
                for gi in range(2):
                    ang = math.radians(-125.0 + gi * 75.0 + fl * 18.0)
                    gx = tx + math.cos(ang) * (r_fl * 0.92)
                    gy = ty + math.sin(ang) * (r_fl * (ry / rx) * 0.92)
                    city_parts.append(
                        make_faceted_rock(
                            f"gc_tree_canopy_{tag}_{fl}_{gi}",
                            radii=(0.044, 0.040, 0.030),
                            center=(gx, gy, fz + 0.042),
                            seed=1140.0 + fl * 13.0 + gi * 5.0,
                            cragginess=0.14,
                            subdiv=2,
                            flatten_bottom=True,
                            mat=mat_emerald_garden,
                        )
                    )

    # Angled deep-blue Photovoltaic Solar Panel Arrays crowning the main & mid tower roofs!
    for si, (sx, sy, sz, sw, sd) in enumerate(((-0.10, 0.06, 0.765, 0.16, 0.12), (0.10, -0.04, 0.545, 0.13, 0.10))):
        city_parts.append(make_beveled_box(f"gc_solar_frame_{si}", (sw + 0.016, sd + 0.016, 0.012), (sx, sy, sz), rot_deg=(-26.0, 0.0, 0.0), bevel_width=0.003, mat=mat_white_arch))
        city_parts.append(make_beveled_box(f"gc_solar_cells_{si}", (sw, sd, 0.014), (sx, sy, sz + 0.004), rot_deg=(-26.0, 0.0, 0.0), bevel_width=0.002, mat=mat_solar_blue))

    # Slender White Wind Turbine Mast + Aerodynamic Nacelle (fixed on right side of eco-plaza with full 360° blade-tip clearance!)
    # Local coordinates before placing `hotspot_green_city`:
    TURB_X, TURB_Y = 0.295, -0.095
    TURB_HUB_Z = 0.905
    TURB_NOSE_Y = TURB_Y - 0.056  # Nacelle front nose faces straight along local -Y!
    city_parts.extend(
        [
            make_beveled_cylinder("gc_turbine_foot", 0.042, 0.028, 0.06, segs=16, center=(TURB_X, TURB_Y, 0.05), bevel_width=0.004, mat=mat_white_arch),
            make_beveled_cylinder("gc_turbine_mast", 0.024, 0.012, 0.86, segs=16, center=(TURB_X, TURB_Y, 0.48), bevel_width=0.002, mat=mat_turbine_white),
            make_beveled_cylinder("gc_turbine_nacelle", 0.022, 0.018, 0.105, segs=16, center=(TURB_X, TURB_Y - 0.005, TURB_HUB_Z), rot_deg=(90.0, 0.0, 0.0), bevel_width=0.005, mat=mat_turbine_white),
        ]
    )

    green_city = join_mesh_objects(city_parts, name="hotspot_green_city", mat=None)
    # Place `hotspot_green_city` cleanly and record exact uniform scale + world placement so we
    # compute the EXACT world hub position for child node `anim_turbine_blades`!
    apply_all_transforms(green_city)
    c_mins, c_maxs = green_city.bound_box[0], green_city.bound_box[6]
    # Use helper `place_object_xy` via a marker vector to track exact turbine hub transform!
    hub_marker = Vector((TURB_X, TURB_NOSE_Y, TURB_HUB_Z))
    raw_mins = Vector((min(v.co.x for v in green_city.data.vertices), min(v.co.y for v in green_city.data.vertices), min(v.co.z for v in green_city.data.vertices)))
    raw_maxs = Vector((max(v.co.x for v in green_city.data.vertices), max(v.co.y for v in green_city.data.vertices), max(v.co.z for v in green_city.data.vertices)))
    raw_size = raw_maxs - raw_mins
    raw_cx = (raw_mins.x + raw_maxs.x) * 0.5
    raw_cy = (raw_mins.y + raw_maxs.y) * 0.5
    raw_cz = raw_mins.z

    target_h = 1.04
    max_w = 0.86
    scale_gc = target_h / max(1e-5, raw_size.z)
    horiz_gc = max(raw_size.x, raw_size.y)
    if horiz_gc * scale_gc > max_w:
        scale_gc = max_w / horiz_gc

    rot_z_gc = 18.0
    rot_m_gc = Euler((0.0, 0.0, math.radians(rot_z_gc)), "XYZ").to_matrix()

    place_object_xy(
        green_city,
        target_height=target_h,
        max_width=max_w,
        position=(GREEN_CITY_XY[0], GREEN_CITY_XY[1], 0.18),
        rot_deg=(0.0, 0.0, rot_z_gc),
    )
    ground_z_gc = raycast_ground_object(green_city, ground_obj, sink=0.010)
    # Compute EXACT world position of turbine nose hub after grounding!
    hub_centered = Vector(((hub_marker.x - raw_cx) * scale_gc, (hub_marker.y - raw_cy) * scale_gc, (hub_marker.z - raw_cz) * scale_gc))
    hub_world = Vector((GREEN_CITY_XY[0], GREEN_CITY_XY[1], ground_z_gc)) + (rot_m_gc @ hub_centered)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=green_city,
            asset_key="hotspot_green_city",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=1.9,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="digital11-green-city-towers-v2",
        )

    # 2. Build child animation node `anim_turbine_blades` STRICTLY around local origin (0, 0, 0)!
    #    - Local XZ plane in Blender exports to glTF local XY plane!
    #    - Hub spinner points along local -Y in Blender -> exports to glTF local +Z (exact `rotor-spin` axis in `diorama-animator.ts`!)
    blade_parts: list[bpy.types.Object] = []
    # Sleek tapered hub nose cone centered at (0, 0, 0) pointing forward along -Y
    blade_parts.append(
        loft_anatomical_tube(
            "tb_hub_nose",
            points=[(0.0, 0.012, 0.0), (0.0, -0.010, 0.0), (0.0, -0.036, 0.0)],
            radii_x=[0.022 * scale_gc, 0.020 * scale_gc, 0.005 * scale_gc],
            radii_z_top=[0.022 * scale_gc, 0.020 * scale_gc, 0.005 * scale_gc],
            segs=14,
            subsurf_levels=1,
            mat=mat_turbine_white,
        )
    )

    blade_len = 0.245 * scale_gc
    for bi in range(3):
        ang = math.radians(90.0 + bi * 120.0)
        dx = math.cos(ang)
        dz = math.sin(ang)
        # Tapered aerodynamic blade radiating in local XZ plane from hub (0,0,0) outward!
        b_pts = [
            Vector((dx * blade_len * 0.05, 0.0, dz * blade_len * 0.05)),
            Vector((dx * blade_len * 0.22, -0.003, dz * blade_len * 0.22)),
            Vector((dx * blade_len * 0.58, -0.005, dz * blade_len * 0.58)),
            Vector((dx * blade_len * 0.86, -0.006, dz * blade_len * 0.86)),
        ]
        blade_parts.append(
            loft_anatomical_tube(
                f"tb_blade_{bi}",
                points=b_pts,
                radii_x=[0.009 * scale_gc, 0.020 * scale_gc, 0.015 * scale_gc, 0.009 * scale_gc],
                radii_z_top=[0.006 * scale_gc, 0.007 * scale_gc, 0.005 * scale_gc, 0.0035 * scale_gc],
                segs=10,
                mat=mat_turbine_white,
            )
        )
        # Signature emerald-green safety stripe at each blade tip!
        tip_pts = [
            Vector((dx * blade_len * 0.85, -0.006, dz * blade_len * 0.85)),
            Vector((dx * blade_len * 1.00, -0.006, dz * blade_len * 1.00)),
        ]
        blade_parts.append(
            loft_anatomical_tube(
                f"tb_blade_tip_{bi}",
                points=tip_pts,
                radii_x=[0.009 * scale_gc, 0.004 * scale_gc],
                radii_z_top=[0.0035 * scale_gc, 0.002 * scale_gc],
                segs=10,
                mat=mat_blade_tip,
            )
        )

    turbine_blades_geo = join_mesh_objects(blade_parts, name="turbine_blades_geo", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=turbine_blades_geo,
            asset_key="anim_turbine_blades",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=0.95,
            cache_salt="digital11-turbine-blades-3blade-v2",
        )

    # CRITICAL: Make `anim_turbine_blades` a meshless EMPTY pivot located strictly at `hub_world`
    # with nacelle yaw `rot_z_gc`, parented under `hotspot_green_city`, and parent `turbine_blades_geo`
    # beneath it at local (0,0,0)! Because `anim_turbine_blades` owns no mesh directly, `@gltf-transform`
    # `quantize()` / `meshopt()` can re-center `turbine_blades_geo` without EVER shifting the rotor
    # pivot translation of `anim_turbine_blades` — guaranteeing 0.000mm hub wobble in WebGL!
    turbine_pivot = bpy.data.objects.new("anim_turbine_blades", None)
    turbine_pivot.empty_display_type = "PLAIN_AXES"
    turbine_pivot.empty_display_size = 0.05
    bpy.context.collection.objects.link(turbine_pivot)
    turbine_pivot.location = hub_world
    turbine_pivot.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_gc)), "XYZ")
    turbine_pivot.parent = green_city
    turbine_pivot.matrix_parent_inverse = green_city.matrix_world.inverted()

    turbine_blades_geo.location = Vector((0.0, 0.0, 0.0))
    turbine_blades_geo.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    turbine_blades_geo.parent = turbine_pivot
    turbine_blades_geo.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()

    return green_city, turbine_pivot


def _build_digital_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build sleek illuminated architectural data bollards flanking the plinth edge (`habitat_props`)."""
    mat_dark_alu = make_pbr_metal_material(
        "Dig11_BollardAnodized",
        base_hex="#283240",
        tarnish_hex="#141A22",
        metallic=0.82,
        roughness_range=(0.24, 0.42),
    )
    mat_glow_green = make_pbr_emissive_hdr_material(
        "Dig11_BollardEmeraldHDR",
        base_hex="#4CF8B4",
        emissive_hex="#2CE89A",
        emission_strength=2.2,
        roughness=0.16,
    )

    parts: list[bpy.types.Object] = []
    for bi, (bx, by) in enumerate(((0.56, -0.78), (-0.08, 0.94))):
        post = make_beveled_cylinder(f"dig_bollard_{bi}", 0.026, 0.022, 0.14, segs=14, center=(bx, by, 0.25), bevel_width=0.004, mat=mat_dark_alu)
        ring = make_beveled_cylinder(f"dig_bollard_glow_{bi}", 0.025, 0.025, 0.020, segs=14, center=(bx, by, 0.295), bevel_width=0.002, mat=mat_glow_green)
        bol = join_mesh_objects([post, ring], name=f"dig_bol_{bi}", mat=None)
        raycast_ground_object(bol, ground_obj, sink=0.006)
        parts.append(bol)

    props = join_mesh_objects(parts, name="habitat_props", mat=None)
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=props,
            asset_key="habitat_props",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.2,
            force_rebake=force_rebake,
            normal_strength=0.95,
            cache_salt="digital11-bollards-v1",
        )
    return props


def build_stage_11_digital(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-11-digital` Connected & Space Age diorama (ZERO legacy macaroni arch!)."""
    # 1. Circular dark basalt & brushed-slate plinth with emerald moss ring & luminous cyan optical lines
    ground = _build_modern_basalt_plinth(bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 2. Tier 3 Hero: Female 21st-Century Modern Human (`1.68m`, calm horizon gaze, minimalist architectural attire)
    modern_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="modern_human_21c",
        target_height_m=1.68,
        macro_details={
            "gender": 0.06,
            "age": 0.30,
            "muscle": 0.38,
            "weight": 0.36,
            "proportions": 0.56,
            "height": 0.52,
            "race": {"asian": 0.80, "caucasian": 0.14, "african": 0.06},
        },
        morph_targets={
            "chin-prominent-incr": 0.15,
        },
        skin_keyword="Young asian female",
        hair_keyword="long01",
        hair_tint_hex="#1C1816",
        eyebrow_keyword="eyebrow002",
        eyebrow_tint_hex="#1A1614",
        eye_variant="low-poly",
        skin_grime_hex="#685042",
        skin_grime_amount=0.021,
        skin_roughness_range=(0.44, 0.66),
        # Serene upright 21st-century posture looking subtly upward toward space & horizon!
        pose_world_rotations={
            "spine_01": [("X", -1.0), ("Z", -2.0)],
            "spine_02": [("X", -1.0), ("Z", -2.0)],
            "spine_03": [("X", -1.0), ("Z", -1.0)],
            "neck_01": [("X", -5.0), ("Z", -3.0)],
            "head": [("X", -8.0), ("Z", -4.0)],
            # Natural calm balanced stance
            "thigh_r": [("X", -5.0), ("Y", 2.0), ("Z", -3.0)],
            "calf_r": [("X", 6.0)],
            "foot_r": [("X", -1.0)],
            "thigh_l": [("X", 4.0), ("Y", -2.0), ("Z", 3.0)],
            "calf_l": [("X", 5.0)],
            "foot_l": [("X", -9.0)],
            # Relaxed poised arms cleanly beside hips (MPFB2 A-pose + +-34° rests gracefully along thighs!)
            "clavicle_r": [("Y", -2.0)],
            "upperarm_r": [("Y", -34.0), ("X", -4.0), ("Z", -4.0)],
            "lowerarm_r": [("X", -10.0), ("Z", 3.0)],
            "hand_r": [("Y", -4.0)],
            "clavicle_l": [("Y", 2.0)],
            "upperarm_l": [("Y", 34.0), ("X", -5.0), ("Z", 4.0)],
            "lowerarm_l": [("X", -12.0), ("Z", -3.0)],
            "hand_l": [("Y", 4.0)],
        },
        finger_curl_r=0.22,
        finger_curl_l=0.22,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=1024,
        gear_cache_salt="modern21c-casualsuit-v5",
        clothes_keywords=("female_casualsuit01", "shoes03"),
        clothes_material_builder=_build_modern_shoes_mat,
        custom_gear_builder=_build_modern_human_gear,
    )

    specimen = build_mpfb_hominin(
        spec=modern_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-4.0,
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.005, foot_band_height=0.065)

    # 3. Tier 2: Macro obsidian silicon microchip + 40 metallic gold pins + HDR cyan circuits
    _build_microchip(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 2 + Animation Node: Biophilic green eco-towers + rooftop solar + wind turbine (`anim_turbine_blades`)
    _build_green_city_and_turbine(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 1 NASA Public Domain JWST: stray `aft_flap*` completely removed + 4 metallic PBR materials floating at y ≈ 0.72m!
    #    rot_deg=(14, -10, +26) => final Z = -90 + 26 = -64° swings all 18 gleaming 24k gold hexagonal mirrors 3/4 directly toward viewer!
    jwst_path = os.path.join(CC0_DIR, "stage-11-digital__hotspot_rocket_telescope.glb")
    import_cleaned_jwst_pbr(
        glb_path=jwst_path,
        node_name="hotspot_rocket_telescope",
        target_height=0.66,
        max_width=0.94,
        position=JWST_XYZ,
        rot_deg=(14.0, -10.0, 26.0),
        max_tris=20000,
    )

    # 6. Illuminated architectural edge bollards
    _build_digital_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_11_LIGHTING_THEME,
    }
