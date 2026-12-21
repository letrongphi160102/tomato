"""Unified Blender 5.3.1 V4 Diorama Assembler & 2-Pass Visual QA CLI (`V4-MS-07A` -> `V4-MS-07E`).

Usage (IMPORTANT: run WITHOUT `--factory-startup` so user-installed `MPFB2` loads cleanly!):
  blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stage stage-06-erectus --pass clay
  blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stage stage-06-erectus --pass lookdev
  blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stage stage-06-erectus --pass final
  blender -b --python scripts/science-museum/blender/assemble_stage.py -- --stages stage-06-erectus --pass final --force-rebake
"""

from __future__ import annotations

import json
import math
import os
import sys
import time
from typing import Any, Callable

import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from pbr_lib import (
    ASSEMBLED_DIR,
    BLEND_DIR,
    POSTERS_DIR,
    QA_DIR,
    STAGING_ROOT,
    apply_all_transforms,
    cleanup_orphan_datablocks,
    get_object_triangle_count,
    get_world_bbox,
    hex_to_linear_rgb,
    hex_to_linear_rgba,
    import_tier1_cc0_preserve_pbr,
    raycast_ground_object,
    reset_scene,
)
from stage_01_pikaia import build_stage_01_pikaia
from stage_02_tiktaalik import build_stage_02_tiktaalik
from stage_03_purgatorius import build_stage_03_purgatorius
from stage_04_lucy import build_stage_04_lucy
from stage_05_habilis import build_stage_05_habilis
from stage_06_erectus import build_stage_06_erectus
from stage_07_neanderthal import build_stage_07_neanderthal
from stage_08_sapiens_early import build_stage_08_sapiens_early
from stage_09_agriculture import build_stage_09_agriculture
from stage_10_industrial import build_stage_10_industrial
from stage_11_digital import build_stage_11_digital

STAGE_BUILDERS: dict[str, Callable[..., dict[str, Any]]] = {
    "stage-01-pikaia": build_stage_01_pikaia,
    "stage-02-tiktaalik": build_stage_02_tiktaalik,
    "stage-03-purgatorius": build_stage_03_purgatorius,
    "stage-04-lucy": build_stage_04_lucy,
    "stage-05-habilis": build_stage_05_habilis,
    "stage-06-erectus": build_stage_06_erectus,
    "stage-07-neanderthal": build_stage_07_neanderthal,
    "stage-08-sapiens-early": build_stage_08_sapiens_early,
    "stage-09-agriculture": build_stage_09_agriculture,
    "stage-10-industrial": build_stage_10_industrial,
    "stage-11-digital": build_stage_11_digital,
}

# V4.0 GLB contract safety caps (slightly inside hard limits of 2.4m height / 3.2m diameter / 120k tris)
MAX_HEIGHT_M = 2.34
MAX_DIAMETER_M = 3.10
MAX_TRIS = 115_000


def parse_cli_args(argv: list[str]) -> dict[str, Any]:
    args = argv[argv.index("--") + 1 :] if "--" in argv else []
    opts: dict[str, Any] = {
        "stages": [],
        "all": False,
        "pass_mode": "lookdev",
        "force_rebake": False,
        "no_posters": False,
        "samples": None,
    }
    i = 0
    while i < len(args):
        a = args[i]
        if a == "--stage" and i + 1 < len(args):
            opts["stages"].append(args[i + 1].strip())
            i += 2
        elif a == "--stages" and i + 1 < len(args):
            opts["stages"].extend([s.strip() for s in args[i + 1].split(",") if s.strip()])
            i += 2
        elif a == "--all":
            opts["all"] = True
            i += 1
        elif a == "--pass" and i + 1 < len(args):
            mode = args[i + 1].strip().lower()
            if mode not in ("clay", "lookdev", "final"):
                raise ValueError(f"Invalid --pass value '{mode}': expected clay | lookdev | final")
            opts["pass_mode"] = mode
            i += 2
        elif a == "--force-rebake":
            opts["force_rebake"] = True
            i += 1
        elif a == "--no-posters":
            opts["no_posters"] = True
            i += 1
        elif a == "--samples" and i + 1 < len(args):
            opts["samples"] = int(args[i + 1])
            i += 2
        else:
            i += 1

    if opts["all"]:
        opts["stages"] = list(STAGE_BUILDERS.keys())
    if not opts["stages"]:
        raise ValueError("Specify --stage <stageId>, --stages <csv>, or --all")

    unknown = [s for s in opts["stages"] if s not in STAGE_BUILDERS]
    if unknown:
        raise ValueError(f"Unknown stage(s): {unknown}. Registered: {sorted(STAGE_BUILDERS.keys())}")
    return opts


