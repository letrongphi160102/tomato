"""Stage 05 (`stage-05-habilis`) — Oldowan Rift Valley Diorama (Blender 5.3 PBR).

- `habitat_ground`: Sun-baked terraced East African Rift Valley sandstone ledges interspersed with
  dry streambed cobbles and golden-ochre earth (`1024x1024` PBR).
- `specimen_main` (*Homo habilis* — Tier 3 MPFB2):
  * Stocky compact stature (`1.34m`), noticeably rounder/larger cranium than Lucy, sparser body
    hair with weathered deep-brown skin, intent forward-leaning posture with both hands gripping
    a basalt core cobble and river hammerstone mid-knapping, bare feet planted solidly (`1024px`).
- `hotspot_oldowan_tools`: Basalt & milky-quartz Oldowan flaked choppers with crisp conchoidal
  cutting scars (`BEVEL` sharp rim + fracture normals) resting beside a flat sandstone knapping
  anvil and scattered debitage flakes (`1024px`).
- `hotspot_bone_marrow`: Weathered antelope long-bone femur cracked open to expose rich crimson-
  umber marrow core beside a heavy rounded quartzite hammerstone on red earth (`1024px`).
- `hotspot_giant_hyena` (*Pachycrocuta* — Tier 3 Sub-D PBR): Massive prehistoric bone-crushing
  hyena with dramatic sloping back, thick bull-neck, sculpted 3D shaggy dorsal mane, coarse
  spotted brown fur & heavy jaws standing vigilant atop a Rift sandstone outcrop (`1024px`).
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
    make_pbr_fossil_bone_material,
    make_pbr_fur_material,
    make_pbr_glossy_eye_material,
)
from mpfb_lib import HomininSpec, build_mpfb_hominin, sculpt_paleolithic_loincloth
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
    make_pbr_leather_fabric_material,
    make_pbr_rock_material,
    place_object_xy,
    raycast_ground_object,
)
from wildlife_lib import (
    build_giant_hyena_parts,
    make_pbr_bone_marrow_material,
    make_pbr_hyena_fur_material,
    make_pbr_knapped_flint_material,
)

STAGE_ID = "stage-05-habilis"
EXPECTED_HOTSPOTS = ["oldowan_tools", "bone_marrow", "giant_hyena"]

# Blender XY layout (+X right, -Y front toward viewer, +Z up)
SPECIMEN_XY = (-0.04, 0.04)
OLDOWAN_XY = (-0.66, -0.54)
BONE_MARROW_XY = (0.64, -0.50)
GIANT_HYENA_XY = (0.78, 0.42)

# Sun-parched Rift Valley noon-gold matching `stages.ts`
STAGE_05_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#1D2C3A",
    "skyHorizon": "#9A774E",
    "skyNadir": "#211A12",
    "keyLightColor": "#FFF0CC",
    "keyLightEnergy": 465.0,
    "keyLightPos": (4.4, -3.2, 6.2),
    "rimLightColor": "#EBA85E",
    "rimLightEnergy": 225.0,
    "rimLightPos": (-4.4, 3.8, 4.0),
    "fillLightColor": "#DEC69E",
    "fillLightEnergy": 125.0,
    "fillLightPos": (-2.6, -3.6, 2.4),
    "worldStrength": 0.90,
    "cameraPos": (0.04, -3.72, 1.46),
    "cameraTarget": (0.02, 0.00, 0.78),
    "cameraLensMm": 40.0,
    "addPosterFlame": False,
}


def _make_rift_sandstone_ground_material() -> bpy.types.Material:
    """Terraced Rift Valley golden-ochre sandstone & pebbly dry streambed shader."""
    mat, nt, bsdf, _out = _new_material_tree("Rift_SandstoneTerrace")
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Stratified sandstone bands
    mp_str = nt.nodes.new("ShaderNodeMapping")
    mp_str.inputs["Scale"].default_value = (1.0, 1.0, 4.5)
    nt.links.new(tc.outputs["Object"], mp_str.inputs["Vector"])

    n_sand = nt.nodes.new("ShaderNodeTexNoise")
    n_sand.noise_type = "MULTIFRACTAL"
    n_sand.inputs["Scale"].default_value = 5.4
    n_sand.inputs["Detail"].default_value = 10.0
    nt.links.new(mp_str.outputs["Vector"], n_sand.inputs["Vector"])

    # Streambed gravel pebbles
    vor_peb = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_peb.feature = "F1"
    vor_peb.inputs["Scale"].default_value = 28.0
    nt.links.new(tc.outputs["Object"], vor_peb.inputs["Vector"])

    sand_ramp = nt.nodes.new("ShaderNodeValToRGB")
    sand_ramp.color_ramp.elements[0].position = 0.22
    sand_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#523922")
    e_m = sand_ramp.color_ramp.elements.new(0.54)
    e_m.color = hex_to_linear_rgba("#9E7446")
    sand_ramp.color_ramp.elements[2].position = 0.86
    sand_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#CFA268")
    nt.links.new(n_sand.outputs["Fac"], sand_ramp.inputs["Fac"])

    # Cooler grey-tan pebble gravel inside lower dry streambed channel (z < 0.165)
    bed_mask = nt.nodes.new("ShaderNodeMapRange")
    bed_mask.clamp = True
    bed_mask.inputs["From Min"].default_value = 0.140
    bed_mask.inputs["From Max"].default_value = 0.185
    bed_mask.inputs["To Min"].default_value = 0.0
    bed_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], bed_mask.inputs["Value"])

    peb_ramp = nt.nodes.new("ShaderNodeValToRGB")
    peb_ramp.color_ramp.elements[0].position = 0.22
    peb_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#4A433B")
    peb_ramp.color_ramp.elements[1].position = 0.78
    peb_ramp.color_ramp.elements[1].color = hex_to_linear_rgba("#8C7D6B")
    nt.links.new(vor_peb.outputs["Distance"], peb_ramp.inputs["Fac"])

    mix_bed = nt.nodes.new("ShaderNodeMix")
    mix_bed.data_type = "RGBA"
    nt.links.new(peb_ramp.outputs["Color"], mix_bed.inputs["A"])
    nt.links.new(sand_ramp.outputs["Color"], mix_bed.inputs["B"])
    nt.links.new(bed_mask.outputs["Result"], mix_bed.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_bed.outputs["Result"],
        cavity_hex="#362415",
        edge_hex="#DFBA84",
        ao_distance=0.30,
        ao_strength=0.45,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_sand.outputs["Fac"], 0.70, 0.94)

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.42
    nt.links.new(n_sand.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor_peb.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.50, distance=0.015)
    return mat


def _sculpt_rift_terrace_ground(mat: bpy.types.Material) -> bpy.types.Object:
    """Sculpt stepped Rift Valley sandstone terraces with dry pebbly streambed trench."""
    rings = 28
    segs = 76
    radius = 1.44
    bm = bmesh.new()

    def rift_z(x: float, y: float, rn: float) -> float:
        edge_fade = max(0.0, 1.0 - (rn ** 3.6))
        # Raised sandstone terrace shelf on back-right (hyena perch) & back-left
        hyena_terrace = 0.105 * math.exp(-((x - 0.72) ** 2 + (y - 0.42) ** 2) / 0.34)
        back_step = 0.055 * (1.0 / (1.0 + math.exp(-(y - 0.35) * 6.5)))
        # Shallow curving dry streambed across front-left toward front-center
        stream_d = (y + 0.56 - 0.22 * math.sin(x * 2.2)) ** 2
        streambed = -0.042 * math.exp(-stream_d / 0.085)
        und = 0.016 * math.sin(x * 3.1 + 1.4) * math.cos(y * 2.8 - 0.5)
        rim_slope = -0.042 * (max(0.0, rn - 0.80) / 0.20) ** 1.7
        return 0.175 + edge_fade * (hyena_terrace + back_step + streambed + und) + rim_slope

    center_top = bm.verts.new(Vector((0.0, 0.0, rift_z(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            rim_mod = 1.0 + 0.048 * math.sin(ang * 3.0 + 1.8) + 0.030 * math.cos(ang * 6.0 - 0.5)
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, rift_z(x, y, rn)))))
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
        jit = 0.018 * math.sin(ang * 10.0 + 5.0)
        ledge_u.append(bm.verts.new(Vector((v.co.x * (1.02 + jit * 0.35), v.co.y * (1.02 + jit * 0.35), max(0.05, v.co.z * 0.72)))))
        ledge_m.append(bm.verts.new(Vector((v.co.x * (0.99 - jit * 0.30), v.co.y * (0.99 - jit * 0.30), max(0.02, v.co.z * 0.34)))))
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

    obj = make_bmesh_obj("habitat_ground", bm, mat=mat, smooth_angle_deg=40.0)
    apply_all_transforms(obj)
    return obj


def _make_knapped_oldowan_cobble(
    name: str,
    radii: tuple[float, float, float],
    center: tuple[float, float, float],
    rot_deg: tuple[float, float, float],
    seed: float,
    mat_cortex: bpy.types.Material,
    mat_scar: bpy.types.Material,
) -> bpy.types.Object:
    """Create a river cobble with sharp angular Oldowan flake-removal scars along one working edge."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    rx, ry, rz = radii

    # 4 crisp angular flake-cleavage planes shearing off the top-front working edge into a sharp chopper!
    cleave_planes = [
        (Vector((0.25, -0.78, 0.56)).normalized(), 0.52),
        (Vector((-0.34, -0.74, 0.58)).normalized(), 0.54),
        (Vector((0.05, 0.64, 0.76)).normalized(), 0.56),
        (Vector((-0.52, -0.45, 0.72)).normalized(), 0.62),
    ]
    scar_vert_flags: list[bool] = []
    for v in bm.verts:
        p = v.co.normalized()
        cobble = 1.0 + 0.08 * math.sin(p.x * 3.5 + seed) * math.cos(p.y * 3.9 - seed)
        scarred = False
        for pn, clip_d in cleave_planes:
            proj = p.dot(pn)
            if proj > clip_d:
                # Concave conchoidal flake-scar scoop!
                excess = proj - clip_d
                cobble -= excess * 0.88 + 0.05 * math.sin(excess * 18.0)
                scarred = True
        v.co = Vector((p.x * rx * cobble, p.y * ry * cobble, p.z * rz * cobble))
        scar_vert_flags.append(scarred)

    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)

    mesh = bpy.data.meshes.new(f"{name}_mesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    (bpy.context.collection or bpy.context.scene.collection).objects.link(obj)
    obj.data.materials.append(mat_cortex)
    obj.data.materials.append(mat_scar)

    # Assign glossy conchoidal flint material to fractured scar faces & matte cortex to smooth river rind!
    for poly in obj.data.polygons:
        if sum(1 for vi in poly.vertices if scar_vert_flags[vi]) >= 2:
            poly.material_index = 1
        else:
            poly.material_index = 0

    add_bevel_and_weighted_normals(obj, width=0.0025, segments=2, angle_deg=34.0)
    return obj


def _build_habilis_knapping_gear(ctx: dict[str, Any]) -> list[bpy.types.Object]:
    """Equip *Homo habilis* with a modest worn hide waist wrap + two river cobbles gripped mid-knap."""
    body = ctx["body_obj"]
    lm = ctx["landmarks"]

    mat_hide = make_pbr_leather_fabric_material(
        "Habilis_WornHide",
        base_hex="#5E3D26",
        worn_hex="#865E3F",
        crevice_hex="#26160D",
        scale=20.0,
    )
    mat_cord = make_pbr_leather_fabric_material(
        "Habilis_SinewCord",
        base_hex="#3F2818",
        worn_hex="#63422A",
        crevice_hex="#1C1008",
        scale=26.0,
    )
    mat_cortex = make_pbr_rock_material(
        "Habilis_CobbleCortex",
        base_hex="#594F45",
        dark_hex="#26211D",
        highlight_hex="#8A7C6D",
        scale=18.0,
        roughness_range=(0.66, 0.90),
    )
    mat_scar = make_pbr_knapped_flint_material(
        "Habilis_FreshFlakeScar",
        base_hex="#3B4249",
        dark_hex="#181C20",
        edge_hex="#8E9AA3",
        roughness_range=(0.24, 0.50),
    )
    mat_hammer = make_pbr_rock_material(
        "Habilis_Hammerstone",
        base_hex="#8E795E",
        dark_hex="#473A2B",
        highlight_hex="#C4B094",
        scale=16.0,
        roughness_range=(0.56, 0.82),
    )

    parts = sculpt_paleolithic_loincloth(
        body_obj=body,
        pelvis_head=lm["pelvis"],
        mat_hide=mat_hide,
        mat_cord=mat_cord,
    )
    # Give hide skirt +22mm front/outward clearance so bent knapping thighs NEVER poke through!
    for p in parts:
        if "loincloth" in p.name:
            for v in p.data.vertices:
                if v.co.y < lm["pelvis"].y:
                    v.co.y -= 0.022 * max(0.0, (lm["pelvis"].z - v.co.z) / 0.30)
            p.data.update()

    # Core stone gripped visibly in left hand (+X) & river hammerstone poised in right hand (-X) at chest-waist level!
    palm_l = lm["hand_l"].lerp(lm["middle_02_l"], 0.65) + Vector((0.0, -0.028, 0.008))
    palm_r = lm["hand_r"].lerp(lm["middle_02_r"], 0.65) + Vector((0.0, -0.028, 0.012))

    core_cobble = _make_knapped_oldowan_cobble(
        "habilis_hand_core",
        radii=(0.072, 0.062, 0.056),
        center=(palm_l.x, palm_l.y, palm_l.z),
        rot_deg=(18.0, -14.0, 26.0),
        seed=51.0,
        mat_cortex=mat_cortex,
        mat_scar=mat_scar,
    )
    hammer_cobble = make_faceted_rock(
        "habilis_hand_hammer",
        radii=(0.062, 0.054, 0.048),
        center=(palm_r.x, palm_r.y, palm_r.z),
        rot_deg=(-12.0, 22.0, -18.0),
        seed=58.0,
        cragginess=0.14,
        subdiv=3,
        flatten_bottom=False,
        mat=mat_hammer,
    )
    parts.extend([core_cobble, hammer_cobble])
    return parts


def _build_oldowan_tools(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build Oldowan flaked basalt & quartz choppers resting on a flat stone anvil + sharp flakes."""
    mat_anvil = make_pbr_rock_material(
        "Oldowan_AnvilStone",
        base_hex="#7A6248",
        dark_hex="#362A1E",
        highlight_hex="#AF9372",
        scale=10.5,
        roughness_range=(0.68, 0.90),
        bump_strength=0.48,
        stratified=True,
    )
    mat_basalt_rind = make_pbr_rock_material(
        "Oldowan_BasaltCortex",
        base_hex="#47423E",
        dark_hex="#1D1A18",
        highlight_hex="#746C65",
        scale=18.0,
        roughness_range=(0.64, 0.88),
    )
    mat_basalt_scar = make_pbr_knapped_flint_material(
        "Oldowan_BasaltSharpEdge",
        base_hex="#333B42",
        dark_hex="#15191D",
        edge_hex="#8895A0",
        roughness_range=(0.22, 0.46),
    )
    mat_quartz_rind = make_pbr_rock_material(
        "Oldowan_QuartzRind",
        base_hex="#A89B84",
        dark_hex="#5A5143",
        highlight_hex="#DDD2BF",
        scale=20.0,
        roughness_range=(0.48, 0.74),
        coat_weight=0.25,
    )
    mat_quartz_scar = make_pbr_knapped_flint_material(
        "Oldowan_QuartzSharpEdge",
        base_hex="#CFCAC0",
        dark_hex="#7D766A",
        edge_hex="#F4F1E8",
        roughness_range=(0.16, 0.36),
    )

    parts: list[bpy.types.Object] = []

    # 1. Flat natural sandstone knapping anvil stone
    anvil = make_faceted_rock(
        "oldowan_anvil",
        radii=(0.195, 0.165, 0.064),
        center=(0.0, 0.02, 0.044),
        rot_deg=(2.0, -2.0, 14.0),
        seed=501.0,
        cragginess=0.16,
        subdiv=3,
        flatten_bottom=True,
        stratify_z=0.18,
        mat=mat_anvil,
    )
    add_bevel_and_weighted_normals(anvil, width=0.005, segments=2, angle_deg=38.0)
    parts.append(anvil)

    # 2. Hero dark basalt Oldowan chopper propped up on the anvil showing crisp flaked edge!
    chopper_basalt = _make_knapped_oldowan_cobble(
        "oldowan_basalt_chopper",
        radii=(0.105, 0.088, 0.095),
        center=(-0.035, 0.015, 0.145),
        rot_deg=(-14.0, 16.0, -22.0),
        seed=502.0,
        mat_cortex=mat_basalt_rind,
        mat_scar=mat_basalt_scar,
    )
    parts.append(chopper_basalt)

    # 3. Secondary milky-quartz flaked chopper leaning right beside it
    chopper_quartz = _make_knapped_oldowan_cobble(
        "oldowan_quartz_chopper",
        radii=(0.078, 0.068, 0.072),
        center=(0.105, -0.025, 0.115),
        rot_deg=(12.0, -20.0, 48.0),
        seed=503.0,
        mat_cortex=mat_quartz_rind,
        mat_scar=mat_quartz_scar,
    )
    parts.append(chopper_quartz)

    # 4. 7 sharp razor-edged debitage flakes struck off onto the ground around the anvil
    flake_specs = [
        ((-0.15, -0.11, 0.018), (0.042, 0.026, 0.007), 24.0, mat_basalt_scar),
        ((-0.06, -0.15, 0.016), (0.036, 0.022, 0.006), -42.0, mat_quartz_scar),
        ((0.04, -0.14, 0.017), (0.044, 0.024, 0.007), 58.0, mat_basalt_scar),
        ((0.16, -0.11, 0.016), (0.038, 0.022, 0.006), 112.0, mat_quartz_scar),
        ((0.20, 0.02, 0.017), (0.034, 0.020, 0.006), -18.0, mat_basalt_scar),
        ((-0.19, 0.03, 0.016), (0.038, 0.024, 0.006), 74.0, mat_quartz_scar),
        ((-0.02, -0.09, 0.088), (0.035, 0.022, 0.006), -12.0, mat_basalt_scar),
    ]
    for fi, (pos, rads, rz, fmat) in enumerate(flake_specs):
        flk = make_faceted_rock(
            f"oldowan_flake_{fi}",
            radii=rads,
            center=pos,
            rot_deg=(6.0, -5.0, rz),
            seed=510.0 + fi * 2.1,
            cragginess=0.28,
            subdiv=2,
            flatten_bottom=True,
            mat=fmat,
        )
        add_bevel_and_weighted_normals(flk, width=0.0018, segments=2, angle_deg=34.0)
        parts.append(flk)

    tools = join_mesh_objects(parts, name="hotspot_oldowan_tools", mat=None)
    place_object_xy(
        tools,
        target_height=0.30,
        max_width=0.52,
        position=(OLDOWAN_XY[0], OLDOWAN_XY[1], 0.16),
        rot_deg=(0.0, 0.0, 22.0),
    )
    raycast_ground_object(tools, ground_obj, sink=0.010)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=tools,
            asset_key="hotspot_oldowan_tools",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.05,
            cache_salt="oldowan-tools-v1",
        )
    return tools


def _build_bone_marrow(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build cracked prehistoric antelope femur exposing crimson-umber marrow + heavy hammerstone."""
    mat_bone = make_pbr_fossil_bone_material(
        "Oldowan_AntelopeBone",
        ivory_hex="#D9CCA9",
        weathered_hex="#9B8662",
        crevice_hex="#473725",
    )
    mat_marrow = make_pbr_bone_marrow_material("Oldowan_MarrowInterior")
    mat_hammer = make_pbr_rock_material(
        "Oldowan_MarrowHammerstone",
        base_hex="#735A45",
        dark_hex="#2E2219",
        highlight_hex="#AB8F72",
        scale=14.0,
        roughness_range=(0.58, 0.84),
        bump_strength=0.45,
    )
    mat_dirt = make_pbr_rock_material(
        "Oldowan_RedDirtPatch",
        base_hex="#8A4B2A",
        dark_hex="#3F2112",
        highlight_hex="#B57046",
        scale=12.0,
        roughness_range=(0.80, 0.96),
        bump_strength=0.42,
    )

    parts: list[bpy.types.Object] = []

    # Low sculpted red-ochre earth pad beneath the fractured bone
    pad = make_faceted_rock(
        "marrow_red_earth_pad",
        radii=(0.28, 0.20, 0.026),
        center=(0.0, 0.0, 0.012),
        seed=540.0,
        cragginess=0.14,
        subdiv=3,
        flatten_bottom=True,
        mat=mat_dirt,
    )
    parts.append(pad)

    # 1. Left fractured half of heavy antelope femur angled open at dramatic V-crack exposing marrow!
    parts.append(
        loft_anatomical_tube(
            "femur_left_half",
            points=[
                (-0.24, 0.025, 0.058),
                (-0.18, 0.014, 0.054),
                (-0.10, -0.004, 0.050),
                (-0.025, -0.016, 0.048),
            ],
            radii_x=[0.056, 0.038, 0.036, 0.042],
            radii_z_top=[0.050, 0.036, 0.034, 0.032],
            segs=16,
            subsurf_levels=1,
            mat=mat_bone,
        )
    )
    # Sculpted condyle joint knuckles at left bone end
    for ky in (-0.022, 0.026):
        parts.append(
            make_faceted_rock(
                f"femur_knuckle_l_{ky:.2f}",
                radii=(0.040, 0.034, 0.040),
                center=(-0.255, 0.025 + ky, 0.062),
                seed=542.0 + ky * 10.0,
                cragginess=0.10,
                subdiv=2,
                flatten_bottom=False,
                mat=mat_bone,
            )
        )

    # 2. Right fractured half angled cleanly apart so the crimson marrow core is unmistakable!
    parts.append(
        loft_anatomical_tube(
            "femur_right_half",
            points=[
                (0.055, -0.016, 0.048),
                (0.130, 0.000, 0.050),
                (0.205, 0.018, 0.054),
                (0.255, 0.032, 0.058),
            ],
            radii_x=[0.042, 0.036, 0.038, 0.054],
            radii_z_top=[0.032, 0.034, 0.036, 0.048],
            segs=16,
            subsurf_levels=1,
            mat=mat_bone,
        )
    )
    for ky in (-0.022, 0.024):
        parts.append(
            make_faceted_rock(
                f"femur_knuckle_r_{ky:.2f}",
                radii=(0.038, 0.032, 0.038),
                center=(0.268, 0.032 + ky, 0.060),
                seed=545.0 + ky * 10.0,
                cragginess=0.10,
                subdiv=2,
                flatten_bottom=False,
                mat=mat_bone,
            )
        )

    # 3. Exposed rich fatty crimson-umber marrow core bulging clearly between the split cortical walls!
    parts.append(
        loft_anatomical_tube(
            "femur_marrow_core",
            points=[
                (-0.045, -0.016, 0.056),
                (0.012, -0.022, 0.064),
                (0.062, -0.014, 0.056),
            ],
            radii_x=[0.028, 0.036, 0.026],
            radii_z_top=[0.028, 0.035, 0.026],
            segs=14,
            subsurf_levels=1,
            mat=mat_marrow,
        )
    )

    # Jagged bone splinters resting in front of the cracked opening
    for si, (sx, sy, rz) in enumerate([(-0.02, -0.072, 22.0), (0.04, -0.085, -36.0), (0.08, -0.068, 55.0)]):
        spl = make_faceted_rock(
            f"femur_splinter_{si}",
            radii=(0.036, 0.012, 0.007),
            center=(sx, sy, 0.028),
            rot_deg=(8.0, -6.0, rz),
            seed=550.0 + si * 2.3,
            cragginess=0.25,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_bone,
        )
        parts.append(spl)

    # 4. Heavy rounded river hammerstone sitting right next to the cracked marrow shaft!
    hammer = make_faceted_rock(
        "marrow_hammerstone",
        radii=(0.086, 0.074, 0.064),
        center=(0.02, 0.115, 0.068),
        rot_deg=(8.0, -10.0, 28.0),
        seed=560.0,
        cragginess=0.14,
        subdiv=3,
        flatten_bottom=True,
        mat=mat_hammer,
    )
    add_bevel_and_weighted_normals(hammer, width=0.004, segments=2, angle_deg=38.0)
    parts.append(hammer)

    marrow = join_mesh_objects(parts, name="hotspot_bone_marrow", mat=None)
    place_object_xy(
        marrow,
        target_height=0.20,
        max_width=0.56,
        position=(BONE_MARROW_XY[0], BONE_MARROW_XY[1], 0.16),
        rot_deg=(0.0, 0.0, -24.0),
    )
    raycast_ground_object(marrow, ground_obj, sink=0.012)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=marrow,
            asset_key="hotspot_bone_marrow",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="oldowan-bone-marrow-v1",
        )
    return marrow


def _build_giant_hyena(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build vigilant prehistoric giant hyena (*Pachycrocuta*) atop a stratified Rift sandstone ledge."""
    mat_fur = make_pbr_hyena_fur_material("Pachycrocuta_SpottedCoat")
    mat_mane = make_pbr_fur_material(
        "Pachycrocuta_ShaggyMane",
        base_hex="#473524",
        tip_hex="#7A6146",
        dark_hex="#1C140E",
        belly_hex="#5A4530",
        scale=30.0,
        roughness_range=(0.72, 0.94),
        bump_strength=0.52,
    )
    mat_eye = make_pbr_glossy_eye_material("Pachycrocuta_Eye", iris_hex="#1A1109", rim_hex="#B57B24", roughness=0.06)
    mat_dark = make_pbr_fur_material(
        "Pachycrocuta_DarkMask",
        base_hex="#281F1A",
        tip_hex="#473A30",
        dark_hex="#120E0B",
        belly_hex="#332821",
        scale=34.0,
    )
    mat_rock = make_pbr_rock_material(
        "Pachycrocuta_SandstoneLedge",
        base_hex="#946D46",
        dark_hex="#422E1C",
        highlight_hex="#C9A06C",
        scale=8.5,
        roughness_range=(0.68, 0.92),
        bump_strength=0.52,
        stratified=True,
    )

    hyena_parts = build_giant_hyena_parts(mat_fur=mat_fur, mat_mane=mat_mane, mat_eye=mat_eye, mat_dark=mat_dark)
    hyena_obj = join_mesh_objects(hyena_parts, name="giant_hyena_tmp", mat=None)
    place_object_xy(hyena_obj, target_height=0.60, max_width=0.78, position=(0.0, 0.0, 0.16), rot_deg=(0.0, 0.0, 0.0))

    # Stepped Rift sandstone crag perch elevating Pachycrocuta vigilantly over the valley!
    ledge = make_faceted_rock(
        "hyena_sandstone_crag",
        radii=(0.28, 0.44, 0.16),
        center=(0.0, 0.04, 0.095),
        rot_deg=(3.0, -4.0, 8.0),
        seed=570.0,
        cragginess=0.22,
        subdiv=3,
        flatten_bottom=True,
        stratify_z=0.35,
        mat=mat_rock,
    )
    add_bevel_and_weighted_normals(ledge, width=0.006, segments=2, angle_deg=36.0)
    raycast_ground_object(hyena_obj, ledge, sink=0.012, foot_band_height=0.045)

    combined = join_mesh_objects([ledge, hyena_obj], name="hotspot_giant_hyena", mat=None)
    place_object_xy(
        combined,
        target_height=0.80,
        max_width=0.90,
        position=(GIANT_HYENA_XY[0], GIANT_HYENA_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -48.0),  # Vigilant 3/4 FRONT-LEFT face toward Habilis & camera!
    )
    raycast_ground_object(combined, ground_obj, sink=0.020)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=combined,
            asset_key="hotspot_giant_hyena",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="giant-hyena-pachycrocuta-v1",
        )
    return combined


def _build_rift_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build Rift sandstone slabs & river-rounded streambed cobbles (`habitat_props`)."""
    mat_slab = make_pbr_rock_material(
        "Rift_PropSandstone",
        base_hex="#8E6942",
        dark_hex="#3D2B1A",
        highlight_hex="#C49C6A",
        scale=10.0,
        roughness_range=(0.70, 0.92),
        bump_strength=0.46,
        stratified=True,
    )
    mat_cobble = make_pbr_rock_material(
        "Rift_StreamCobbles",
        base_hex="#686058",
        dark_hex="#2F2B27",
        highlight_hex="#9C9286",
        scale=16.0,
        roughness_range=(0.56, 0.84),
        bump_strength=0.34,
    )

    parts: list[bpy.types.Object] = []
    outcrops = [
        ((-0.82, 0.42), (0.20, 0.15, 0.10), 28.0, 581.0, mat_slab),
        ((-0.54, 0.72), (0.16, 0.12, 0.08), -32.0, 582.0, mat_slab),
        ((0.08, 0.84), (0.15, 0.11, 0.07), 16.0, 583.0, mat_slab),
        ((-0.18, -0.68), (0.062, 0.050, 0.036), 44.0, 584.0, mat_cobble),
        ((-0.02, -0.76), (0.054, 0.044, 0.032), -22.0, 585.0, mat_cobble),
        ((0.18, -0.66), (0.058, 0.048, 0.034), 68.0, 586.0, mat_cobble),
        ((-0.94, -0.18), (0.10, 0.08, 0.05), 12.0, 587.0, mat_cobble),
    ]
    for idx, (xy, rads, rz, sd, rmat) in enumerate(outcrops):
        rk = make_faceted_rock(
            f"rift_prop_{idx}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(3.0, -3.0, rz),
            seed=sd,
            cragginess=0.20 if idx < 3 else 0.12,
            subdiv=2,
            flatten_bottom=True,
            stratify_z=0.25 if idx < 3 else 0.0,
            mat=rmat,
        )
        add_bevel_and_weighted_normals(rk, width=0.004, segments=2, angle_deg=38.0)
        raycast_ground_object(rk, ground_obj, sink=0.012)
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
            cache_salt="habilis-props-v1",
        )
    return props


def build_stage_05_habilis(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble the complete `stage-05-habilis` Oldowan Rift Valley diorama."""
    # 1. Terraced Rift sandstone & streambed gravel terrain island
    ground_mat = _make_rift_sandstone_ground_material()
    ground = _sculpt_rift_terrace_ground(ground_mat)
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
            cache_salt="habilis-rift-ground-v1",
        )

    # 2. Tier 3 Hero: MPFB2 *Homo habilis* — compact sturdy build, larger rounder cranium, focused knapping pose
    habilis_spec = HomininSpec(
        stage_id=STAGE_ID,
        species_key="homo_habilis",
        target_height_m=1.34,
        macro_details={
            "gender": 0.88,
            "age": 0.45,
            "muscle": 0.66,
            "weight": 0.42,
            "proportions": 0.52,
            "height": 0.30,
            "race": {"african": 0.90, "asian": 0.06, "caucasian": 0.04},
        },
        morph_targets={
            # Rounder, visibly larger braincase than Lucy; moderate archaic brow & jaw
            "head-round": 0.65,
            "head-scale-vert-incr": 0.16,
            "forehead-trans-backward": 0.42,
            "eyebrows-trans-forward": 0.66,
            "eyebrows-angle-down": 0.32,
            "chin-prognathism-incr": 0.56,
            "chin-prominent-decr": 0.52,
            "nose-flaring-incr": 0.54,
            # Sturdy toolmaker forearms & slightly longer lower arms than modern average
            "measure-lowerarm-length-incr": 0.32,
            "l-upperarm-muscle-incr": 0.48,
            "r-upperarm-muscle-incr": 0.48,
            "l-lowerarm-muscle-incr": 0.52,
            "r-lowerarm-muscle-incr": 0.52,
        },
        skin_keyword="Middleage african male",
        hair_keyword="afro01",
        hair_tint_hex="#241B14",
        eyebrow_keyword="eyebrow003",
        eyebrow_tint_hex="#201711",
        eye_variant="low-poly",
        skin_grime_hex="#5A3E27",
        skin_grime_amount=0.18,
        skin_roughness_range=(0.54, 0.78),
        # Focused slightly-hunched stone-knapping stance: hands held clearly in front of lower chest/waist
        # gripping basalt core cobble (left) and striking hammerstone (right), looking down intently!
        pose_world_rotations={
            "spine_01": [("X", 6.0)],
            "spine_02": [("X", 8.0)],
            "spine_03": [("X", 7.0)],
            "neck_01": [("X", 12.0)],
            "head": [("X", 16.0), ("Z", -4.0)],
            # Grounded sturdy slight-crouch stance (both soles level for solid raycast grounding!)
            "thigh_l": [("X", -16.0), ("Y", -4.0), ("Z", 5.0)],
            "calf_l": [("X", 20.0)],
            "foot_l": [("X", -4.0)],
            "thigh_r": [("X", -14.0), ("Y", 4.0), ("Z", -5.0)],
            "calf_r": [("X", 18.0)],
            "foot_r": [("X", -4.0)],
            # Left arm (+X): cradling basalt core forward at comfortable waist-chest height
            "clavicle_l": [("Z", -6.0)],
            "upperarm_l": [("Y", 32.0), ("X", -22.0), ("Z", -16.0)],
            "lowerarm_l": [("X", -42.0), ("Z", -20.0)],
            "hand_l": [("Y", -14.0)],
            # Right arm (-X): poised slightly higher & forward holding hammerstone ready to strike!
            "clavicle_r": [("Z", 6.0)],
            "upperarm_r": [("Y", -30.0), ("X", -28.0), ("Z", 16.0)],
            "lowerarm_r": [("X", -58.0), ("Z", 22.0)],
            "hand_r": [("Y", 14.0)],
        },
        finger_curl_l=0.88,
        finger_curl_r=0.90,
        body_max_tris=18000,
        body_bake_res=1024,
        gear_bake_res=512,
        gear_cache_salt="habilis-knapping-gear-v2",
        custom_gear_builder=_build_habilis_knapping_gear,
    )

    specimen = build_mpfb_hominin(
        spec=habilis_spec,
        position_xy=SPECIMEN_XY,
        rot_z_deg=-8.0,
        with_paleolithic_gear=False,
        with_spear=False,
        bake_pbr=bake_pbr,
        force_rebake=force_rebake,
    )
    raycast_ground_object(specimen, ground, sink=0.005, foot_band_height=0.065)

    # 3. Tier 2: Oldowan flaked choppers & stone anvil
    _build_oldowan_tools(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 4. Tier 2: Fractured antelope femur revealing marrow core + hammerstone
    _build_bone_marrow(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 5. Tier 3: Giant prehistoric hyena *Pachycrocuta* on sandstone outcrop
    _build_giant_hyena(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    # 6. Grounded Rift sandstone & streambed cobble props
    _build_rift_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_05_LIGHTING_THEME,
    }
