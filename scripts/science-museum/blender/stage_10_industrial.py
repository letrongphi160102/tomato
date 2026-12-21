"""Stage 10 (`stage-10-industrial`) — 19th-Century Industrial Revolution Diorama (Blender 5.3 PBR).

- `habitat_ground`: Damp 19th-century granite cobblestone courtyard (`Coat Weight` + wet puddle
  roughness contrast & mossy mortar crevices) with beveled narrow-gauge cast-iron rail tracks on
  weathered oak sleepers (`1024px`).
- `specimen_main` (19th-Century Industrial Engineer — Male, `1.74m`, Tier 3 `MPFB2`):
  * Neat parted hair (`short02`) & sculpted Victorian mustache, tailored charcoal wool waistcoat
    with gleaming brass buttons & pocket-watch chain over crisp white rolled-sleeve shirt, dark
    tailored trousers, polished leather boots (`shoes02`), gripping a rolled blue/cream mechanical
    blueprint scroll and polished brass precision calipers (`1024px` body + `1024px` gear).
- `hotspot_steam_engine`: Intricate Victorian stationary horizontal boiler steam engine featuring
  beveled riveted blackened cast-iron boiler, polished high-metallic brass pipes/domes/valves,
  spoked cast-iron flywheel, brass pressure gauge, and an **incandescent orange-red HDR coal
  firebox (`Emission Strength = 2.8 > 1.5`)** triggering Selective Bloom (`1024px` PBR + Emissive).
- `hotspot_smokestack`: Weathered soot-streaked Victorian red-brick factory workshop corner with
  arched iron-framed windows glowing warm amber HDR inside and a tall tapered brick chimney whose
  flue aligns horizontally with `hotspot_smokestack` center so `biome_10_steam_plumes` rises
  directly out of the smokestack mouth (`1024px` PBR + Emissive).
- `hotspot_press_and_light`: Blackened cast-iron steam printing press with brass rollers & neatly
  stacked printed newspapers beside an articulated polished-brass desk lamp with an **incandescent
  warm-gold HDR Edison tungsten filament bulb (`Emission Strength = 3.0`)** (`1024px` PBR + Emissive).
"""

from __future__ import annotations

import math
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from chapter3_lib import (
    make_beveled_box,
    make_beveled_cylinder,
    make_pbr_cobblestone_wet_material,
    make_pbr_emissive_hdr_material,
    make_pbr_victorian_brick_material,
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
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    assign_material,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_pbr_ember_charcoal_material,
    make_pbr_leather_fabric_material,
    make_pbr_metal_material,
    make_pbr_rock_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    recalculate_normals_outside,
    set_smooth_by_angle,
)
from wildlife_lib import sample_bezier

STAGE_ID = "stage-10-industrial"
EXPECTED_HOTSPOTS = ["steam_engine", "smokestack", "press_and_light"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
SPECIMEN_XY = (-0.06, -0.02)
STEAM_ENGINE_XY = (-0.70, -0.34)
SMOKESTACK_XY = (0.76, 0.56)
PRESS_LIGHT_XY = (0.74, -0.48)

# Overcast slate dusk + fiery furnace rim + warm Edison desk light matching `stages.ts`
STAGE_10_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#121418",
    "skyHorizon": "#3C3530",
    "skyNadir": "#110E0D",
    "keyLightColor": "#CBD4DE",
    "keyLightEnergy": 370.0,
    "keyLightPos": (4.8, -4.2, 6.2),
    "rimLightColor": "#FF7432",
    "rimLightEnergy": 280.0,
    "rimLightPos": (-4.4, 3.6, 3.6),
    "fillLightColor": "#9BA2AC",
    "fillLightEnergy": 120.0,
    "fillLightPos": (-3.0, -3.6, 2.5),
    "firePointColor": "#FF6820",
    "firePointEnergy": 110.0,
    "firePointPos": (STEAM_ENGINE_XY[0] + 0.14, STEAM_ENGINE_XY[1] - 0.14, 0.34),
    "addPosterFlame": False,
    "extraPointLights": [
        {"pos": (PRESS_LIGHT_XY[0] + 0.12, PRESS_LIGHT_XY[1] - 0.04, 0.56), "energy": 55.0, "color": "#FFBE5A", "radius": 0.08},
    ],
    "worldStrength": 0.86,
    "cameraPos": (0.04, -4.32, 1.66),
    "cameraTarget": (0.02, 0.0, 0.96),
    "cameraLensMm": 39.0,
}


def _sculpt_cobblestone_courtyard(mat: bpy.types.Material) -> bpy.types.Object:
    """Build beveled stone-curbed 19th-century damp granite cobblestone yard island."""
    rings = 24
    segs = 72
    radius = 1.44
    bm = bmesh.new()

    def yard_z(x: float, y: float, rn: float) -> float:
        edge_fade = max(0.0, 1.0 - (rn ** 4.0))
        crown = 0.012 * (1.0 - rn * rn) + 0.006 * math.sin(x * 4.5) * math.cos(y * 4.5)
        curb = -0.022 * (max(0.0, rn - 0.88) / 0.12) ** 1.5
        return 0.18 + edge_fade * crown + curb

    center_top = bm.verts.new(Vector((0.0, 0.0, yard_z(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            r = radius * rn * (1.0 + 0.012 * math.sin(ang * 4.0 + 1.0))
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, yard_z(x, y, rn)))))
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
    curb_u = [bm.verts.new(Vector((v.co.x * 1.018, v.co.y * 1.018, max(0.06, v.co.z * 0.78)))) for v in outer_top]
    curb_m = [bm.verts.new(Vector((v.co.x * 1.006, v.co.y * 1.006, max(0.02, v.co.z * 0.36)))) for v in outer_top]
    bot_ring = [bm.verts.new(Vector((v.co.x * 0.96, v.co.y * 0.96, 0.0))) for v in outer_top]

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((outer_top[s], curb_u[s], curb_u[sn], outer_top[sn]))
        bm.faces.new((curb_u[s], curb_m[s], curb_m[sn], curb_u[sn]))
        bm.faces.new((curb_m[s], bot_ring[s], bot_ring[sn], curb_m[sn]))

    center_bot = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_bot, bot_ring[sn], bot_ring[s]))

    obj = make_bmesh_obj("habitat_ground", bm, mat=mat, smooth_angle_deg=36.0)
    apply_all_transforms(obj)
    return obj