def _apply_manual_overrides(stage_id: str) -> list[str]:
    """Honor highest-priority manual .glb overrides in `.museum-assets-raw/pbr-staging/<stageId>/`."""
    override_dir = os.path.join(STAGING_ROOT, stage_id)
    if not os.path.isdir(override_dir):
        return []

    ground = bpy.data.objects.get("habitat_ground")
    applied: list[str] = []

    for fn in sorted(os.listdir(override_dir)):
        if not fn.lower().endswith(".glb"):
            continue
        node_name = os.path.splitext(fn)[0]
        existing = bpy.data.objects.get(node_name)
        target_height: float | None = None
        position = (0.0, 0.0, 0.16)
        if existing is not None:
            mins, maxs = get_world_bbox([existing])
            target_height = max(0.15, maxs.z - mins.z)
            position = ((mins.x + maxs.x) * 0.5, (mins.y + maxs.y) * 0.5, mins.z)
            bpy.data.objects.remove(existing, do_unlink=True)

        imported = import_tier1_cc0_preserve_pbr(
            glb_path=os.path.join(override_dir, fn),
            node_name=node_name,
            target_height=target_height,
            position=position,
            max_tris=35_000,
        )
        if ground is not None and node_name != "habitat_ground":
            raycast_ground_object(imported, ground, sink=0.005)
        applied.append(node_name)
        print(f"[MUSEUM OVERRIDE] Applied manual override {stage_id}/{fn} -> {node_name}", flush=True)

    return applied


def _normalize_scene_bounds(stage_id: str, expected_hotspots: list[str]) -> tuple[list[bpy.types.Object], Vector, Vector]:
    """Validate required contract nodes, ground minZ to 0.0, and clamp to V4 contract bounds.

    Preserves local origin & rotation of `anim_*` child nodes (such as Stage 11 `anim_turbine_blades`)
    so `DioramaAnimator` spins 3-blade rotors strictly around their hub shaft without wobble.
    """
    export_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    actual_names = {o.name for o in export_objs}
    expected_names = {"specimen_main", "habitat_ground"} | {f"hotspot_{h}" for h in expected_hotspots}
    missing = expected_names - actual_names
    if missing:
        raise RuntimeError(f"[{stage_id}] Missing required GLB contract nodes: {sorted(missing)}")

    def _is_anim_node(obj: bpy.types.Object) -> bool:
        return obj.name.lower().startswith("anim_")

    def _has_anim_ancestor(obj: bpy.types.Object) -> bool:
        cur = obj.parent
        while cur is not None:
            if _is_anim_node(cur):
                return True
            cur = cur.parent
        return False

    def _apply_keeping_anim_children(obj: bpy.types.Object) -> None:
        if _is_anim_node(obj) or _has_anim_ancestor(obj):
            return
        anim_children = [c for c in obj.children if _is_anim_node(c)]
        saved_mw = {c: c.matrix_world.copy() for c in anim_children}
        for c in anim_children:
            c.parent = None
            c.matrix_world = saved_mw[c]
        apply_all_transforms(obj)
        for c in anim_children:
            c.parent = obj
            c.matrix_parent_inverse = obj.matrix_world.inverted()
            c.matrix_world = saved_mw[c]

    for o in export_objs:
        if o.parent is None and not _is_anim_node(o) and not _has_anim_ancestor(o):
            _apply_keeping_anim_children(o)

    bpy.context.view_layer.update()
    mins, maxs = get_world_bbox(export_objs)
    if abs(mins.z) > 1e-4:
        dz = -mins.z
        for o in export_objs:
            if o.parent is None:
                o.location.z += dz
                _apply_keeping_anim_children(o)
        bpy.context.view_layer.update()
        mins, maxs = get_world_bbox(export_objs)

    size = maxs - mins
    scale_fix = 1.0
    if size.z > MAX_HEIGHT_M:
        scale_fix = min(scale_fix, MAX_HEIGHT_M / size.z)
    horiz = max(size.x, size.y)
    if horiz > MAX_DIAMETER_M:
        scale_fix = min(scale_fix, MAX_DIAMETER_M / horiz)

    if scale_fix < 0.999:
        for o in export_objs:
            if o.parent is None:
                o.scale = (o.scale.x * scale_fix, o.scale.y * scale_fix, o.scale.z * scale_fix)
                o.location = o.location * scale_fix
                _apply_keeping_anim_children(o)
        bpy.context.view_layer.update()
        mins, maxs = get_world_bbox(export_objs)

    total_tris = sum(get_object_triangle_count(o) for o in export_objs)
    if total_tris > MAX_TRIS:
        raise RuntimeError(f"[{stage_id}] Triangle count {total_tris} exceeds V4 budget {MAX_TRIS}")

    return export_objs, mins, maxs


