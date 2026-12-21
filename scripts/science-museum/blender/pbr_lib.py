"""Blender 5.3.1 PBR geometry, multi-layer procedural materials, terrain, and grounding library.

Reusable foundation for Tomato Science Museum v4.1 (`V4-MS-07A` -> `V4-MS-07E`).

Blender 5.3.1 API safety guarantees:
- ZERO `ShaderNodeTexMusgrave` (uses `ShaderNodeTexNoise` with `MULTIFRACTAL` / `FBM`).
- ZERO `mesh.use_auto_smooth` (uses `bpy.ops.object.shade_smooth_by_angle` + `WEIGHTED_NORMAL`).
- ZERO Blender 3.x Principled BSDF socket names (uses 5.x `Specular IOR Level`, `Coat Weight`,
  `Coat Roughness`, `Sheen Weight`, `Emission Color`, `Emission Strength`).
- ZERO `read_factory_settings()` calls that could reset user extensions such as `MPFB2`.
"""

from __future__ import annotations

import math
import os
from typing import Sequence

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
RAW_ROOT = os.path.join(REPO_ROOT, ".museum-assets-raw")
CC0_DIR = os.path.join(RAW_ROOT, "02-downloaded-cc0")
STAGING_ROOT = os.path.join(RAW_ROOT, "pbr-staging")
BAKED_DIR = os.path.join(STAGING_ROOT, "baked")
QA_DIR = os.path.join(STAGING_ROOT, "qa")
ASSEMBLED_DIR = os.path.join(STAGING_ROOT, "assembled")
POSTERS_DIR = os.path.join(STAGING_ROOT, "posters")
TEXTURES_DIR = os.path.join(STAGING_ROOT, "textures")
BLEND_DIR = os.path.join(STAGING_ROOT, "blend")


def reset_scene() -> None:
    """Clear scene objects & orphan data cleanly while keeping user extensions (MPFB2) loaded."""
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    for coll in list(bpy.data.collections):
        bpy.data.collections.remove(coll)

    # Restore active layer collection to the scene root collection so `bpy.context.collection` is never None!
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection

    cleanup_orphan_datablocks(aggressive=True)

    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"


def cleanup_orphan_datablocks(aggressive: bool = False) -> None:
    """Remove unused datablocks to keep `.blend` and `.glb` exports clean and deterministic."""
    collections = (
        bpy.data.meshes,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.lights,
        bpy.data.cameras,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.worlds,
        bpy.data.node_groups,
    )
    passes = 3 if aggressive else 1
    for _ in range(passes):
        for data_coll in collections:
            for item in list(data_coll):
                if item.users == 0:
                    try:
                        data_coll.remove(item)
                    except Exception:
                        pass


def hex_to_linear_rgb(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def srgb_to_lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b))


def hex_to_linear_rgba(hex_str: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    r, g, b = hex_to_linear_rgb(hex_str)
    return (r, g, b, alpha)


def _select_only(obj: bpy.types.Object) -> None:
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_all_transforms(obj: bpy.types.Object) -> None:
    _select_only(obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def recalculate_normals_outside(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or len(obj.data.polygons) == 0:
        return
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def set_smooth_shading(obj: bpy.types.Object, smooth: bool = True) -> None:
    if obj.type != "MESH" or len(obj.data.polygons) == 0:
        return
    obj.data.polygons.foreach_set("use_smooth", [smooth] * len(obj.data.polygons))
    obj.data.update()


def set_smooth_by_angle(obj: bpy.types.Object, angle_deg: float = 35.0) -> None:
    """Blender 5.3 native angle-based smooth shading (never uses removed `use_auto_smooth`)."""
    if obj.type != "MESH" or len(obj.data.polygons) == 0:
        return
    _select_only(obj)
    if hasattr(bpy.ops.object, "shade_smooth_by_angle"):
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg), keep_sharp_edges=True)
    else:
        set_smooth_shading(obj, True)


def add_bevel_and_weighted_normals(
    obj: bpy.types.Object,
    width: float = 0.008,
    segments: int = 2,
    angle_deg: float = 35.0,
    apply_mods: bool = True,
) -> bpy.types.Object:
    """Enforce zero razor-sharp 90-deg edges via Bevel + Smooth-by-Angle + Weighted Normal."""
    if obj.type != "MESH" or len(obj.data.polygons) == 0:
        return obj

    apply_all_transforms(obj)
    recalculate_normals_outside(obj)

    if width > 0.0 and segments >= 1:
        _select_only(obj)
        bevel = obj.modifiers.new(name="V4Bevel", type="BEVEL")
        bevel.width = width
        bevel.segments = max(1, min(4, int(segments)))
        bevel.limit_method = "ANGLE"
        bevel.angle_limit = math.radians(angle_deg)
        bevel.use_clamp_overlap = True
        bevel.harden_normals = False
        if apply_mods:
            bpy.ops.object.modifier_apply(modifier=bevel.name)

    set_smooth_by_angle(obj, angle_deg=angle_deg)

    _select_only(obj)
    wn = obj.modifiers.new(name="V4WeightedNormal", type="WEIGHTED_NORMAL")
    wn.keep_sharp = True
    if apply_mods:
        bpy.ops.object.modifier_apply(modifier=wn.name)

    recalculate_normals_outside(obj)
    return obj


def get_world_bbox(objs: Sequence[bpy.types.Object]) -> tuple[Vector, Vector]:
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    for obj in objs:
        if obj.type != "MESH" or len(obj.data.vertices) == 0:
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            w = mw @ Vector(corner)
            mins.x = min(mins.x, w.x)
            mins.y = min(mins.y, w.y)
            mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x)
            maxs.y = max(maxs.y, w.y)
            maxs.z = max(maxs.z, w.z)
    return mins, maxs