def _build_engineer_clothes_mat(cl_kw: str, cl_obj: bpy.types.Object) -> None:
    """Enhance MPFB2 rigged `male_worksuit01` (white shirt sleeves + charcoal waistcoat + dark trousers) & `shoes02` boots."""
    if "shoes" in cl_kw.lower():
        mat_boots = make_pbr_leather_fabric_material(
            "Ind_PolishedLeatherBoots",
            base_hex="#261810",
            worn_hex="#473022",
            crevice_hex="#0F0906",
            scale=28.0,
            roughness_range=(0.22, 0.40),
            bump_strength=0.18,
            sheen_weight=0.12,
        )
        assign_material(cl_obj, mat_boots)
        return

    # Preserve MakeHuman's sculpted normal/AO detail from `male_worksuit01` while shading
    # crisp Victorian attire zones: white rolled sleeves & collar + charcoal wool waistcoat + dark trousers!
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

    mat, nt, bsdf, _out = _new_material_tree("Ind_VictorianWorksuitPBR")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.35

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep_g = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep_g.inputs["Vector"])

    # Fine wool/cotton weave noise
    weave = nt.nodes.new("ShaderNodeTexNoise")
    weave.noise_type = "FBM"
    weave.inputs["Scale"].default_value = 85.0
    weave.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], weave.inputs["Vector"])

    # Zone A: Trousers (Z_gen < 0.56) -> Dark charcoal-navy wool (#1F2229) vs Upper body -> Charcoal waistcoat (#31353E)
    z_waist = nt.nodes.new("ShaderNodeMapRange")
    z_waist.clamp = True
    z_waist.inputs["From Min"].default_value = 0.55
    z_waist.inputs["From Max"].default_value = 0.58
    nt.links.new(sep_g.outputs["Z"], z_waist.inputs["Value"])

    mix_trouser_vest = nt.nodes.new("ShaderNodeMix")
    mix_trouser_vest.data_type = "RGBA"
    mix_trouser_vest.inputs["A"].default_value = hex_to_linear_rgba("#1E2128")
    mix_trouser_vest.inputs["B"].default_value = hex_to_linear_rgba("#363A44")
    nt.links.new(z_waist.outputs["Result"], mix_trouser_vest.inputs["Factor"])

    # Zone B: White cotton sleeves (`|X_gen - 0.5| > 0.24` & `Z_gen > 0.72`, strictly upper arms — never torso/hips!)
    #         + crisp white shirt collar (`Z_gen > 0.90`)
    dx = nt.nodes.new("ShaderNodeMath")
    dx.operation = "SUBTRACT"
    dx.inputs[1].default_value = 0.50
    nt.links.new(sep_g.outputs["X"], dx.inputs[0])

    abs_x = nt.nodes.new("ShaderNodeMath")
    abs_x.operation = "ABSOLUTE"
    nt.links.new(dx.outputs["Value"], abs_x.inputs[0])

    sleeve_mask = nt.nodes.new("ShaderNodeMapRange")
    sleeve_mask.clamp = True
    sleeve_mask.inputs["From Min"].default_value = 0.235
    sleeve_mask.inputs["From Max"].default_value = 0.275
    nt.links.new(abs_x.outputs["Value"], sleeve_mask.inputs["Value"])

    z_sleeve = nt.nodes.new("ShaderNodeMapRange")
    z_sleeve.clamp = True
    z_sleeve.inputs["From Min"].default_value = 0.71
    z_sleeve.inputs["From Max"].default_value = 0.75
    nt.links.new(sep_g.outputs["Z"], z_sleeve.inputs["Value"])

    sleeve_upper = nt.nodes.new("ShaderNodeMath")
    sleeve_upper.operation = "MULTIPLY"
    sleeve_upper.use_clamp = True
    nt.links.new(sleeve_mask.outputs["Result"], sleeve_upper.inputs[0])
    nt.links.new(z_sleeve.outputs["Result"], sleeve_upper.inputs[1])

    collar_mask = nt.nodes.new("ShaderNodeMapRange")
    collar_mask.clamp = True
    collar_mask.inputs["From Min"].default_value = 0.89
    collar_mask.inputs["From Max"].default_value = 0.93
    nt.links.new(sep_g.outputs["Z"], collar_mask.inputs["Value"])

    white_zone = nt.nodes.new("ShaderNodeMath")
    white_zone.operation = "MAXIMUM"
    white_zone.use_clamp = True
    nt.links.new(sleeve_upper.outputs["Value"], white_zone.inputs[0])
    nt.links.new(collar_mask.outputs["Result"], white_zone.inputs[1])

    mix_shirt = nt.nodes.new("ShaderNodeMix")
    mix_shirt.data_type = "RGBA"
    mix_shirt.inputs["B"].default_value = hex_to_linear_rgba("#EAE5DA")
    nt.links.new(mix_trouser_vest.outputs["Result"], mix_shirt.inputs["A"])
    nt.links.new(white_zone.outputs["Value"], mix_shirt.inputs["Factor"])

    col_sock = mix_shirt.outputs["Result"]
    if src_ao_img is not None:
        tex_ao = nt.nodes.new("ShaderNodeTexImage")
        tex_ao.image = src_ao_img
        tex_ao.image.colorspace_settings.name = "Non-Color"
        nt.links.new(tc.outputs["UV"], tex_ao.inputs["Vector"])
        mix_ao = nt.nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = 0.65
        nt.links.new(col_sock, mix_ao.inputs["A"])
        nt.links.new(tex_ao.outputs["Color"], mix_ao.inputs["B"])
        col_sock = mix_ao.outputs["Result"]

    nt.links.new(col_sock, bsdf.inputs["Base Color"])

    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["To Min"].default_value = 0.66
    r_map.inputs["To Max"].default_value = 0.88
    nt.links.new(weave.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    if src_norm_img is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = src_norm_img
        tex_n.image.colorspace_settings.name = "Non-Color"
        nt.links.new(tc.outputs["UV"], tex_n.inputs["Vector"])
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.85
        nt.links.new(tex_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    assign_material(cl_obj, mat)


def _build_victorian_engineer_gear(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Author Victorian mustache, 5 gleaming brass waistcoat buttons, pocket-watch chain, blueprint & brass calipers."""
    body = ctx["body_obj"]
    lm = ctx["landmarks"]

    mat_brass = make_pbr_metal_material(
        "Ind_EngineerBrass",
        base_hex="#E2B64C",
        tarnish_hex="#6D5220",
        metallic=0.95,
        roughness_range=(0.14, 0.30),
        bump_strength=0.10,
    )
    mat_blueprint_blue = make_pbr_woven_cloth_material(
        "Ind_BlueprintCyan",
        base_hex="#1F4E7A",
        highlight_hex="#3B79B0",
        dark_hex="#0F2A45",
        weave_scale=80.0,
        roughness_range=(0.56, 0.76),
    )
    mat_blueprint_paper = make_pbr_woven_cloth_material(
        "Ind_BlueprintPaper",
        base_hex="#EAE1CC",
        highlight_hex="#F8F2E2",
        dark_hex="#B5A88D",
        weave_scale=90.0,
        roughness_range=(0.66, 0.84),
    )
    mat_stache = make_pbr_woven_cloth_material(
        "Ind_VictorianMustache",
        base_hex="#2B1F17",
        highlight_hex="#4A3628",
        dark_hex="#140E0A",
        weave_scale=76.0,
        roughness_range=(0.74, 0.90),
    )

    parts: list[bpy.types.Object] = []
    pelvis = lm["pelvis"]
    neck = lm["neck"]
    head = lm["head"]
    cx, cy = pelvis.x, pelvis.y

    # 1. Refined 19th-century Victorian mustache positioned cleanly right under nose (NOT on chin!)
    lip_z = neck.z * 0.38 + head.z * 0.62 + 0.022
    ok_m, m_hit, _mn, _mf = body.ray_cast(Vector((head.x, head.y - 0.45, lip_z)), Vector((0.0, 1.0, 0.0)))
    m_pt = m_hit if ok_m else Vector((head.x, head.y - 0.095, lip_z))
    stache_pts = sample_bezier(
        [
            Vector((head.x - 0.036, m_pt.y + 0.014, m_pt.z - 0.007)),
            Vector((head.x - 0.015, m_pt.y - 0.006, m_pt.z + 0.002)),
            Vector((head.x, m_pt.y - 0.009, m_pt.z + 0.001)),
            Vector((head.x + 0.015, m_pt.y - 0.006, m_pt.z + 0.002)),
            Vector((head.x + 0.036, m_pt.y + 0.014, m_pt.z - 0.007)),
        ],
        steps=11,
    )
    parts.append(
        loft_anatomical_tube(
            "eng_victorian_mustache",
            points=stache_pts,
            radii_x=[0.0038 + 0.0055 * math.sin((k / 10.0) * math.pi) for k in range(11)],
            radii_z_top=[0.0045 + 0.0055 * math.sin((k / 10.0) * math.pi) for k in range(11)],
            segs=10,
            subsurf_levels=1,
            mat=mat_stache,
        )
    )

    # 2. Five Gleaming Brass Waistcoat Buttons + Curved Brass Pocket-Watch Fob Chain on front chest!
    z_top = neck.z - 0.14
    for bi in range(5):
        bz = z_top - bi * 0.064
        r_front = min(_sample_body_cross_section(body, (cx, cy), bz, -math.pi * 0.5, fallback_r=0.12), 0.16) + 0.045
        parts.append(
            make_beveled_cylinder(
                f"eng_brass_button_{bi}",
                r_bot=0.0095,
                r_top=0.0085,
                height=0.007,
                segs=12,
                center=(cx, cy - r_front, bz),
                rot_deg=(90.0, 0.0, 0.0),
                bevel_width=0.0015,
                mat=mat_brass,
            )
        )
    chain_z = pelvis.z + 0.105
    r_ch = min(_sample_body_cross_section(body, (cx, cy), chain_z, -math.pi * 0.5, fallback_r=0.12), 0.16) + 0.048
    chain_pts = sample_bezier(
        [
            Vector((cx, cy - r_ch, chain_z + 0.020)),
            Vector((cx + 0.055, cy - r_ch * 0.94, chain_z - 0.028)),
            Vector((cx + 0.115, cy - r_ch * 0.72, chain_z - 0.004)),
        ],
        steps=10,
    )
    parts.append(
        loft_anatomical_tube(
            "eng_brass_watch_chain",
            points=chain_pts,
            radii_x=[0.0045] * 10,
            radii_z_top=[0.0045] * 10,
            segs=8,
            mat=mat_brass,
        )
    )

    # 3. Rolled Mechanical Blueprint Scroll held cleanly in Left Hand (`hand_l`)!
    grip_l = lm["hand_l"].lerp(lm["middle_02_l"], 0.52)
    scroll_dir = Vector((0.20, -0.82, 0.52)).normalized()
    parts.append(
        loft_anatomical_tube(
            "eng_blueprint_scroll_outer",
            points=[grip_l - scroll_dir * 0.16, grip_l, grip_l + scroll_dir * 0.22],
            radii_x=[0.025, 0.023, 0.026],
            radii_z_top=[0.025, 0.023, 0.026],
            segs=16,
            mat=mat_blueprint_paper,
        )
    )
    parts.append(
        loft_anatomical_tube(
            "eng_blueprint_scroll_cyan",
            points=[grip_l - scroll_dir * 0.175, grip_l + scroll_dir * 0.235],
            radii_x=[0.019, 0.020],
            radii_z_top=[0.019, 0.020],
            segs=14,
            mat=mat_blueprint_blue,
        )
    )

    # 4. Gleaming Polished Brass Mechanical Calipers held cleanly in Right Hand (`hand_r`)!
    grip_r = lm["hand_r"].lerp(lm["middle_02_r"], 0.52)
    cal_pivot = grip_r + Vector((0.0, -0.02, 0.03))
    parts.append(
        make_beveled_cylinder(
            "eng_caliper_pivot",
            r_bot=0.018,
            r_top=0.018,
            height=0.012,
            segs=14,
            center=cal_pivot,
            rot_deg=(90.0, 0.0, 0.0),
            bevel_width=0.002,
            mat=mat_brass,
        )
    )
    for side in (-1.0, 1.0):
        leg_pts = sample_bezier(
            [
                cal_pivot,
                cal_pivot + Vector((side * 0.068, -0.065, -0.055)),
                cal_pivot + Vector((side * 0.058, -0.105, -0.145)),
                cal_pivot + Vector((side * 0.024, -0.115, -0.185)),
            ],
            steps=10,
        )
        parts.append(
            loft_anatomical_tube(
                f"eng_caliper_arm_{'r' if side > 0 else 'l'}",
                points=leg_pts,
                radii_x=[0.0075, 0.0070, 0.0065, 0.0062, 0.0058, 0.0055, 0.0050, 0.0044, 0.0036, 0.0022],
                radii_z_top=[0.0045] * 10,
                segs=8,
                mat=mat_brass,
            )
        )

    return parts


def _build_victorian_steam_engine(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_steam_engine`: riveted cast-iron boiler, polished brass pipes, spoked flywheel, pressure gauge & HDR firebox!"""
    mat_iron = make_pbr_metal_material(
        "Ind_CastIronBlack",
        base_hex="#262A30",
        tarnish_hex="#14161A",
        metallic=0.82,
        roughness_range=(0.36, 0.56),
        bump_strength=0.22,
    )
    mat_brass = make_pbr_metal_material(
        "Ind_PolishedBrass",
        base_hex="#E2B448",
        tarnish_hex="#7A5A1E",
        metallic=0.95,
        roughness_range=(0.14, 0.30),
        bump_strength=0.10,
    )
    mat_copper = make_pbr_metal_material(
        "Ind_BurnishedCopper",
        base_hex="#C96F44",
        tarnish_hex="#5E2D18",
        metallic=0.92,
        roughness_range=(0.20, 0.38),
        bump_strength=0.14,
    )
    mat_dial = make_pbr_woven_cloth_material(
        "Ind_GaugeWhiteDial",
        base_hex="#EFE9DC",
        highlight_hex="#FFFFFF",
        dark_hex="#B4AC9E",
        weave_scale=90.0,
        roughness_range=(0.22, 0.36),
        bump_strength=0.05,
    )
    mat_firebox_hdr = make_pbr_ember_charcoal_material(
        "Ind_FireboxGlowingCoals",
        char_hex="#180A06",
        ash_hex="#34140A",
        ember_mid_hex="#FF440A",
        ember_hot_hex="#FFCE42",
        emission_strength=2.9,
        scale=16.0,
    )
    mat_fire_core = make_pbr_emissive_hdr_material(
        "Ind_FireboxDoorHDR",
        base_hex="#FF6618",
        emissive_hex="#FF7A22",
        emission_strength=2.8,
        roughness=0.35,
    )

    parts: list[bpy.types.Object] = [
        # Heavy beveled cast-iron bedplate chassis
        make_beveled_box("se_bedplate", (0.68, 0.42, 0.055), (0.0, 0.0, 0.028), bevel_width=0.008, mat=mat_iron),
        # Twin arched cast-iron boiler cradle saddles
        make_beveled_box("se_saddle_l", (0.08, 0.24, 0.16), (-0.16, 0.04, 0.12), bevel_width=0.006, mat=mat_iron),
        make_beveled_box("se_saddle_r", (0.08, 0.24, 0.16), (0.14, 0.04, 0.12), bevel_width=0.006, mat=mat_iron),
        # Horizontal riveted blackened cast-iron steam boiler drum!
        make_beveled_cylinder("se_boiler_drum", 0.125, 0.125, 0.46, segs=28, center=(-0.01, 0.04, 0.265), rot_deg=(0.0, 90.0, 0.0), bevel_width=0.008, mat=mat_iron),
        # Heavy square riveted firebox casing under right end of boiler facing front!
        make_beveled_box("se_firebox_body", (0.22, 0.26, 0.25), (0.18, 0.04, 0.165), bevel_width=0.010, mat=mat_iron),
        # Firebox brass doorframe + incandescent orange-red HDR furnace coal opening (`emissive > 1.5`!)
        make_beveled_box("se_firebox_frame", (0.12, 0.028, 0.11), (0.18, -0.095, 0.135), bevel_width=0.004, mat=mat_brass),
        make_beveled_box("se_firebox_glow", (0.092, 0.024, 0.082), (0.18, -0.098, 0.135), bevel_width=0.003, mat=mat_fire_core),
        # Cast-iron smokebox exhaust funnel on boiler left end
        make_beveled_cylinder("se_funnel", 0.042, 0.052, 0.24, segs=20, center=(-0.18, 0.04, 0.47), bevel_width=0.004, mat=mat_iron),
        make_beveled_cylinder("se_funnel_crown", 0.058, 0.056, 0.028, segs=20, center=(-0.18, 0.04, 0.59), bevel_width=0.004, mat=mat_brass),
        # Gleaming polished brass steam dome + safety whistle valve atop boiler!
        make_beveled_cylinder("se_brass_dome", 0.068, 0.058, 0.11, segs=24, center=(0.01, 0.04, 0.425), bevel_width=0.006, mat=mat_brass),
        make_beveled_cylinder("se_whistle", 0.014, 0.014, 0.09, segs=14, center=(0.01, 0.04, 0.51), bevel_width=0.002, mat=mat_brass),
        # Brass horizontal piston cylinder mounted on front deck
        make_beveled_cylinder("se_piston_cyl", 0.052, 0.052, 0.18, segs=20, center=(0.01, -0.125, 0.125), rot_deg=(0.0, 90.0, 0.0), bevel_width=0.005, mat=mat_brass),
        # Steel piston rod + brass connecting crank
        make_beveled_cylinder("se_piston_rod", 0.011, 0.011, 0.22, segs=12, center=(-0.13, -0.125, 0.125), rot_deg=(0.0, 90.0, 0.0), bevel_width=0.001, mat=mat_copper),
        # Circular Brass Pressure Gauge perched cleanly facing viewer!
        make_beveled_cylinder("se_gauge_body", 0.044, 0.044, 0.024, segs=20, center=(-0.08, -0.085, 0.365), rot_deg=(90.0, 0.0, 0.0), bevel_width=0.003, mat=mat_brass),
        make_beveled_cylinder("se_gauge_dial", 0.036, 0.036, 0.008, segs=20, center=(-0.08, -0.098, 0.365), rot_deg=(90.0, 0.0, 0.0), bevel_width=0.001, mat=mat_dial),
        make_beveled_box("se_gauge_needle", (0.004, 0.004, 0.032), (-0.076, -0.104, 0.372), rot_deg=(0.0, -32.0, 0.0), bevel_width=0.001, mat=mat_iron),
    ]

    # Boiler decorative brass bands + 24 visible 3D riveted studs along bands!
    for bx in (-0.11, 0.04):
        parts.append(
            make_beveled_cylinder(
                f"se_brass_band_{bx:.2f}",
                r_bot=0.131,
                r_top=0.131,
                height=0.022,
                segs=24,
                center=(bx, 0.04, 0.265),
                rot_deg=(0.0, 90.0, 0.0),
                bevel_width=0.002,
                mat=mat_brass,
            )
        )
        for ri in range(12):
            ang = (2.0 * math.pi * ri) / 12.0
            parts.append(
                make_beveled_cylinder(
                    f"se_rivet_{bx:.2f}_{ri}",
                    r_bot=0.006,
                    r_top=0.005,
                    height=0.008,
                    segs=8,
                    center=(bx, 0.04 + math.cos(ang) * 0.133, 0.265 + math.sin(ang) * 0.133),
                    rot_deg=(math.degrees(ang) + 90.0, 0.0, 0.0),
                    bevel_width=0.001,
                    mat=mat_brass,
                )
            )

    # Sweeping curved copper/brass steam delivery pipe from steam dome -> front brass cylinder!
    pipe_pts = sample_bezier(
        [
            (0.01, 0.04, 0.44),
            (0.06, -0.06, 0.44),
            (0.09, -0.13, 0.30),
            (0.04, -0.125, 0.175),
        ],
        steps=14,
    )
    parts.append(
        loft_anatomical_tube(
            "se_curved_brass_pipe",
            points=pipe_pts,
            radii_x=[0.016] * 14,
            radii_z_top=[0.016] * 14,
            segs=14,
            mat=mat_copper,
        )
    )

    # Iconic 6-Spoke Victorian Flywheel (cast-iron spokes + gleaming polished brass outer rim!)
    fw_cx, fw_cy, fw_cz = -0.235, -0.135, 0.185
    fw_r = 0.145
    ring_pts = [Vector((fw_cx + math.cos((2.0 * math.pi * s) / 28.0) * fw_r, fw_cy, fw_cz + math.sin((2.0 * math.pi * s) / 28.0) * fw_r)) for s in range(29)]
    parts.append(
        loft_anatomical_tube(
            "se_flywheel_rim",
            points=ring_pts,
            radii_x=[0.020] * 29,
            radii_z_top=[0.022] * 29,
            segs=12,
            cap_start=False,
            cap_end=False,
            mat=mat_brass,
        )
    )
    parts.append(make_beveled_cylinder("se_flywheel_hub", 0.034, 0.034, 0.065, segs=16, center=(fw_cx, fw_cy, fw_cz), rot_deg=(90.0, 0.0, 0.0), bevel_width=0.003, mat=mat_iron))
    for sp in range(6):
        ang = sp * 30.0
        parts.append(make_beveled_cylinder(f"se_flywheel_spoke_{sp}", 0.009, 0.009, fw_r * 1.92, segs=10, center=(fw_cx, fw_cy, fw_cz), rot_deg=(0.0, ang, 0.0), bevel_width=0.001, mat=mat_iron))

    # Glowing hot coal heap spilled in front of furnace door!
    parts.append(
        make_faceted_rock(
            "se_hot_coal_pile",
            radii=(0.095, 0.072, 0.036),
            center=(0.18, -0.165, 0.048),
            seed=1011.0,
            cragginess=0.28,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_firebox_hdr,
        )
    )

    engine = join_mesh_objects(parts, name="hotspot_steam_engine", mat=None)
    place_object_xy(
        engine,
        target_height=0.68,
        max_width=0.80,
        position=(STEAM_ENGINE_XY[0], STEAM_ENGINE_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -24.0),
    )
    raycast_ground_object(engine, ground_obj, sink=0.010)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=engine,
            asset_key="hotspot_steam_engine",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.9,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="victorian-steam-engine-brass-hdr-v1",
        )
    return engine


def _build_factory_smokestack(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_smokestack`: soot-streaked red-brick Victorian factory corner, warm glowing arched windows & centered tapered chimney!"""
    mat_brick = make_pbr_victorian_brick_material("Ind_FactorySootyBrick")
    mat_stone_trim = make_pbr_rock_material(
        "Ind_FactoryStoneTrim",
        base_hex="#5A554E",
        dark_hex="#23201D",
        highlight_hex="#8A8278",
        scale=12.0,
    )
    mat_iron_frame = make_pbr_metal_material(
        "Ind_WindowIronMullions",
        base_hex="#202328",
        tarnish_hex="#0F1114",
        metallic=0.80,
        roughness_range=(0.40, 0.62),
    )
    mat_slate_roof = make_pbr_rock_material(
        "Ind_FactorySlateRoof",
        base_hex="#2C323B",
        dark_hex="#13161B",
        highlight_hex="#4D5664",
        scale=14.0,
    )
    mat_warm_window = make_pbr_emissive_hdr_material(
        "Ind_FactoryWarmWindowHDR",
        base_hex="#FFD584",
        emissive_hex="#FFAA38",
        emission_strength=2.2,
        roughness=0.18,
    )

    parts: list[bpy.types.Object] = [
        # Main red-brick Victorian factory workshop corner hall
        make_beveled_box("fac_base_plinth", (0.64, 0.44, 0.06), (0.0, 0.0, 0.03), bevel_width=0.008, mat=mat_stone_trim),
        make_beveled_box("fac_brick_hall", (0.60, 0.40, 0.40), (0.0, 0.0, 0.26), bevel_width=0.012, mat=mat_brick),
        make_beveled_box("fac_cornice", (0.63, 0.43, 0.045), (0.0, 0.0, 0.475), bevel_width=0.008, mat=mat_stone_trim),
        # Sawtooth industrial slate roof ridges
        make_beveled_box("fac_roof_front", (0.60, 0.21, 0.10), (0.0, -0.09, 0.535), rot_deg=(20.0, 0.0, 0.0), bevel_width=0.008, mat=mat_slate_roof),
        make_beveled_box("fac_roof_back", (0.60, 0.21, 0.10), (0.0, 0.09, 0.535), rot_deg=(20.0, 0.0, 0.0), bevel_width=0.008, mat=mat_slate_roof),
        # Tall tapered red-brick smokestack positioned at horizontal center (0.0, 0.02) so
        # `biome_10_steam_plumes` (anchored at stack.center X/Z & maxY) rises straight out of the flue!
        make_beveled_box("fac_stack_pedestal", (0.20, 0.20, 0.34), (0.0, 0.02, 0.19), bevel_width=0.010, mat=mat_brick),
        make_beveled_cylinder("fac_stack_shaft", 0.088, 0.056, 0.96, segs=12, center=(0.0, 0.02, 0.78), bevel_width=0.006, mat=mat_brick),
        # Beveled sandstone chimney crown corbel ring + soot-blackened flue cap
        make_beveled_cylinder("fac_stack_crown", 0.068, 0.076, 0.052, segs=12, center=(0.0, 0.02, 1.24), bevel_width=0.006, mat=mat_stone_trim),
        make_beveled_cylinder("fac_stack_lip", 0.056, 0.054, 0.032, segs=12, center=(0.0, 0.02, 1.28), bevel_width=0.004, mat=mat_iron_frame),
        # Secondary shorter furnace vent stack tucked beside rear corner for authentic factory silhouette
        make_beveled_cylinder("fac_stack_aux", 0.048, 0.034, 0.46, segs=10, center=(0.22, 0.12, 0.68), bevel_width=0.004, mat=mat_brick),
    ]

    # 3 Tall Arched Victorian Cast-Iron Factory Windows glowing warm amber inside along front facade (-Y)!
    for wi, wx in enumerate((-0.19, 0.0, 0.19)):
        # Recessed warm HDR window glass + arched upper lintel
        parts.append(make_beveled_box(f"fac_win_glow_{wi}", (0.11, 0.022, 0.20), (wx, -0.198, 0.26), bevel_width=0.002, mat=mat_warm_window))
        parts.append(
            make_beveled_cylinder(
                f"fac_win_arch_glow_{wi}",
                r_bot=0.055,
                r_top=0.055,
                height=0.022,
                segs=14,
                center=(wx, -0.198, 0.36),
                rot_deg=(90.0, 0.0, 0.0),
                bevel_width=0.002,
                mat=mat_warm_window,
            )
        )
        # Cast-iron window sill & crisp mullion grid bars across the glowing glass!
        parts.append(make_beveled_box(f"fac_win_sill_{wi}", (0.135, 0.042, 0.024), (wx, -0.205, 0.155), bevel_width=0.003, mat=mat_stone_trim))
        parts.append(make_beveled_box(f"fac_win_vbar_{wi}", (0.010, 0.028, 0.24), (wx, -0.202, 0.285), bevel_width=0.001, mat=mat_iron_frame))
        for hz in (0.23, 0.31):
            parts.append(make_beveled_box(f"fac_win_hbar_{wi}_{hz:.2f}", (0.115, 0.028, 0.010), (wx, -0.202, hz), bevel_width=0.001, mat=mat_iron_frame))

    factory = join_mesh_objects(parts, name="hotspot_smokestack", mat=None)
    place_object_xy(
        factory,
        target_height=1.34,
        max_width=0.78,
        position=(SMOKESTACK_XY[0], SMOKESTACK_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 24.0),
    )
    raycast_ground_object(factory, ground_obj, sink=0.014)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=factory,
            asset_key="hotspot_smokestack",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.2,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="victorian-brick-factory-smokestack-v1",
        )
    return factory


def _build_press_and_edison_light(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build `hotspot_press_and_light`: cast-iron printing press + newspapers beside brass Edison filament desk lamp!"""
    mat_iron = make_pbr_metal_material(
        "Ind_PressCastIron",
        base_hex="#24272C",
        tarnish_hex="#121417",
        metallic=0.84,
        roughness_range=(0.34, 0.54),
    )
    mat_brass = make_pbr_metal_material(
        "Ind_LampPolishedBrass",
        base_hex="#E4B84C",
        tarnish_hex="#7A5B1F",
        metallic=0.95,
        roughness_range=(0.14, 0.30),
    )
    mat_oak = make_pbr_wood_material(
        "Ind_PressOakTable",
        bark_hex="#4E321D",
        core_hex="#7A5232",
        charred_ratio=0.02,
        scale=16.0,
    )
    mat_newsprint = make_pbr_woven_cloth_material(
        "Ind_PrintedNewspapers",
        base_hex="#E8E1CF",
        highlight_hex="#F7F3E6",
        dark_hex="#9A9385",
        weave_scale=95.0,
        roughness_range=(0.70, 0.88),
        bump_strength=0.14,
    )
    mat_ink = make_pbr_rock_material(
        "Ind_NewsprintInkBands",
        base_hex="#232426",
        dark_hex="#101112",
        highlight_hex="#3A3C40",
        scale=30.0,
    )
    mat_edison_hdr = make_pbr_emissive_hdr_material(
        "Ind_EdisonFilamentHDR",
        base_hex="#FFF0B8",
        emissive_hex="#FFBA42",
        emission_strength=3.0,
        roughness=0.12,
    )

    parts: list[bpy.types.Object] = [
        # 1. Victorian Blackened Cast-Iron Steam Printing Press (left side)
        make_beveled_box("pr_base", (0.34, 0.26, 0.055), (-0.12, 0.0, 0.028), bevel_width=0.008, mat=mat_iron),
        make_beveled_box("pr_frame_l", (0.042, 0.20, 0.36), (-0.25, 0.0, 0.22), bevel_width=0.006, mat=mat_iron),
        make_beveled_box("pr_frame_r", (0.042, 0.20, 0.36), (0.01, 0.0, 0.22), bevel_width=0.006, mat=mat_iron),
        make_beveled_box("pr_arch_crown", (0.32, 0.14, 0.065), (-0.12, 0.0, 0.405), bevel_width=0.008, mat=mat_iron),
        # Polished brass impression & ink rollers spinning horizontally between iron standards!
        make_beveled_cylinder("pr_roller_main", 0.048, 0.048, 0.24, segs=20, center=(-0.12, 0.0, 0.22), rot_deg=(0.0, 90.0, 0.0), bevel_width=0.004, mat=mat_brass),
        make_beveled_cylinder("pr_roller_ink", 0.026, 0.026, 0.24, segs=16, center=(-0.12, -0.055, 0.31), rot_deg=(0.0, 90.0, 0.0), bevel_width=0.003, mat=mat_iron),
        # Brass pressure screw & side drive flywheel
        make_beveled_cylinder("pr_screw", 0.016, 0.016, 0.16, segs=14, center=(-0.12, 0.0, 0.44), bevel_width=0.002, mat=mat_brass),
        make_beveled_cylinder("pr_wheel", 0.095, 0.095, 0.024, segs=20, center=(-0.285, 0.0, 0.22), rot_deg=(0.0, 90.0, 0.0), bevel_width=0.003, mat=mat_brass),
        # Paper feed tray + crisp stack of printed newspapers emerging cleanly on front!
        make_beveled_box("pr_feed_tray", (0.22, 0.18, 0.018), (-0.12, -0.14, 0.14), rot_deg=(12.0, 0.0, 0.0), bevel_width=0.003, mat=mat_oak),
        make_beveled_box("pr_news_stack", (0.18, 0.13, 0.065), (-0.12, -0.165, 0.088), rot_deg=(0.0, 0.0, 6.0), bevel_width=0.004, mat=mat_newsprint),
        # Crisp dark ink header & column strips printed visibly on top newspaper sheet!
        make_beveled_box("pr_news_head", (0.145, 0.018, 0.004), (-0.12, -0.135, 0.122), rot_deg=(0.0, 0.0, 6.0), bevel_width=0.001, mat=mat_ink),
        make_beveled_box("pr_news_col1", (0.062, 0.055, 0.004), (-0.155, -0.180, 0.122), rot_deg=(0.0, 0.0, 6.0), bevel_width=0.001, mat=mat_ink),
        make_beveled_box("pr_news_col2", (0.062, 0.055, 0.004), (-0.082, -0.188, 0.122), rot_deg=(0.0, 0.0, 6.0), bevel_width=0.001, mat=mat_ink),

        # 2. Polished Brass Victorian Desk Lamp with Glowing HDR Edison Filament Bulb (right side)!
        make_beveled_box("ed_oak_pedestal", (0.20, 0.20, 0.11), (0.20, -0.02, 0.055), bevel_width=0.006, mat=mat_oak),
        make_beveled_cylinder("ed_lamp_base", 0.072, 0.052, 0.042, segs=22, center=(0.20, -0.02, 0.13), bevel_width=0.004, mat=mat_brass),
        make_beveled_cylinder("ed_lamp_stem", 0.014, 0.012, 0.24, segs=14, center=(0.20, 0.02, 0.26), bevel_width=0.002, mat=mat_brass),
        # Brass screw socket collar cradling the glowing Edison bulb!
        make_beveled_cylinder("ed_bulb_socket", 0.028, 0.024, 0.048, segs=18, center=(0.20, -0.055, 0.345), bevel_width=0.003, mat=mat_brass),
    ]

    # Graceful curved brass gooseneck lamp arm arching over to the Edison bulb socket
    neck_pts = sample_bezier([(0.20, 0.02, 0.37), (0.20, 0.02, 0.44), (0.20, -0.055, 0.44), (0.20, -0.055, 0.37)], steps=12)
    parts.append(
        loft_anatomical_tube(
            "ed_gooseneck_arm",
            points=neck_pts,
            radii_x=[0.011] * 12,
            radii_z_top=[0.011] * 12,
            segs=12,
            mat=mat_brass,
        )
    )

    # Classic pear-shaped glowing warm-gold HDR Edison incandescent filament bulb!
    bulb_pts = [
        (0.20, -0.055, 0.322),
        (0.20, -0.055, 0.295),
        (0.20, -0.055, 0.258),
        (0.20, -0.055, 0.228),
        (0.20, -0.055, 0.214),
    ]
    bulb_r = [0.020, 0.036, 0.046, 0.034, 0.012]
    parts.append(
        loft_anatomical_tube(
            "ed_bulb_hdr_globe",
            points=bulb_pts,
            radii_x=bulb_r,
            radii_z_top=bulb_r,
            segs=18,
            subsurf_levels=1,
            mat=mat_edison_hdr,
        )
    )

    # Decorative curved open brass wire cage guards cradling the glowing Edison bulb!
    for ci in range(4):
        ang = math.radians(45.0 + ci * 90.0)
        ca, sa = math.cos(ang), math.sin(ang)
        guard_pts = sample_bezier(
            [
                (0.20 + ca * 0.024, -0.055 + sa * 0.024, 0.330),
                (0.20 + ca * 0.056, -0.055 + sa * 0.056, 0.265),
                (0.20 + ca * 0.012, -0.055 + sa * 0.012, 0.202),
            ],
            steps=9,
        )
        parts.append(
            loft_anatomical_tube(
                f"ed_bulb_cage_{ci}",
                points=guard_pts,
                radii_x=[0.0032] * 9,
                radii_z_top=[0.0032] * 9,
                segs=8,
                mat=mat_brass,
            )
        )

    press_light = join_mesh_objects(parts, name="hotspot_press_and_light", mat=None)
    place_object_xy(
        press_light,
        target_height=0.56,
        max_width=0.66,
        position=(PRESS_LIGHT_XY[0], PRESS_LIGHT_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -22.0),
    )
    raycast_ground_object(press_light, ground_obj, sink=0.010)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=press_light,
            asset_key="hotspot_press_and_light",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=3.0,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="victorian-press-edison-hdr-v1",
        )
    return press_light


def _build_rail_tracks_and_props(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build beveled narrow-gauge cast-iron railway rails & weathered oak sleepers across courtyard (`habitat_props`)."""
    mat_rail_iron = make_pbr_metal_material(
        "Ind_RailSteelIron",
        base_hex="#5A5F68",
        tarnish_hex="#2B2520",
        metallic=0.88,
        roughness_range=(0.24, 0.48),
    )
    mat_sleeper_wood = make_pbr_wood_material(
        "Ind_RailOakSleepers",
        bark_hex="#3A281B",
        core_hex="#5A402C",
        charred_ratio=0.22,
        scale=16.0,
    )

    parts: list[bpy.types.Object] = []
    # Narrow-gauge cast-iron industrial rail strip sweeping across front-center courtyard (-Y)
    track_dir = Vector((0.88, -0.47, 0.0)).normalized()
    track_perp = Vector((-track_dir.y, track_dir.x, 0.0))
    track_center = Vector((-0.24, -0.78, 0.19))
    yaw_deg = math.degrees(math.atan2(track_dir.y, track_dir.x))

    # 9 beveled weathered oak sleepers recessed cleanly into the wet cobblestones
    for si in range(9):
        off = -0.60 + si * 0.15
        p = track_center + track_dir * off
        sl = make_beveled_box(
            f"rail_sleeper_{si}",
            (0.052, 0.30, 0.022),
            (p.x, p.y, 0.19),
            rot_deg=(0.0, 0.0, yaw_deg),
            bevel_width=0.003,
            mat=mat_sleeper_wood,
        )
        raycast_ground_object(sl, ground_obj, sink=0.008)
        parts.append(sl)

    # Twin gleaming beveled cast-iron rails running atop the sleepers
    for ri, side in enumerate((-0.105, 0.105)):
        rp = track_center + track_perp * side
        rail = make_beveled_box(
            f"cast_iron_rail_{ri}",
            (1.36, 0.022, 0.026),
            (rp.x, rp.y, 0.21),
            rot_deg=(0.0, 0.0, yaw_deg),
            bevel_width=0.003,
            mat=mat_rail_iron,
        )
        raycast_ground_object(rail, ground_obj, sink=-0.008)
        parts.append(rail)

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
            cache_salt="industrial-rail-tracks-v1",
        )
    return props


def build_stage_10_industrial(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-10-industrial` 19th-Century Industrial Revolution diorama."""
    # 1. Damp 19th-century granite cobblestone courtyard (`Coat Weight` wet sheen + mossy mortar)
    ground_mat = make_pbr_cobblestone_wet_material("Ind_WetGraniteCobbles")
    ground = _sculpt_cobblestone_courtyard(ground_mat)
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
            cache_salt="ind10-wet-cobblestone-ground-v1",
        )

    # 2. Tier 3 Hero: Male 19th-Century Victorian Engineer (`1.74m`, charcoal waistcoat, brass buttons, blueprint & calipers)
    engineer_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="victorian_engineer",
        target_height_m=1.74,
        macro_details={
            "gender": 0.96,
            "age": 0.50,
            "muscle": 0.58,
            "weight": 0.48,
            "proportions": 0.56,
            "height": 0.58,
            "race": {"caucasian": 0.92, "asian": 0.05, "african": 0.03},
        },
        morph_targets={
            "chin-prominent-incr": 0.22,
        },
        skin_keyword="Middleage caucasian male",
        hair_keyword="short02",
        hair_tint_hex="#2B1F16",
        eyebrow_keyword="eyebrow005",
        eyebrow_tint_hex="#281D15",
        eye_variant="low-poly",
        skin_grime_hex="#4A3A30",
        skin_grime_amount=0.06,
        skin_roughness_range=(0.46, 0.70),
        # Confident upright Victorian engineer stance: right hand displays brass calipers,
        # left hand holds rolled cyan/cream mechanical blueprint scroll!
        pose_world_rotations={
            "spine_01": [("X", 1.0), ("Z", 2.0)],
            "spine_02": [("X", 1.0), ("Z", 2.0)],
            "spine_03": [("X", 1.0), ("Z", 2.0)],
            "neck_01": [("X", 0.0), ("Z", -4.0)],
            "head": [("X", -1.0), ("Z", -5.0)],
            "thigh_l": [("X", -6.0), ("Y", -2.0), ("Z", 4.0)],
            "calf_l": [("X", 8.0)],
            "foot_l": [("X", -2.0)],
            "thigh_r": [("X", 6.0), ("Y", 2.0), ("Z", -4.0)],
            "calf_r": [("X", 7.0)],
            "foot_r": [("X", -13.0)],
            # Right arm (-X): poised slightly forward holding brass precision calipers
            "clavicle_r": [("Y", -2.0)],
            "upperarm_r": [("Y", -24.0), ("X", -16.0), ("Z", -6.0)],
            "lowerarm_r": [("X", -48.0), ("Z", 10.0)],
            "hand_r": [("Y", -12.0)],
            # Left arm (+X): bent naturally gripping rolled mechanical blueprint
            "clavicle_l": [("Y", 2.0)],
            "upperarm_l": [("Y", 24.0), ("X", -18.0), ("Z", 8.0)],
            "lowerarm_l": [("X", -58.0), ("Z", -12.0)],
            "hand_l": [("Y", 16.0)],
        },
        finger_curl_r=0.78,
        finger_curl_l=0.88,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=1024,
        gear_cache_salt="victorian-engineer-worksuit-v3",
        clothes_keywords=("male_worksuit01", "shoes02"),
        clothes_material_builder=_build_engineer_clothes_mat,
        custom_gear_builder=_build_victorian_engineer_gear,
    )

    specimen = build_mpfb_hominin(
        spec=engineer_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-6.0,
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.006, foot_band_height=0.065)

    # 3. Tier 2: Victorian horizontal boiler steam engine + polished brass + HDR glowing firebox
    _build_victorian_steam_engine(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 2: Sooty red-brick Victorian factory corner + warm HDR arched windows + centered smokestack
    _build_factory_smokestack(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 2: Cast-iron steam printing press + newspapers + brass Edison HDR filament lamp
    _build_press_and_edison_light(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Narrow-gauge cast-iron railway tracks & oak sleepers
    _build_rail_tracks_and_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_10_LIGHTING_THEME,
    }