def _compute_gltf_yup_node_report(export_objs: list[bpy.types.Object]) -> dict[str, Any]:
    """Convert Blender Z-up bounding boxes to Three.js / glTF Y-up (`(x, z, -y)`) for camera sync."""
    nodes_info: dict[str, Any] = {}
    for o in export_objs:
        mins, maxs = get_world_bbox([o])
        # Blender (x, y, z) -> glTF (x, z, -y)
        g_min = [round(mins.x, 4), round(mins.z, 4), round(-maxs.y, 4)]
        g_max = [round(maxs.x, 4), round(maxs.z, 4), round(-mins.y, 4)]
        g_center = [round((g_min[k] + g_max[k]) * 0.5, 4) for k in range(3)]
        nodes_info[o.name] = {
            "triangles": get_object_triangle_count(o),
            "materials": len(o.data.materials),
            "gltfMin": g_min,
            "gltfMax": g_max,
            "gltfCenter": g_center,
        }
    return nodes_info


def _setup_cycles_render(
    res_x: int,
    res_y: int,
    samples: int,
    use_agx: bool = True,
    agx_look: str = "AgX - Medium High Contrast",
) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.025
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transmission_bounces = 1
    scene.cycles.volume_bounces = 0

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    if use_agx:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = agx_look
        except Exception:
            scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.15
    else:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.0