def get_object_triangle_count(obj: bpy.types.Object) -> int:
    if obj.type != "MESH":
        return 0
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def decimate_preserve_uv(obj: bpy.types.Object, max_tris: int) -> bpy.types.Object:
    """Collapse-decimate high-poly scans while keeping existing UVs and materials intact."""
    tri_count = get_object_triangle_count(obj)
    if tri_count <= max_tris or max_tris <= 0:
        return obj
    _select_only(obj)
    dec = obj.modifiers.new(name="V4Decimate", type="DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = max(0.015, min(1.0, max_tris / float(tri_count)))
    dec.delimit = {"UV"}
    bpy.ops.object.modifier_apply(modifier=dec.name)
    return obj


def assign_material(obj: bpy.types.Object, mat: bpy.types.Material) -> None:
    if obj.type != "MESH":
        return
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def join_mesh_objects(
    objs: Sequence[bpy.types.Object],
    name: str,
    mat: bpy.types.Material | None = None,
    smooth_angle_deg: float | None = None,
    recalc_normals: bool = True,
) -> bpy.types.Object:
    """Join meshes cleanly while preserving multi-material slots and UV layers when `mat is None`."""
    valid = [o for o in objs if o is not None and o.type == "MESH" and len(o.data.vertices) > 0]
    if not valid:
        raise RuntimeError(f"join_mesh_objects({name}) received no valid mesh objects")

    for o in valid:
        apply_all_transforms(o)
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        elif o.data.uv_layers.active.name != "UVMap":
            o.data.uv_layers.active.name = "UVMap"

    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    if len(valid) > 1:
        bpy.ops.object.join()

    res = bpy.context.view_layer.objects.active
    res.name = name
    res.data.name = f"{name}_mesh"
    apply_all_transforms(res)
    if recalc_normals:
        recalculate_normals_outside(res)
    if mat is not None:
        assign_material(res, mat)
    if smooth_angle_deg is not None:
        set_smooth_by_angle(res, angle_deg=smooth_angle_deg)
    return res


def place_object_xy(
    obj: bpy.types.Object,
    target_height: float | None = None,
    max_width: float | None = None,
    position: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Center X/Y and seat bottom at `position[2]`, scale cleanly, rotate, and apply transforms."""
    apply_all_transforms(obj)
    mins, maxs = get_world_bbox([obj])
    size = maxs - mins
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    cz = mins.z

    for v in obj.data.vertices:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= cz
    obj.data.update()

    scale = 1.0
    if target_height is not None and size.z > 1e-5:
        scale = target_height / size.z
    if max_width is not None:
        horiz = max(size.x, size.y)
        if horiz * scale > max_width and horiz > 1e-5:
            scale = max_width / horiz

    obj.rotation_mode = "XYZ"
    obj.scale = (scale, scale, scale)
    obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
    obj.location = Vector(position)
    apply_all_transforms(obj)
    return obj


def raycast_ground_object(
    obj: bpy.types.Object,
    ground_obj: bpy.types.Object,
    sink: float = 0.005,
    foot_band_height: float = 0.055,
) -> float:
    """Raycast bottom contact footprint of `obj` onto `ground_obj` so `z = hit_z - sink` (0% floating)."""
    apply_all_transforms(obj)
    apply_all_transforms(ground_obj)

    mins, maxs = get_world_bbox([obj])
    g_mins, g_maxs = get_world_bbox([ground_obj])
    ray_start_z = g_maxs.z + 1.5
    g_inv = ground_obj.matrix_world.inverted()
    g_mw = ground_obj.matrix_world

    # Collect actual lowest contact points (e.g. both heels/soles or stone bases) + bbox bottom center
    sample_xy: list[tuple[float, float]] = [
        ((mins.x + maxs.x) * 0.5, (mins.y + maxs.y) * 0.5),
    ]
    z_cutoff = mins.z + foot_band_height
    low_verts = [v.co for v in obj.data.vertices if v.co.z <= z_cutoff]
    if low_verts:
        step = max(1, len(low_verts) // 24)
        for v in low_verts[::step]:
            sample_xy.append((v.x, v.y))
    else:
        for sx in (mins.x, maxs.x):
            for sy in (mins.y, maxs.y):
                sample_xy.append((sx, sy))

    hit_zs: list[float] = []
    ray_dir_local = (g_inv.to_3x3() @ Vector((0.0, 0.0, -1.0))).normalized()
    for sx, sy in sample_xy:
        origin_world = Vector((sx, sy, ray_start_z))
        origin_local = g_inv @ origin_world
        ok, hit_loc, _normal, _face_idx = ground_obj.ray_cast(origin_local, ray_dir_local)
        if ok:
            hit_world = g_mw @ hit_loc
            hit_zs.append(hit_world.z)

    if not hit_zs:
        target_z = g_maxs.z
    else:
        # Use lower-quartile / min contact height so neither foot ever hovers over slopes
        hit_zs.sort()
        target_z = hit_zs[0]

    delta_z = (target_z - sink) - mins.z
    obj.location.z += delta_z
    apply_all_transforms(obj)
    return target_z - sink


def ensure_uv_map(
    obj: bpy.types.Object,
    island_margin: float = 0.025,
    angle_limit_deg: float = 66.0,
    preserve_existing: bool = True,
) -> str:
    """Guarantee a clean non-overlapping UV map for Cycles baking (preserving MPFB2/CC0 UVs)."""
    if obj.type != "MESH" or len(obj.data.polygons) == 0:
        return "UVMap"

    has_valid_uv = False
    if preserve_existing and len(obj.data.uv_layers) > 0:
        uv_layer = obj.data.uv_layers.active
        if uv_layer and len(uv_layer.data) > 0:
            us = [d.uv.x for d in uv_layer.data[: min(64, len(uv_layer.data))]]
            vs = [d.uv.y for d in uv_layer.data[: min(64, len(uv_layer.data))]]
            if (max(us) - min(us) > 1e-4) or (max(vs) - min(vs) > 1e-4):
                has_valid_uv = True

    if has_valid_uv:
        obj.data.uv_layers.active.name = "UVMap"
        return "UVMap"

    while len(obj.data.uv_layers) > 0:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    uv_layer = obj.data.uv_layers.new(name="UVMap")
    obj.data.uv_layers.active = uv_layer
    uv_layer.active_render = True

    _select_only(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_limit_deg),
        island_margin=max(0.02, island_margin),
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj.data.uv_layers.active.name if obj.data.uv_layers.active else "UVMap"


def make_bmesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat: bpy.types.Material | None = None,
    smooth_angle_deg: float | None = 38.0,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(f"{name}_mesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    (bpy.context.collection or bpy.context.scene.collection).objects.link(obj)
    if mat is not None:
        assign_material(obj, mat)
    if smooth_angle_deg is not None:
        set_smooth_by_angle(obj, angle_deg=smooth_angle_deg)
    return obj


# ---------------------------------------------------------------------------
# Sculpted Natural Biome Terrain & Organic Geometry Primitives
# ---------------------------------------------------------------------------


def sculpt_terrain_island(
    name: str = "habitat_ground",
    mat: bpy.types.Material | None = None,
    radius: float = 1.44,
    base_height: float = 0.17,
    seed: float = 6.0,
    hearth_xy: tuple[float, float] | None = None,
    hearth_radius: float = 0.34,
    hearth_depth: float = 0.04,
    ridge_xy: tuple[float, float] | None = None,
    ridge_height: float = 0.09,
) -> bpy.types.Object:
    """Build an organic multi-tiered rocky/earthen diorama island grounded cleanly at z=0.0."""
    rings = 24
    segs = 72
    bm = bmesh.new()

    def terrain_relief(x: float, y: float, r_norm: float) -> float:
        edge_fade = max(0.0, 1.0 - (r_norm ** 3.6))
        macro = (
            0.032 * math.sin(x * 2.4 + seed) * math.cos(y * 2.1 - seed * 0.4)
            + 0.018 * math.sin((x - y) * 4.3 + seed * 1.7)
            + 0.010 * math.cos((x + y * 1.4) * 7.8 + seed * 0.9)
        )
        pit = 0.0
        if hearth_xy is not None:
            dx = x - hearth_xy[0]
            dy = y - hearth_xy[1]
            d2 = dx * dx + dy * dy
            pit = -hearth_depth * math.exp(-d2 / max(1e-4, (hearth_radius * 0.72) ** 2))
            # Subtle raised earthen berm right around the hearth pit
            berm = (
                hearth_depth
                * 0.32
                * math.exp(-((math.sqrt(d2) - hearth_radius * 1.08) ** 2) / max(1e-4, 0.018))
            )
            pit += berm
        ridge = 0.0
        if ridge_xy is not None:
            rx = x - ridge_xy[0]
            ry = y - ridge_xy[1]
            ridge = ridge_height * math.exp(-(rx * rx + ry * ry) / 0.28)
        # Stepped natural terrace drop near outer rim
        rim_slope = -0.042 * (max(0.0, r_norm - 0.80) / 0.20) ** 1.7
        return edge_fade * (macro + pit + ridge) + rim_slope

    center_top = bm.verts.new(Vector((0.0, 0.0, base_height + terrain_relief(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []

    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        ring_verts = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            # Organic craggy rock-island perimeter (never a pure circle)
            rim_mod = (
                1.0
                + 0.048 * math.sin(ang * 3.0 + seed * 1.1)
                + 0.032 * math.cos(ang * 5.0 - seed * 0.7)
                + 0.018 * math.sin(ang * 9.0 + seed * 2.3)
            )
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            z = base_height + terrain_relief(x, y, rn)
            ring_verts.append(bm.verts.new(Vector((x, y, z))))
        top_rings.append(ring_verts)

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_top, top_rings[0][s], top_rings[0][sn]))

    for ri in range(len(top_rings) - 1):
        r0 = top_rings[ri]
        r1 = top_rings[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

    # Stratified rocky beveled cliff skirt down to z = 0.0
    outer_top = top_rings[-1]
    ledge_upper = []
    ledge_mid = []
    bottom_ring = []
    for idx, v in enumerate(outer_top):
        ang = (2.0 * math.pi * idx) / segs
        strata_jit = 0.016 * math.sin(ang * 11.0 + seed) + 0.010 * math.cos(ang * 17.0)
        ledge_upper.append(
            bm.verts.new(
                Vector(
                    (
                        v.co.x * (1.022 + strata_jit * 0.4),
                        v.co.y * (1.022 + strata_jit * 0.4),
                        max(0.05, v.co.z * 0.74),
                    )
                )
            )
        )
        ledge_mid.append(
            bm.verts.new(
                Vector(
                    (
                        v.co.x * (0.995 - strata_jit * 0.35),
                        v.co.y * (0.995 - strata_jit * 0.35),
                        max(0.02, v.co.z * 0.36),
                    )
                )
            )
        )
        bottom_ring.append(bm.verts.new(Vector((v.co.x * 0.945, v.co.y * 0.945, 0.0))))

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((outer_top[s], ledge_upper[s], ledge_upper[sn], outer_top[sn]))
        bm.faces.new((ledge_upper[s], ledge_mid[s], ledge_mid[sn], ledge_upper[sn]))
        bm.faces.new((ledge_mid[s], bottom_ring[s], bottom_ring[sn], ledge_mid[sn]))

    center_bot = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_bot, bottom_ring[sn], bottom_ring[s]))

    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=42.0)
    apply_all_transforms(obj)
    return obj


def make_faceted_rock(
    name: str,
    radii: Sequence[float],
    center: Sequence[float] = (0.0, 0.0, 0.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    seed: float = 1.0,
    cragginess: float = 0.24,
    subdiv: int = 3,
    flatten_bottom: bool = True,
    stratify_z: float = 0.0,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a chiseled natural stone with believable planar facets & sedimentary strata."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    rx, ry, rz = radii
    for v in bm.verts:
        p = v.co
        n1 = math.sin(p.x * 3.1 + seed * 1.7) * math.cos(p.y * 3.7 - seed)
        n2 = math.sin(p.z * 5.9 + p.x * 4.1 + seed * 2.3) * 0.45
        n3 = math.cos(p.y * 8.3 - p.z * 7.1 + seed * 0.6) * 0.22
        # Quantize slightly to produce crisp natural fractured planes instead of soft blobs
        plane = (n1 + n2 + n3) * cragginess
        strata = stratify_z * math.sin(p.z * 11.0 + seed) * 0.14 if stratify_z > 0.0 else 0.0
        disp = 1.0 + plane + strata
        v.co.x = p.x * rx * disp
        v.co.y = p.y * ry * disp
        v.co.z = p.z * rz * (1.0 + plane * 0.72)
        if flatten_bottom and v.co.z < -rz * 0.42:
            v.co.z = -rz * 0.42

    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    return make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=38.0)


def make_organic_log(
    name: str,
    length: float = 0.38,
    radius_a: float = 0.036,
    radius_b: float = 0.028,
    center: Sequence[float] = (0.0, 0.0, 0.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    seed: float = 1.0,
    segs: int = 16,
    rings: int = 10,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a gnarled, tapered natural wooden log/branch with bark irregularity and beveled ends."""
    bm = bmesh.new()
    ring_verts: list[list[bmesh.types.BMVert]] = []
    for ri in range(rings + 1):
        t = ri / float(rings)
        z = (t - 0.5) * length
        base_r = radius_a + (radius_b - radius_a) * t
        bend_x = math.sin(t * math.pi + seed) * length * 0.035
        bend_y = math.cos(t * math.pi * 1.4 + seed * 1.3) * length * 0.025
        # Slight end-chamfer bevel on tips
        tip_taper = 0.86 if (ri == 0 or ri == rings) else 1.0
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            bark = 1.0 + 0.09 * math.sin(ang * 5.0 + t * 4.0 + seed) + 0.05 * math.cos(ang * 9.0 + seed)
            r = base_r * bark * tip_taper
            row.append(bm.verts.new(Vector((bend_x + math.cos(ang) * r, bend_y + math.sin(ang) * r, z))))
        ring_verts.append(row)

    for ri in range(rings):
        r0 = ring_verts[ri]
        r1 = ring_verts[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bm.faces.new(list(reversed(ring_verts[0])))
    bm.faces.new(ring_verts[-1])

    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    return make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=40.0)


# ---------------------------------------------------------------------------
# Multi-Layer Procedural PBR Shader Library (Blender 5.3.1 Native)
# ---------------------------------------------------------------------------


def _new_material_tree(name: str) -> tuple[bpy.types.Material, bpy.types.NodeTree, bpy.types.Node, bpy.types.Node]:
    mat = bpy.data.materials.new(name=name)
    # Blender 5.3 creates node_tree automatically; ensure it exists without deprecated toggle spam
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (680, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (360, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf, out


def _add_ao_and_pointiness_mix(
    nt: bpy.types.NodeTree,
    base_socket: bpy.types.NodeSocket,
    cavity_hex: str,
    edge_hex: str,
    ao_distance: float = 0.24,
    ao_strength: float = 0.48,
    edge_strength: float = 0.24,
) -> bpy.types.NodeSocket:
    """Layer raytraced cavity Ambient Occlusion darkening + Geometry.Pointiness edge wear."""
    # Cavity darkening via Ambient Occlusion (4 shader samples; full AO is baked separately into ORM R-channel)
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 4
    ao.inputs["Distance"].default_value = ao_distance

    ao_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.18
    ao_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.88
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.inputs["A"].default_value = hex_to_linear_rgba(cavity_hex)
    nt.links.new(base_socket, mix_ao.inputs["B"])

    # Scale AO factor by ao_strength: factor = 1 - ao_strength * (1 - ao)
    inv_ao = nt.nodes.new("ShaderNodeMath")
    inv_ao.operation = "SUBTRACT"
    inv_ao.inputs[0].default_value = 1.0
    nt.links.new(ao_ramp.outputs["Color"], inv_ao.inputs[1])

    mul_ao = nt.nodes.new("ShaderNodeMath")
    mul_ao.operation = "MULTIPLY"
    mul_ao.inputs[1].default_value = ao_strength
    nt.links.new(inv_ao.outputs["Value"], mul_ao.inputs[0])

    fac_ao = nt.nodes.new("ShaderNodeMath")
    fac_ao.operation = "SUBTRACT"
    fac_ao.use_clamp = True
    fac_ao.inputs[0].default_value = 1.0
    nt.links.new(mul_ao.outputs["Value"], fac_ao.inputs[1])

    nt.links.new(fac_ao.outputs["Value"], mix_ao.inputs["Factor"])

    # Convex edge highlight via Geometry.Pointiness
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    pt_ramp = nt.nodes.new("ShaderNodeValToRGB")
    pt_ramp.color_ramp.elements[0].position = 0.51
    pt_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    pt_ramp.color_ramp.elements[1].position = 0.62
    pt_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], pt_ramp.inputs["Fac"])

    edge_mul = nt.nodes.new("ShaderNodeMath")
    edge_mul.operation = "MULTIPLY"
    edge_mul.use_clamp = True
    edge_mul.inputs[1].default_value = edge_strength
    nt.links.new(pt_ramp.outputs["Color"], edge_mul.inputs[0])

    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = "RGBA"
    mix_edge.inputs["B"].default_value = hex_to_linear_rgba(edge_hex)
    nt.links.new(mix_ao.outputs["Result"], mix_edge.inputs["A"])
    nt.links.new(edge_mul.outputs["Value"], mix_edge.inputs["Factor"])
    return mix_edge.outputs["Result"]


def _wire_mapped_roughness(
    nt: bpy.types.NodeTree,
    bsdf: bpy.types.Node,
    fac_socket: bpy.types.NodeSocket,
    r_min: float,
    r_max: float,
) -> None:
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.clamp = True
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 1.0
    mr.inputs["To Min"].default_value = r_min
    mr.inputs["To Max"].default_value = r_max
    nt.links.new(fac_socket, mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])


def _wire_bump(
    nt: bpy.types.NodeTree,
    bsdf: bpy.types.Node,
    height_socket: bpy.types.NodeSocket,
    strength: float,
    distance: float = 0.015,
) -> None:
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    nt.links.new(height_socket, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def make_pbr_rock_material(
    name: str,
    base_hex: str = "#5D5248",
    dark_hex: str = "#2A231E",
    highlight_hex: str = "#8C7D6B",
    scale: float = 7.5,
    roughness_range: tuple[float, float] = (0.64, 0.90),
    bump_strength: float = 0.48,
    coat_weight: float = 0.0,
    stratified: bool = False,
) -> bpy.types.Material:
    """Multi-layer geological rock shader (Noise FBM + Voronoi fractures + AO + Pointiness)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = 0.22

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    if stratified:
        mp.inputs["Scale"].default_value = (1.0, 1.0, 4.2)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.noise_type = "MULTIFRACTAL"
    noise_macro.inputs["Scale"].default_value = scale
    noise_macro.inputs["Detail"].default_value = 10.0
    noise_macro.inputs["Roughness"].default_value = 0.65
    nt.links.new(mp.outputs["Vector"], noise_macro.inputs["Vector"])

    # Domain-warp Voronoi coordinates with Noise so mineral veins & fractures look natural, never geometric
    warp_noise = nt.nodes.new("ShaderNodeTexNoise")
    warp_noise.noise_type = "FBM"
    warp_noise.inputs["Scale"].default_value = scale * 1.15
    warp_noise.inputs["Detail"].default_value = 6.0
    nt.links.new(mp.outputs["Vector"], warp_noise.inputs["Vector"])

    warp_vec = nt.nodes.new("ShaderNodeMix")
    warp_vec.data_type = "VECTOR"
    warp_vec.inputs["Factor"].default_value = 0.36
    nt.links.new(mp.outputs["Vector"], warp_vec.inputs["A"])
    nt.links.new(warp_noise.outputs["Color"], warp_vec.inputs["B"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = scale * 0.95
    nt.links.new(warp_vec.outputs["Result"], vor.inputs["Vector"])

    noise_micro = nt.nodes.new("ShaderNodeTexNoise")
    noise_micro.noise_type = "FBM"
    noise_micro.inputs["Scale"].default_value = scale * 6.5
    noise_micro.inputs["Detail"].default_value = 8.0
    noise_micro.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], noise_micro.inputs["Vector"])

    # Subtle weathered fissure darkening (0.56..1.0) so organic grain dominates instead of polygon tiles
    crack_ramp = nt.nodes.new("ShaderNodeValToRGB")
    crack_ramp.color_ramp.elements[0].position = 0.0
    crack_ramp.color_ramp.elements[0].color = (0.56, 0.56, 0.56, 1.0)
    crack_ramp.color_ramp.elements[1].position = 0.075
    crack_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor.outputs["Distance"], crack_ramp.inputs["Fac"])

    # Blend macro geological strata with fine mineral grain
    grain_blend = nt.nodes.new("ShaderNodeMix")
    grain_blend.data_type = "FLOAT"
    grain_blend.inputs["Factor"].default_value = 0.32
    nt.links.new(noise_macro.outputs["Fac"], grain_blend.inputs["A"])
    nt.links.new(noise_micro.outputs["Fac"], grain_blend.inputs["B"])

    color_ramp = nt.nodes.new("ShaderNodeValToRGB")
    color_ramp.color_ramp.elements[0].position = 0.24
    color_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_mid = color_ramp.color_ramp.elements.new(0.55)
    e_mid.color = hex_to_linear_rgba(base_hex)
    color_ramp.color_ramp.elements[2].position = 0.86
    color_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(highlight_hex)
    nt.links.new(grain_blend.outputs["Result"], color_ramp.inputs["Fac"])

    crack_mix = nt.nodes.new("ShaderNodeMix")
    crack_mix.data_type = "RGBA"
    crack_mix.inputs["A"].default_value = hex_to_linear_rgba(dark_hex)
    nt.links.new(color_ramp.outputs["Color"], crack_mix.inputs["B"])
    nt.links.new(crack_ramp.outputs["Color"], crack_mix.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        crack_mix.outputs["Result"],
        cavity_hex=dark_hex,
        edge_hex=highlight_hex,
        ao_distance=0.28,
        ao_strength=0.48,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise_micro.outputs["Fac"], roughness_range[0], roughness_range[1])

    # Multi-frequency bump height (geological relief + fine mineral grit + subtle warped fissures)
    bump_mix = nt.nodes.new("ShaderNodeMix")
    bump_mix.data_type = "FLOAT"
    bump_mix.inputs["Factor"].default_value = 0.22
    nt.links.new(noise_macro.outputs["Fac"], bump_mix.inputs["A"])
    nt.links.new(crack_ramp.outputs["Color"], bump_mix.inputs["B"])

    bump_fine = nt.nodes.new("ShaderNodeMix")
    bump_fine.data_type = "FLOAT"
    bump_fine.inputs["Factor"].default_value = 0.42
    nt.links.new(bump_mix.outputs["Result"], bump_fine.inputs["A"])
    nt.links.new(noise_micro.outputs["Fac"], bump_fine.inputs["B"])
    _wire_bump(nt, bsdf, bump_fine.outputs["Result"], strength=bump_strength, distance=0.015)
    return mat


def make_pbr_terrain_material(
    name: str,
    soil_hex: str = "#4E3A2A",
    dark_hex: str = "#241912",
    accent_hex: str = "#7A5D42",
    ash_center_xy: tuple[float, float] | None = None,
    ash_radius: float = 0.44,
    scale: float = 4.8,
    roughness_range: tuple[float, float] = (0.76, 0.95),
    bump_strength: float = 0.40,
) -> bpy.types.Material:
    """Natural soil/gravel/pebble terrain shader with optional radial charred campfire ash bed."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")

    n_soil = nt.nodes.new("ShaderNodeTexNoise")
    n_soil.noise_type = "MULTIFRACTAL"
    n_soil.inputs["Scale"].default_value = scale
    n_soil.inputs["Detail"].default_value = 10.0
    n_soil.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], n_soil.inputs["Vector"])

    n_grit = nt.nodes.new("ShaderNodeTexVoronoi")
    n_grit.feature = "F1"
    n_grit.inputs["Scale"].default_value = scale * 6.5
    nt.links.new(tc.outputs["Object"], n_grit.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.24
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_mid = ramp.color_ramp.elements.new(0.54)
    e_mid.color = hex_to_linear_rgba(soil_hex)
    ramp.color_ramp.elements[2].position = 0.84
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(accent_hex)
    nt.links.new(n_soil.outputs["Fac"], ramp.inputs["Fac"])

    col_sock = ramp.outputs["Color"]

    # Optional radial darkened soot/ash zone around campfire hearth
    if ash_center_xy is not None:
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

        dx = nt.nodes.new("ShaderNodeMath")
        dx.operation = "SUBTRACT"
        dx.inputs[1].default_value = ash_center_xy[0]
        nt.links.new(sep.outputs["X"], dx.inputs[0])

        dy = nt.nodes.new("ShaderNodeMath")
        dy.operation = "SUBTRACT"
        dy.inputs[1].default_value = ash_center_xy[1]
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

        # Perturb ash boundary with noise for organic scorch halo
        jitter = nt.nodes.new("ShaderNodeMath")
        jitter.operation = "MULTIPLY"
        jitter.inputs[1].default_value = ash_radius * 0.28
        nt.links.new(n_soil.outputs["Fac"], jitter.inputs[0])

        dist_j = nt.nodes.new("ShaderNodeMath")
        dist_j.operation = "ADD"
        nt.links.new(dist.outputs["Value"], dist_j.inputs[0])
        nt.links.new(jitter.outputs["Value"], dist_j.inputs[1])

        ash_mask = nt.nodes.new("ShaderNodeMapRange")
        ash_mask.clamp = True
        ash_mask.inputs["From Min"].default_value = ash_radius * 0.35
        ash_mask.inputs["From Max"].default_value = ash_radius * 1.18
        ash_mask.inputs["To Min"].default_value = 0.0
        ash_mask.inputs["To Max"].default_value = 1.0
        nt.links.new(dist_j.outputs["Value"], ash_mask.inputs["Value"])

        ash_ramp = nt.nodes.new("ShaderNodeValToRGB")
        ash_ramp.color_ramp.elements[0].position = 0.30
        ash_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#161311")
        ash_ramp.color_ramp.elements[1].position = 0.78
        ash_ramp.color_ramp.elements[1].color = hex_to_linear_rgba("#4A443E")
        nt.links.new(n_grit.outputs["Distance"], ash_ramp.inputs["Fac"])

        mix_ash = nt.nodes.new("ShaderNodeMix")
        mix_ash.data_type = "RGBA"
        nt.links.new(ash_ramp.outputs["Color"], mix_ash.inputs["A"])
        nt.links.new(col_sock, mix_ash.inputs["B"])
        nt.links.new(ash_mask.outputs["Result"], mix_ash.inputs["Factor"])
        col_sock = mix_ash.outputs["Result"]

    final_col = _add_ao_and_pointiness_mix(
        nt,
        col_sock,
        cavity_hex=dark_hex,
        edge_hex=accent_hex,
        ao_distance=0.32,
        ao_strength=0.45,
        edge_strength=0.18,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_soil.outputs["Fac"], roughness_range[0], roughness_range[1])

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.38
    nt.links.new(n_soil.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(n_grit.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=bump_strength, distance=0.014)
    return mat


def make_pbr_wood_material(
    name: str,
    bark_hex: str = "#4D3321",
    core_hex: str = "#7C5638",
    charred_ratio: float = 0.0,
    scale: float = 12.0,
    roughness_range: tuple[float, float] = (0.58, 0.88),
    bump_strength: float = 0.42,
) -> bpy.types.Material:
    """Stretched anisotropic wood grain shader with optional fire-charred soot darkening."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.5, 4.5, 0.85)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.noise_type = "FBM"
    grain.inputs["Scale"].default_value = scale
    grain.inputs["Detail"].default_value = 10.0
    grain.inputs["Roughness"].default_value = 0.64
    grain.inputs["Distortion"].default_value = 1.4
    nt.links.new(mp.outputs["Vector"], grain.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(bark_hex)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba(core_hex)
    nt.links.new(grain.outputs["Fac"], ramp.inputs["Fac"])

    col_sock = ramp.outputs["Color"]
    if charred_ratio > 0.01:
        char_noise = nt.nodes.new("ShaderNodeTexVoronoi")
        char_noise.feature = "DISTANCE_TO_EDGE"
        char_noise.inputs["Scale"].default_value = scale * 2.2
        nt.links.new(tc.outputs["Object"], char_noise.inputs["Vector"])

        mix_char = nt.nodes.new("ShaderNodeMix")
        mix_char.data_type = "RGBA"
        mix_char.inputs["Factor"].default_value = min(0.92, max(0.0, charred_ratio))
        mix_char.inputs["B"].default_value = hex_to_linear_rgba("#141110")
        nt.links.new(col_sock, mix_char.inputs["A"])
        col_sock = mix_char.outputs["Result"]

    final_col = _add_ao_and_pointiness_mix(
        nt,
        col_sock,
        cavity_hex="#18110C",
        edge_hex=core_hex,
        ao_distance=0.18,
        ao_strength=0.44,
        edge_strength=0.20,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, grain.outputs["Fac"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, grain.outputs["Fac"], strength=bump_strength, distance=0.010)
    return mat


def make_pbr_leather_fabric_material(
    name: str,
    base_hex: str = "#6B4429",
    worn_hex: str = "#926440",
    crevice_hex: str = "#2F1B10",
    scale: float = 20.0,
    roughness_range: tuple[float, float] = (0.64, 0.88),
    bump_strength: float = 0.30,
    sheen_weight: float = 0.32,
) -> bpy.types.Material:
    """Weathered tanned leather / rawhide / archaic fabric PBR shader with grain & crease wear."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = sheen_weight
    bsdf.inputs["Sheen Roughness"].default_value = 0.65

    tc = nt.nodes.new("ShaderNodeTexCoord")

    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.noise_type = "FBM"
    n_macro.inputs["Scale"].default_value = scale * 0.35
    n_macro.inputs["Detail"].default_value = 7.0
    n_macro.inputs["Roughness"].default_value = 0.58
    nt.links.new(tc.outputs["Object"], n_macro.inputs["Vector"])

    vor_pores = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_pores.feature = "F1"
    vor_pores.inputs["Scale"].default_value = scale * 3.5
    nt.links.new(tc.outputs["Object"], vor_pores.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(crevice_hex)
    e_mid = ramp.color_ramp.elements.new(0.55)
    e_mid.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.86
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(worn_hex)
    nt.links.new(n_macro.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=crevice_hex,
        edge_hex=worn_hex,
        ao_distance=0.14,
        ao_strength=0.45,
        edge_strength=0.26,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_macro.outputs["Fac"], roughness_range[0], roughness_range[1])

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.45
    nt.links.new(n_macro.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor_pores.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=bump_strength, distance=0.008)
    return mat


def make_pbr_metal_material(
    name: str,
    base_hex: str = "#B58D4C",
    tarnish_hex: str = "#4D3D24",
    metallic: float = 0.92,
    roughness_range: tuple[float, float] = (0.22, 0.54),
    bump_strength: float = 0.20,
    coat_weight: float = 0.0,
) -> bpy.types.Material:
    """Patina metal shader (brass, bronze, cast iron, gold) for Industrial/Digital eras."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat_weight

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "MULTIFRACTAL"
    noise.inputs["Scale"].default_value = 14.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(tarnish_hex)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba(base_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=tarnish_hex,
        edge_hex=base_hex,
        ao_distance=0.16,
        ao_strength=0.40,
        edge_strength=0.32,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, noise.outputs["Fac"], strength=bump_strength, distance=0.006)
    return mat


def make_pbr_ice_glass_material(
    name: str,
    base_hex: str = "#C9ECFF",
    deep_hex: str = "#3E7FA6",
    roughness_range: tuple[float, float] = (0.08, 0.28),
    coat_weight: float = 0.85,
    bump_strength: float = 0.24,
) -> bpy.types.Material:
    """Crystalline glacier ice / glossy mineral / architectural glass shader."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.05
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = 0.08

    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(deep_hex)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba(base_hex)
    nt.links.new(vor.outputs["Distance"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=deep_hex,
        edge_hex="#EFFAFF",
        ao_distance=0.22,
        ao_strength=0.36,
        edge_strength=0.35,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, vor.outputs["Distance"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, vor.outputs["Distance"], strength=bump_strength, distance=0.012)
    return mat


def make_pbr_organic_creature_material(
    name: str,
    base_hex: str = "#6B5742",
    belly_hex: str = "#A89074",
    dark_hex: str = "#2F2318",
    scale: float = 16.0,
    roughness_range: tuple[float, float] = (0.30, 0.65),
    coat_weight: float = 0.40,
    bump_strength: float = 0.34,
) -> bpy.types.Material:
    """Wet scale / carapace / fur-skin organic creature shader for prehistoric wildlife."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = 0.25

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = scale * 2.4
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_mid = ramp.color_ramp.elements.new(0.55)
    e_mid.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.88
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(belly_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=belly_hex,
        ao_distance=0.16,
        ao_strength=0.40,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, vor.outputs["Distance"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, vor.outputs["Distance"], strength=bump_strength, distance=0.008)
    return mat


def make_pbr_ember_charcoal_material(
    name: str,
    char_hex: str = "#16110F",
    ash_hex: str = "#38322E",
    ember_mid_hex: str = "#FF4B0C",
    ember_hot_hex: str = "#FFD048",
    emission_strength: float = 2.8,
    scale: float = 18.0,
) -> bpy.types.Material:
    """Incandescent glowing charcoal bed shader (`Emission Strength > 1.3` for Selective HDR Bloom)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Emission Strength"].default_value = emission_strength

    tc = nt.nodes.new("ShaderNodeTexCoord")

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = scale * 0.45
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    # Base color: dark charcoal crust + pale grey ash pockets
    base_ramp = nt.nodes.new("ShaderNodeValToRGB")
    base_ramp.color_ramp.elements[0].position = 0.35
    base_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(char_hex)
    base_ramp.color_ramp.elements[1].position = 0.78
    base_ramp.color_ramp.elements[1].color = hex_to_linear_rgba(ash_hex)
    nt.links.new(noise.outputs["Fac"], base_ramp.inputs["Fac"])
    nt.links.new(base_ramp.outputs["Color"], bsdf.inputs["Base Color"])

    # Glowing fissure mask: hot ONLY in narrow glowing Voronoi cracks inside charcoal-black coals
    crack_glow = nt.nodes.new("ShaderNodeMapRange")
    crack_glow.clamp = True
    crack_glow.inputs["From Min"].default_value = 0.0
    crack_glow.inputs["From Max"].default_value = 0.14
    crack_glow.inputs["To Min"].default_value = 1.0
    crack_glow.inputs["To Max"].default_value = 0.0
    nt.links.new(vor.outputs["Distance"], crack_glow.inputs["Value"])

    heat_mask = nt.nodes.new("ShaderNodeMath")
    heat_mask.operation = "MULTIPLY"
    heat_mask.use_clamp = True
    nt.links.new(crack_glow.outputs["Result"], heat_mask.inputs[0])
    nt.links.new(noise.outputs["Fac"], heat_mask.inputs[1])

    # Keep ember core vivid crimson-orange without washing out dark charcoal chunks
    heat_boost = nt.nodes.new("ShaderNodeMath")
    heat_boost.operation = "MULTIPLY"
    heat_boost.use_clamp = True
    heat_boost.inputs[1].default_value = 1.35
    nt.links.new(heat_mask.outputs["Value"], heat_boost.inputs[0])

    em_ramp = nt.nodes.new("ShaderNodeValToRGB")
    em_ramp.color_ramp.elements[0].position = 0.16
    em_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    e_mid = em_ramp.color_ramp.elements.new(0.55)
    e_mid.color = hex_to_linear_rgba(ember_mid_hex)
    em_ramp.color_ramp.elements[2].position = 0.92
    em_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(ember_hot_hex)
    nt.links.new(heat_boost.outputs["Value"], em_ramp.inputs["Fac"])
    nt.links.new(em_ramp.outputs["Color"], bsdf.inputs["Emission Color"])

    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], 0.78, 0.96)
    _wire_bump(nt, bsdf, vor.outputs["Distance"], strength=0.55, distance=0.015)
    return mat


# ---------------------------------------------------------------------------
# Tier 1 CC0 Scan Importer (Preserving Authentic PBR Textures & UVMap)
# ---------------------------------------------------------------------------


def import_tier1_cc0_preserve_pbr(
    glb_path: str,
    node_name: str,
    target_height: float | None = None,
    max_width: float | None = None,
    position: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    max_tris: int = 10000,
    min_roughness: float = 0.58,
    override_roughness: float | None = None,
) -> bpy.types.Object:
    """Import a verified Tier 1 CC0/PD scan preserving 100% of original UV & PBR textures."""
    if not os.path.isfile(glb_path):
        raise FileNotFoundError(f"Missing Tier 1 CC0 GLB: {glb_path}")

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]

    meshes = [o for o in imported if o.type == "MESH" and len(o.data.vertices) > 0]
    others = [o for o in imported if o not in meshes]

    for m in meshes:
        mw = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = mw

    for o in others:
        bpy.data.objects.remove(o, do_unlink=True)

    if not meshes:
        raise RuntimeError(f"Tier 1 CC0 GLB contained no mesh objects: {glb_path}")

    joined = join_mesh_objects(meshes, name=node_name, mat=None, smooth_angle_deg=None)
    joined.data.validate(verbose=False)
    set_smooth_shading(joined, True)

    # Ensure stone/artifact materials keep authentic PBR textures while tuning roughness if unmapped
    for mat in joined.data.materials:
        if not mat or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        r_inp = bsdf.inputs.get("Roughness")
        if r_inp is not None and not r_inp.is_linked:
            if override_roughness is not None:
                r_inp.default_value = override_roughness
            elif r_inp.default_value < min_roughness or r_inp.default_value > 0.98:
                r_inp.default_value = min_roughness
        m_inp = bsdf.inputs.get("Metallic")
        if m_inp is not None and not m_inp.is_linked and m_inp.default_value > 0.99:
            # Guard against legacy scans exporting default metallic=1 with no metal map
            m_inp.default_value = 0.0

    decimate_preserve_uv(joined, max_tris=max_tris)
    place_object_xy(
        joined,
        target_height=target_height,
        max_width=max_width,
        position=position,
        rot_deg=rot_deg,
    )
    return joined