def _create_gradient_world(zenith_hex: str, horizon_hex: str, nadir_hex: str, strength: float) -> bpy.types.World:
    world = bpy.data.worlds.new("Museum_CinematicWorld")
    if world.node_tree is None:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # World `Generated` Z spans [-1, +1] (horizon at 0.0); map [-0.35, +0.42] -> [0, 1] so
    # twilight sky zenith/horizon/nadir gradient frames cleanly behind the diorama!
    z_map = nt.nodes.new("ShaderNodeMapRange")
    z_map.clamp = True
    z_map.inputs["From Min"].default_value = -0.35
    z_map.inputs["From Max"].default_value = 0.42
    z_map.inputs["To Min"].default_value = 0.0
    z_map.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], z_map.inputs["Value"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.08
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(nadir_hex)
    e_h = ramp.color_ramp.elements.new(0.46)
    e_h.color = hex_to_linear_rgba(horizon_hex)
    ramp.color_ramp.elements[2].position = 0.90
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(zenith_hex)
    nt.links.new(z_map.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    return world


def _add_area_light(
    name: str,
    loc: tuple[float, float, float],
    target: Vector,
    energy: float,
    size_m: float,
    hex_color: str,
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name, type="AREA")
    ldata.energy = energy
    ldata.size = size_m
    ldata.color = hex_to_linear_rgb(hex_color)
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    lobj.rotation_euler = (target - lobj.location).to_track_quat("-Z", "Y").to_euler()
    return lobj


def _add_point_light(
    name: str,
    loc: tuple[float, float, float],
    energy: float,
    radius_m: float,
    hex_color: str,
) -> bpy.types.Object:
    ldata = bpy.data.lights.new(name, type="POINT")
    ldata.energy = energy
    ldata.shadow_soft_size = radius_m
    ldata.color = hex_to_linear_rgb(hex_color)
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = Vector(loc)
    return lobj


def _setup_camera(loc: tuple[float, float, float], target: tuple[float, float, float], lens_mm: float) -> bpy.types.Object:
    cdata = bpy.data.cameras.new("Museum_Camera")
    cdata.lens = lens_mm
    cdata.clip_start = 0.05
    cdata.clip_end = 100.0
    cobj = bpy.data.objects.new("Museum_Camera", cdata)
    bpy.context.collection.objects.link(cobj)
    cobj.location = Vector(loc)
    cobj.rotation_euler = (Vector(target) - cobj.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cobj
    return cobj


def _add_render_only_campfire_glow(fire_pos: tuple[float, float, float]) -> list[bpy.types.Object]:
    """Create Cycles-poster-only soft edge-faded glowing flame wisps (never exported into GLB)."""
    import bmesh

    created: list[bpy.types.Object] = []
    mat = bpy.data.materials.new("Museum_CyclesPosterFlame")
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 4.8

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (3.0, 3.0, 0.9)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 5.5
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Distortion"].default_value = 0.85
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])

    # Rich glowing fire color gradient: white-gold core -> amber -> deep orange-red tip
    col_ramp = nt.nodes.new("ShaderNodeValToRGB")
    col_ramp.color_ramp.elements[0].position = 0.08
    col_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#FFF0A6")
    e_m = col_ramp.color_ramp.elements.new(0.42)
    e_m.color = hex_to_linear_rgba("#FF7214")
    col_ramp.color_ramp.elements[2].position = 0.84
    col_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#A81A06")
    nt.links.new(sep.outputs["Z"], col_ramp.inputs["Fac"])
    nt.links.new(col_ramp.outputs["Color"], emit.inputs["Color"])

    # Soft Fresnel edge fade so cone silhouette completely vanishes into organic flickering wisps!
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.45
    inv_f = nt.nodes.new("ShaderNodeMath")
    inv_f.operation = "SUBTRACT"
    inv_f.use_clamp = True
    inv_f.inputs[0].default_value = 1.0
    nt.links.new(lw.outputs["Facing"], inv_f.inputs[1])

    pow_f = nt.nodes.new("ShaderNodeMath")
    pow_f.operation = "POWER"
    pow_f.inputs[1].default_value = 2.6
    nt.links.new(inv_f.outputs["Value"], pow_f.inputs[0])

    # Vertical fade (strong near coals, feathering to 0 at flame tips)
    fade_z = nt.nodes.new("ShaderNodeMapRange")
    fade_z.clamp = True
    fade_z.inputs["From Min"].default_value = 0.05
    fade_z.inputs["From Max"].default_value = 0.92
    fade_z.inputs["To Min"].default_value = 0.95
    fade_z.inputs["To Max"].default_value = 0.0
    nt.links.new(sep.outputs["Z"], fade_z.inputs["Value"])

    # Contrast noise wisps
    n_ramp = nt.nodes.new("ShaderNodeMapRange")
    n_ramp.clamp = True
    n_ramp.inputs["From Min"].default_value = 0.30
    n_ramp.inputs["From Max"].default_value = 0.78
    n_ramp.inputs["To Min"].default_value = 0.0
    n_ramp.inputs["To Max"].default_value = 1.0
    nt.links.new(noise.outputs["Fac"], n_ramp.inputs["Value"])

    mul_1 = nt.nodes.new("ShaderNodeMath")
    mul_1.operation = "MULTIPLY"
    mul_1.use_clamp = True
    nt.links.new(pow_f.outputs["Value"], mul_1.inputs[0])
    nt.links.new(fade_z.outputs["Result"], mul_1.inputs[1])

    mul_2 = nt.nodes.new("ShaderNodeMath")
    mul_2.operation = "MULTIPLY"
    mul_2.use_clamp = True
    nt.links.new(mul_1.outputs["Value"], mul_2.inputs[0])
    nt.links.new(n_ramp.outputs["Result"], mul_2.inputs[1])

    nt.links.new(mul_2.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    # Organic sculpted teardrop tongues (5 nested flickering wisps)
    tongues = [
        ((0.0, 0.0, -0.01), 0.13, 0.36, 0.0),
        ((0.055, -0.025, -0.02), 0.095, 0.28, 32.0),
        ((-0.055, 0.028, -0.02), 0.090, 0.26, -38.0),
        ((0.02, 0.045, -0.02), 0.080, 0.24, 95.0),
        ((-0.02, -0.045, -0.02), 0.085, 0.22, -110.0),
    ]
    for ti, (off, rad, h, rz) in enumerate(tongues):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)
        for v in bm.verts:
            # Reshape sphere into billowing flame tongue: full base, curving tapered wisp tip
            t = (v.co.z + 1.0) * 0.5  # 0..1
            taper = math.sin(min(1.0, max(0.0, t)) ** 0.72 * math.pi) * (1.0 - 0.35 * t)
            v.co.x = v.co.x * rad * max(0.08, taper * 1.15) + math.sin(t * math.pi * 2.2 + ti * 1.4) * 0.032 * t
            v.co.y = v.co.y * rad * max(0.08, taper * 1.15) + math.cos(t * math.pi * 1.8 + ti * 1.1) * 0.026 * t
            v.co.z = t * h
        mesh = bpy.data.meshes.new(f"poster_flame_{ti}")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"poster_flame_{ti}", mesh)
        bpy.context.collection.objects.link(obj)
        obj.location = Vector((fire_pos[0] + off[0], fire_pos[1] + off[1], fire_pos[2] - 0.20 + off[2]))
        obj.rotation_euler = (0.0, 0.0, math.radians(rz))
        obj.data.materials.append(mat)
        obj.visible_shadow = False
        created.append(obj)
    return created


def _render_clay_qa(stage_id: str, export_objs: list[bpy.types.Object], theme: dict[str, Any], samples_override: int | None) -> str:
    """Pass 1: Neutral grey clay studio lighting check for silhouette, proportions & grounding."""
    os.makedirs(QA_DIR, exist_ok=True)
    clay_mat = bpy.data.materials.new("Museum_ClayQA")
    if clay_mat.node_tree is None:
        clay_mat.use_nodes = True
    bsdf = clay_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#9B958D")
        bsdf.inputs["Roughness"].default_value = 0.68
        bsdf.inputs["Metallic"].default_value = 0.0

    for o in export_objs:
        o.data.materials.clear()
        o.data.materials.append(clay_mat)

    _setup_cycles_render(800, 450, samples=samples_override or 16, use_agx=True, agx_look="AgX - Punchy")
    bpy.context.scene.world = _create_gradient_world("#2D323B", "#4A505A", "#252930", strength=0.45)

    target = Vector(theme["cameraTarget"])
    _add_area_light("ClayKey", (3.2, -3.0, 4.0), target, 420.0, 1.8, "#FFF4E8")
    _add_area_light("ClayFill", (-3.5, -2.0, 2.2), target, 140.0, 3.0, "#CBE0FF")
    _add_area_light("ClayRim", (-1.2, 3.8, 3.0), target, 240.0, 1.4, "#FFE6C8")
    _setup_camera(theme["cameraPos"], theme["cameraTarget"], theme["cameraLensMm"])

    out_path = os.path.join(QA_DIR, f"{stage_id}_clay.png")
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    return out_path


def _add_render_only_meteor_fire_tail(tail_cfg: dict[str, Any]) -> list[bpy.types.Object]:
    """Create Cycles-poster-only blazing diagonal Chicxulub plasma fire tail & bow shock (never exported into GLB)."""
    import bmesh

    origin = Vector(tail_cfg["origin"])
    tail_dir = Vector(tail_cfg["tailDir"]).normalized()
    length = float(tail_cfg.get("length", 1.32))
    radius = float(tail_cfg.get("radius", 0.24))

    created: list[bpy.types.Object] = []
    mat = bpy.data.materials.new("Museum_CyclesMeteorFireTail")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Strength"].default_value = 3.8

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Stretch turbulent fire streaks sharply along Z (axis of supersonic fire wake!)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (6.5, 6.5, 0.70)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.2
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Distortion"].default_value = 1.65
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])

    # Rich fiery blackbody gradient (stays vivid flaming orange-red under AgX without blowing out white!)
    col_ramp = nt.nodes.new("ShaderNodeValToRGB")
    col_ramp.color_ramp.elements[0].position = 0.05
    col_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#FFDF72")
    e1 = col_ramp.color_ramp.elements.new(0.22)
    e1.color = hex_to_linear_rgba("#FF620E")
    e2 = col_ramp.color_ramp.elements.new(0.55)
    e2.color = hex_to_linear_rgba("#C81F06")
    col_ramp.color_ramp.elements[3].position = 0.90
    col_ramp.color_ramp.elements[3].color = hex_to_linear_rgba("#380604")
    nt.links.new(sep.outputs["Z"], col_ramp.inputs["Fac"])
    nt.links.new(col_ramp.outputs["Color"], emit.inputs["Color"])

    # Tight Fresnel falloff so silhouettes dissolve completely into wispy streaming flames!
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.45
    inv_f = nt.nodes.new("ShaderNodeMath")
    inv_f.operation = "SUBTRACT"
    inv_f.use_clamp = True
    inv_f.inputs[0].default_value = 1.0
    nt.links.new(lw.outputs["Facing"], inv_f.inputs[1])

    pow_f = nt.nodes.new("ShaderNodeMath")
    pow_f.operation = "POWER"
    pow_f.inputs[1].default_value = 2.9
    nt.links.new(inv_f.outputs["Value"], pow_f.inputs[0])

    # Starts cleanly behind the jagged meteorite nose (z ~ 0.08..0.22), tapering into fiery streaks
    fade_head = nt.nodes.new("ShaderNodeMapRange")
    fade_head.clamp = True
    fade_head.inputs["From Min"].default_value = 0.0
    fade_head.inputs["From Max"].default_value = 0.18
    fade_head.inputs["To Min"].default_value = 0.0
    fade_head.inputs["To Max"].default_value = 0.95
    nt.links.new(sep.outputs["Z"], fade_head.inputs["Value"])

    fade_tail = nt.nodes.new("ShaderNodeMapRange")
    fade_tail.clamp = True
    fade_tail.inputs["From Min"].default_value = 0.20
    fade_tail.inputs["From Max"].default_value = 0.96
    fade_tail.inputs["To Min"].default_value = 0.95
    fade_tail.inputs["To Max"].default_value = 0.0
    nt.links.new(sep.outputs["Z"], fade_tail.inputs["Value"])

    fade_z = nt.nodes.new("ShaderNodeMath")
    fade_z.operation = "MULTIPLY"
    fade_z.use_clamp = True
    nt.links.new(fade_head.outputs["Result"], fade_z.inputs[0])
    nt.links.new(fade_tail.outputs["Result"], fade_z.inputs[1])

    # High-contrast flame wisps so gaps let twilight sky & asteroid shards peek dramatically through!
    n_ramp = nt.nodes.new("ShaderNodeMapRange")
    n_ramp.clamp = True
    n_ramp.inputs["From Min"].default_value = 0.40
    n_ramp.inputs["From Max"].default_value = 0.80
    n_ramp.inputs["To Min"].default_value = 0.0
    n_ramp.inputs["To Max"].default_value = 0.92
    nt.links.new(noise.outputs["Fac"], n_ramp.inputs["Value"])

    mul_1 = nt.nodes.new("ShaderNodeMath")
    mul_1.operation = "MULTIPLY"
    mul_1.use_clamp = True
    nt.links.new(pow_f.outputs["Value"], mul_1.inputs[0])
    nt.links.new(fade_z.outputs["Value"], mul_1.inputs[1])

    mul_2 = nt.nodes.new("ShaderNodeMath")
    mul_2.operation = "MULTIPLY"
    mul_2.use_clamp = True
    nt.links.new(mul_1.outputs["Value"], mul_2.inputs[0])
    nt.links.new(n_ramp.outputs["Result"], mul_2.inputs[1])

    nt.links.new(mul_2.outputs["Value"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])

    # Orient local +Z along `tail_dir` (streaming up-left behind plunging meteorite!)
    align_rot = tail_dir.to_track_quat("Z", "Y").to_euler()

    # 4 sleek nested wispy fire tongues streaming back behind the craggy asteroid rock!
    sheaths = [
        (0.04, radius * 0.62, length * 0.65, 0.015, 0.0),
        (0.08, radius * 0.92, length * 0.94, 0.026, 1.3),
        (0.10, radius * 1.12, length * 1.12, 0.042, 2.5),
        (-0.02, radius * 0.78, length * 0.36, 0.012, 3.9),
    ]
    for si, (z_off, rad, slen, wobble, phase) in enumerate(sheaths):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=18, radius=1.0)
        for v in bm.verts:
            t = (v.co.z + 1.0) * 0.5  # 0 near meteor -> 1 at trailing fiery tip
            # Sleek comet/meteor taper: matches rock width at front, narrows gracefully to fiery wisp tip!
            env = math.sin(min(1.0, max(0.0, t)) ** 0.50 * math.pi) * (1.0 - 0.55 * t)
            r_cur = rad * max(0.04, env * 1.25)
            v.co.x = v.co.x * r_cur + math.sin(t * math.pi * 2.8 + phase) * wobble * t
            v.co.y = v.co.y * r_cur + math.cos(t * math.pi * 2.4 + phase) * wobble * t
            v.co.z = z_off + t * slen
        mesh = bpy.data.meshes.new(f"meteor_fire_tail_{si}")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"meteor_fire_tail_{si}", mesh)
        bpy.context.collection.objects.link(obj)
        obj.location = origin + tail_dir * 0.02
        obj.rotation_euler = align_rot
        obj.data.materials.append(mat)
        obj.visible_shadow = False
        created.append(obj)
    return created


def _setup_cinematic_lookdev_rig(theme: dict[str, Any], add_poster_flame: bool = True) -> list[bpy.types.Object]:
    """Configure era-matched Cycles AgX lighting mirroring `StageCinematicTheme`."""
    bpy.context.scene.world = _create_gradient_world(
        theme["skyZenith"],
        theme["skyHorizon"],
        theme["skyNadir"],
        strength=theme["worldStrength"],
    )
    target = Vector(theme["cameraTarget"])
    _add_area_light("KeyLight", theme["keyLightPos"], target, theme["keyLightEnergy"], 2.2, theme["keyLightColor"])
    _add_area_light("RimLight", theme["rimLightPos"], target, theme["rimLightEnergy"], 1.8, theme["rimLightColor"])
    _add_area_light("FillLight", theme["fillLightPos"], target, theme["fillLightEnergy"], 3.0, theme["fillLightColor"])

    extras: list[bpy.types.Object] = []
    if "firePointPos" in theme:
        _add_point_light(
            "FireLight",
            theme["firePointPos"],
            energy=theme["firePointEnergy"],
            radius_m=0.14,
            hex_color=theme["firePointColor"],
        )
        if add_poster_flame and theme.get("addPosterFlame", True):
            extras.extend(_add_render_only_campfire_glow(theme["firePointPos"]))

    for idx, pl in enumerate(theme.get("extraPointLights", [])):
        _add_point_light(
            f"ExtraAccentLight_{idx}",
            pl["pos"],
            energy=float(pl["energy"]),
            radius_m=float(pl.get("radius", 0.14)),
            hex_color=pl["color"],
        )

    if add_poster_flame and "meteorTail" in theme:
        extras.extend(_add_render_only_meteor_fire_tail(theme["meteorTail"]))

    _setup_camera(theme["cameraPos"], theme["cameraTarget"], theme["cameraLensMm"])
    return extras


def run_stage(
    stage_id: str,
    pass_mode: str,
    force_rebake: bool,
    no_posters: bool,
    samples_override: int | None,
) -> dict[str, Any]:
    t0 = time.time()
    reset_scene()

    bake_pbr = pass_mode in ("lookdev", "final")
    meta = STAGE_BUILDERS[stage_id](bake_pbr=bake_pbr, force_rebake=force_rebake)
    overrides = _apply_manual_overrides(stage_id)

    export_objs, mins, maxs = _normalize_scene_bounds(stage_id, meta["expectedHotspots"])
    size = maxs - mins
    total_tris = sum(get_object_triangle_count(o) for o in export_objs)
    total_prims = sum(max(1, len(o.data.materials)) for o in export_objs)
    node_report = _compute_gltf_yup_node_report(export_objs)
    theme = meta["lightingTheme"]

    result: dict[str, Any] = {
        "stageId": stage_id,
        "pass": pass_mode,
        "overrides": overrides,
        "triangles": total_tris,
        "estimatedPrimitives": total_prims,
        "sizeBlenderXYZ": [round(size.x, 4), round(size.y, 4), round(size.z, 4)],
        "minZ": round(mins.z, 4),
        "nodes": node_report,
    }

    if pass_mode == "clay":
        qa_path = _render_clay_qa(stage_id, export_objs, theme, samples_override)
        result["qaImage"] = qa_path
    elif pass_mode == "lookdev":
        os.makedirs(QA_DIR, exist_ok=True)
        _setup_cycles_render(960, 540, samples=samples_override or 24, use_agx=True)
        _setup_cinematic_lookdev_rig(theme, add_poster_flame=True)
        qa_path = os.path.join(QA_DIR, f"{stage_id}_lookdev.png")
        bpy.context.scene.render.filepath = qa_path
        bpy.ops.render.render(write_still=True)
        result["qaImage"] = qa_path
    elif pass_mode == "final":
        os.makedirs(ASSEMBLED_DIR, exist_ok=True)
        os.makedirs(POSTERS_DIR, exist_ok=True)
        os.makedirs(BLEND_DIR, exist_ok=True)

        cleanup_orphan_datablocks()

        # 1. Export clean raw GLB (verified mesh objects + any `anim_*` pivot Empties so `quantize()`
        #    in `optimize-glb.mjs` NEVER shifts an `anim_*` hub pivot's translation!)
        anim_empties = [
            o for o in bpy.context.scene.objects
            if o.type == "EMPTY" and o.name.lower().startswith("anim_")
        ]
        bpy.ops.object.select_all(action="DESELECT")
        for o in export_objs:
            o.select_set(True)
        for e in anim_empties:
            e.select_set(True)
        bpy.context.view_layer.objects.active = export_objs[0]

        raw_glb_path = os.path.join(ASSEMBLED_DIR, f"{stage_id}.raw.glb")
        bpy.ops.export_scene.gltf(
            filepath=raw_glb_path,
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_apply=True,
            export_materials="EXPORT",
            export_image_format="AUTO",
            export_draco_mesh_compression_enable=False,
            export_meshopt_compression_enable=False,
        )
        result["rawGlbPath"] = raw_glb_path
        result["rawGlbBytes"] = os.path.getsize(raw_glb_path)

        # 2. Configure cinematic AgX lighting & render 1600x900 poster
        _setup_cycles_render(1600, 900, samples=samples_override or 32, use_agx=True)
        _setup_cinematic_lookdev_rig(theme, add_poster_flame=True)

        blend_path = os.path.join(BLEND_DIR, f"{stage_id}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
        result["blendPath"] = blend_path

        if not no_posters:
            poster_path = os.path.join(POSTERS_DIR, f"{stage_id}.png")
            bpy.context.scene.render.filepath = poster_path
            bpy.ops.render.render(write_still=True)
            result["posterPath"] = poster_path

        report_path = os.path.join(ASSEMBLED_DIR, f"{stage_id}.report.json")
        with open(report_path, "w", encoding="utf-8") as fh:
            json.dump(result, fh, indent=2)
        result["reportPath"] = report_path

    result["seconds"] = round(time.time() - t0, 2)
    print(
        f"[MUSEUM ASSEMBLE] OK {stage_id} pass={pass_mode}: "
        f"tris={total_tris:,}, prims~={total_prims}, size={result['sizeBlenderXYZ']}m in {result['seconds']}s",
        flush=True,
    )
    return result


def main() -> None:
    opts = parse_cli_args(sys.argv)
    for stage_id in opts["stages"]:
        run_stage(
            stage_id=stage_id,
            pass_mode=opts["pass_mode"],
            force_rebake=opts["force_rebake"],
            no_posters=opts["no_posters"],
            samples_override=opts["samples"],
        )


if __name__ == "__main__":
    main()
