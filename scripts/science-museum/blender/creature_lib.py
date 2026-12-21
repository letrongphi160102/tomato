"""Anatomical Sub-D / BMesh creature modeling & Chapter I multi-layer PBR shader library.

Built on top of `pbr_lib.py` for Tomato Science Museum v4.1 (`V4-MS-07B` Chapter I):
- ZERO metaballs (100% clean manifold quad BMesh lofted cross-sections, Subdivision Surface,
  anatomical surface reliefs, beveled hard plates, and raycast grounding).
- ZERO legacy Blender APIs (`ShaderNodeTexMusgrave`, `use_auto_smooth`, Blender 3.x BSDF names).
- Wet marine / scale / chitin shaders encode specular wetness BOTH in Blender 5.3 `Coat Weight`
  AND in spatially varied low `Roughness` (`0.14-0.38`) + subtle metallic sheen so baked glTF 2.0
  `orm.png` gleams authentically under Three.js `AgXToneMapping` + PMREM with ZERO non-allowlisted
  glTF extensions.
"""

from __future__ import annotations

import math
from typing import Callable, Sequence

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from pbr_lib import (
    _add_ao_and_pointiness_mix,
    _new_material_tree,
    _select_only,
    _wire_bump,
    _wire_mapped_roughness,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    assign_material,
    decimate_preserve_uv,
    get_object_triangle_count,
    hex_to_linear_rgba,
    join_mesh_objects,
    make_bmesh_obj,
    recalculate_normals_outside,
    set_smooth_by_angle,
    set_smooth_shading,
)


# ---------------------------------------------------------------------------
# Parametric Anatomical Lofted BMesh & Sub-D Builders (0 Metaballs!)
# ---------------------------------------------------------------------------


def apply_subsurf(
    obj: bpy.types.Object,
    levels: int = 1,
    smooth_angle_deg: float | None = None,
) -> bpy.types.Object:
    """Apply Catmull-Clark Subdivision Surface cleanly while preserving manifold outward normals."""
    if obj.type != "MESH" or levels <= 0:
        return obj
    _select_only(obj)
    sub = obj.modifiers.new(name="V4Subsurf", type="SUBSURF")
    sub.subdivision_type = "CATMULL_CLARK"
    sub.levels = levels
    sub.render_levels = levels
    bpy.ops.object.modifier_apply(modifier=sub.name)
    recalculate_normals_outside(obj)
    if smooth_angle_deg is not None:
        set_smooth_by_angle(obj, angle_deg=smooth_angle_deg)
    else:
        set_smooth_shading(obj, True)
    return obj


def _parallel_transport_frames(points: Sequence[Vector]) -> list[tuple[Vector, Vector, Vector]]:
    """Compute twist-free orthonormal (tangent, right, up) frames along a 3D spine curve."""
    n = len(points)
    if n < 2:
        raise ValueError("Spine needs at least 2 points")

    tangents: list[Vector] = []
    for i in range(n):
        if i == 0:
            t = points[1] - points[0]
        elif i == n - 1:
            t = points[-1] - points[-2]
        else:
            t = points[i + 1] - points[i - 1]
        if t.length < 1e-6:
            t = Vector((1.0, 0.0, 0.0))
        else:
            t = t.normalized()
        tangents.append(t)

    # Start frame aligned cleanly with world +Z as nominal dorsal "up"
    world_up = Vector((0.0, 0.0, 1.0))
    t0 = tangents[0]
    if abs(t0.dot(world_up)) > 0.94:
        world_up = Vector((0.0, 1.0, 0.0))
    right0 = t0.cross(world_up).normalized()
    up0 = right0.cross(t0).normalized()

    frames: list[tuple[Vector, Vector, Vector]] = [(t0, right0, up0)]
    prev_t, prev_r, prev_u = t0, right0, up0
    for i in range(1, n):
        ti = tangents[i]
        rot = prev_t.rotation_difference(ti)
        ri = (rot @ prev_r).normalized()
        # Gently stabilize dorsal up toward world +Z when spine isn't vertical
        ui = ri.cross(ti).normalized()
        if abs(ti.z) < 0.85:
            up_proj = (Vector((0.0, 0.0, 1.0)) - ti * ti.z)
            if up_proj.length > 1e-4:
                up_proj.normalize()
                if ui.dot(up_proj) > 0.2:
                    ui = (ui * 0.65 + up_proj * 0.35).normalized()
                    ri = ti.cross(ui).normalized()
                    ui = ri.cross(ti).normalized()
        frames.append((ti, ri, ui))
        prev_t, prev_r, prev_u = ti, ri, ui

    return frames


def loft_anatomical_tube(
    name: str,
    points: Sequence[Sequence[float]],
    radii_x: Sequence[float],
    radii_z_top: Sequence[float],
    radii_z_bot: Sequence[float] | None = None,
    segs: int = 20,
    cap_start: bool = True,
    cap_end: bool = True,
    roll_deg: Sequence[float] | None = None,
    profile_fn: Callable[[float, float], tuple[float, float]] | None = None,
    subsurf_levels: int = 0,
    mat: bpy.types.Material | None = None,
    smooth_angle_deg: float | None = None,
) -> bpy.types.Object:
    """Loft a clean manifold quad mesh with independent dorsal/ventral profiles & anatomical reliefs.

    `profile_fn(t, theta)` receives normalized arc parameter `t in [0, 1]` and cross-section angle
    `theta in [0, 2*pi)` (0 = right, pi/2 = dorsal top, pi = left, 3*pi/2 = ventral bottom) and
    returns multiplicative `(mx, mz)` adjustments for muscle chevrons, dorsal keels, armor plates,
    flat bellies, or fur tufts.
    """
    pts = [Vector(p) for p in points]
    n = len(pts)
    if radii_z_bot is None:
        radii_z_bot = radii_z_top
    frames = _parallel_transport_frames(pts)

    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []

    for i in range(n):
        t = i / float(max(1, n - 1))
        tan, right, up = frames[i]
        if roll_deg is not None:
            ang = math.radians(roll_deg[i])
            ca, sa = math.cos(ang), math.sin(ang)
            r_rot = right * ca + up * sa
            u_rot = -right * sa + up * ca
            right, up = r_rot, u_rot

        rx = max(1e-4, float(radii_x[i]))
        rzt = max(1e-4, float(radii_z_top[i]))
        rzb = max(1e-4, float(radii_z_bot[i]))
        p = pts[i]

        row: list[bmesh.types.BMVert] = []
        for s in range(segs):
            theta = (2.0 * math.pi * s) / segs
            ct = math.cos(theta)
            st = math.sin(theta)
            lx = ct * rx
            lz = st * (rzt if st >= 0.0 else rzb)
            if profile_fn is not None:
                mx, mz = profile_fn(t, theta)
                lx *= mx
                lz *= mz
            pos = p + right * lx + up * lz
            row.append(bm.verts.new(pos))
        rings.append(row)

    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_start:
        tan0 = frames[0][0]
        tip0 = pts[0] - tan0 * (0.45 * min(radii_x[0], radii_z_top[0]))
        c0 = bm.verts.new(tip0)
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c0, rings[0][sn], rings[0][s]))

    if cap_end:
        tan_e = frames[-1][0]
        tip_e = pts[-1] + tan_e * (0.45 * min(radii_x[-1], radii_z_top[-1]))
        ce = bm.verts.new(tip_e)
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((ce, rings[-1][s], rings[-1][sn]))

    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=smooth_angle_deg)
    if subsurf_levels > 0:
        apply_subsurf(obj, levels=subsurf_levels, smooth_angle_deg=smooth_angle_deg)
    elif smooth_angle_deg is None:
        set_smooth_shading(obj, True)
    return obj


def make_sculpted_fin_blade(
    name: str,
    root_pts: Sequence[Sequence[float]],
    tip_pts: Sequence[Sequence[float]],
    thickness_root: float = 0.012,
    thickness_tip: float = 0.0025,
    span_steps: int = 5,
    ray_ridges: int = 0,
    ray_amp: float = 0.002,
    mat: bpy.types.Material | None = None,
    double_sided_sheet: bool = False,
) -> bpy.types.Object:
    """Create a swept anatomical fin blade or thin translucent membrane with optional fin-ray ribs."""
    n = len(root_pts)
    if n < 2 or len(tip_pts) != n:
        raise ValueError("root_pts and tip_pts must have matching length >= 2")

    r_vecs = [Vector(p) for p in root_pts]
    t_vecs = [Vector(p) for p in tip_pts]
    bm = bmesh.new()

    if double_sided_sheet:
        # Ultra-thin single-surface sheet (for core glTF alphaMode=BLEND translucent membranes)
        grid: list[list[bmesh.types.BMVert]] = []
        for i in range(n):
            u = i / float(n - 1)
            row: list[bmesh.types.BMVert] = []
            for j in range(span_steps + 1):
                v = j / float(span_steps)
                pos = r_vecs[i].lerp(t_vecs[i], v)
                if ray_ridges > 0:
                    # Subtle wavy fin-ray ripple normal to blade
                    chord = t_vecs[i] - r_vecs[i]
                    tan = (r_vecs[min(n - 1, i + 1)] - r_vecs[max(0, i - 1)])
                    nrm = tan.cross(chord)
                    if nrm.length > 1e-6:
                        nrm.normalize()
                        pos = pos + nrm * (math.sin(u * ray_ridges * math.pi) * ray_amp * math.sin(v * math.pi))
                row.append(bm.verts.new(pos))
            grid.append(row)

        for i in range(n - 1):
            for j in range(span_steps):
                bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))

        obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=None)
        set_smooth_shading(obj, True)
        return obj

    # Solid double-sided aerodynamic fin blade with thick root and tapered thin trailing edge
    top_grid: list[list[bmesh.types.BMVert]] = []
    bot_grid: list[list[bmesh.types.BMVert]] = []
    for i in range(n):
        u = i / float(n - 1)
        tan = r_vecs[min(n - 1, i + 1)] - r_vecs[max(0, i - 1)]
        chord = t_vecs[i] - r_vecs[i]
        nrm = tan.cross(chord)
        if nrm.length < 1e-6:
            nrm = Vector((0.0, 0.0, 1.0))
        else:
            nrm.normalize()

        t_row: list[bmesh.types.BMVert] = []
        b_row: list[bmesh.types.BMVert] = []
        for j in range(span_steps + 1):
            v = j / float(span_steps)
            pos = r_vecs[i].lerp(t_vecs[i], v)
            half_th = (thickness_root * (1.0 - v) + thickness_tip * v) * 0.5
            # Pinch gently at leading/trailing ends
            end_pinch = math.sin(max(0.06, min(0.94, u)) * math.pi) ** 0.35
            half_th *= end_pinch
            if ray_ridges > 0:
                half_th *= 1.0 + 0.25 * abs(math.sin(u * ray_ridges * math.pi)) * math.sin(v * math.pi)
            t_row.append(bm.verts.new(pos + nrm * half_th))
            b_row.append(bm.verts.new(pos - nrm * half_th))
        top_grid.append(t_row)
        bot_grid.append(b_row)

    for i in range(n - 1):
        for j in range(span_steps):
            bm.faces.new((top_grid[i][j], top_grid[i + 1][j], top_grid[i + 1][j + 1], top_grid[i][j + 1]))
            bm.faces.new((bot_grid[i][j], bot_grid[i][j + 1], bot_grid[i + 1][j + 1], bot_grid[i + 1][j]))

    # Stitch outer rim (tip, root, start, end) cleanly
    for i in range(n - 1):
        bm.faces.new((top_grid[i][-1], top_grid[i + 1][-1], bot_grid[i + 1][-1], bot_grid[i][-1]))
        bm.faces.new((bot_grid[i][0], bot_grid[i + 1][0], top_grid[i + 1][0], top_grid[i][0]))
    for j in range(span_steps):
        bm.faces.new((bot_grid[0][j], top_grid[0][j], top_grid[0][j + 1], bot_grid[0][j + 1]))
        bm.faces.new((top_grid[-1][j], bot_grid[-1][j], bot_grid[-1][j + 1], top_grid[-1][j + 1]))

    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=None)
    set_smooth_shading(obj, True)
    return obj


# ---------------------------------------------------------------------------
# Voxel-Remesh Muscle Fusion, Cavity Carving & Hard-Armor Plate Sculptors
# ---------------------------------------------------------------------------


def voxel_fuse_and_sculpt(
    objs: Sequence[bpy.types.Object],
    name: str,
    voxel_size: float = 0.0055,
    smooth_iters: int = 3,
    smooth_factor: float = 0.5,
    displace_strength: float = 0.0,
    displace_scale: float = 0.055,
    target_tris: int = 12000,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Organically fuse anatomical muscles, skull, brow, jaw & fin bases via Blender 5.3 Voxel Remesh.

    Eliminates disconnected tube/toy seams completely, carves optional 3D procedural micro-relief
    (dermal osteoderms / skin grain / fossil porosity), and decimates cleanly to game-ready topology.
    """
    fused = join_mesh_objects(objs, name=name, mat=mat, smooth_angle_deg=None)
    apply_all_transforms(fused)
    recalculate_normals_outside(fused)

    _select_only(fused)
    rem = fused.modifiers.new(name="V4VoxelRemesh", type="REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = max(0.0025, float(voxel_size))
    rem.adaptivity = 0.0
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    if smooth_iters > 0:
        _select_only(fused)
        sm = fused.modifiers.new(name="V4Smooth", type="SMOOTH")
        sm.factor = smooth_factor
        sm.iterations = int(smooth_iters)
        bpy.ops.object.modifier_apply(modifier=sm.name)

    if abs(displace_strength) > 1e-6:
        tex_name = f"__museum_disp_{name}"
        tex = bpy.data.textures.new(tex_name, type="CLOUDS")
        tex.noise_scale = displace_scale
        tex.noise_depth = 3
        _select_only(fused)
        disp = fused.modifiers.new(name="V4Displace", type="DISPLACE")
        disp.texture = tex
        disp.texture_coords = "OBJECT"
        disp.strength = displace_strength
        disp.mid_level = 0.5
        bpy.ops.object.modifier_apply(modifier=disp.name)
        bpy.data.textures.remove(tex)

    if target_tris > 0 and get_object_triangle_count(fused) > target_tris:
        decimate_preserve_uv(fused, max_tris=target_tris)

    recalculate_normals_outside(fused)
    set_smooth_shading(fused, True)
    if mat is not None:
        assign_material(fused, mat)
    return fused


def boolean_carve_cavities(
    base_obj: bpy.types.Object,
    cutter_objs: Sequence[bpy.types.Object],
    smooth_iters: int = 1,
) -> bpy.types.Object:
    """Carve real recessed eye orbits, nostril pits, or jaw hollows into a sculpted mesh."""
    if not cutter_objs:
        return base_obj

    cutter = join_mesh_objects(cutter_objs, name="__museum_bool_cutter__", mat=None)
    apply_all_transforms(cutter)
    recalculate_normals_outside(cutter)

    _select_only(base_obj)
    bmod = base_obj.modifiers.new(name="V4Carve", type="BOOLEAN")
    bmod.operation = "DIFFERENCE"
    bmod.object = cutter
    try:
        bmod.solver = "FLOAT"
    except Exception:
        pass
    try:
        bpy.ops.object.modifier_apply(modifier=bmod.name)
    except Exception:
        try:
            bmod.solver = "EXACT"
            bpy.ops.object.modifier_apply(modifier=bmod.name)
        except Exception:
            base_obj.modifiers.remove(bmod)

    bpy.data.objects.remove(cutter, do_unlink=True)

    if smooth_iters > 0:
        _select_only(base_obj)
        sm = base_obj.modifiers.new(name="V4CarveSmooth", type="SMOOTH")
        sm.factor = 0.35
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier=sm.name)

    recalculate_normals_outside(base_obj)
    set_smooth_shading(base_obj, True)
    return base_obj


def make_angular_armor_plate(
    name: str,
    poly_xy: Sequence[tuple[float, float]],
    thickness: float = 0.016,
    arch_x: float = 0.028,
    arch_y: float = 0.012,
    center: Sequence[float] = (0.0, 0.0, 0.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.0035,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a curved, beveled polygonal dermal bone armor plate (placoderm / cranial shield)."""
    bm = bmesh.new()
    n = len(poly_xy)
    if n < 3:
        raise ValueError("Armor plate needs >= 3 polygon vertices")

    # Compute center for radial dome arching
    cx = sum(p[0] for p in poly_xy) / float(n)
    cy = sum(p[1] for p in poly_xy) / float(n)
    max_rx = max(1e-4, max(abs(p[0] - cx) for p in poly_xy))
    max_ry = max(1e-4, max(abs(p[1] - cy) for p in poly_xy))

    def dome_z(x: float, y: float) -> float:
        nx = (x - cx) / max_rx
        ny = (y - cy) / max_ry
        return -arch_x * (nx * nx) - arch_y * (ny * ny)

    top_center = bm.verts.new(Vector((cx, cy, thickness * 0.52)))
    bot_center = bm.verts.new(Vector((cx, cy, -thickness * 0.48)))

    top_ring = [bm.verts.new(Vector((x, y, dome_z(x, y) + thickness * 0.5))) for x, y in poly_xy]
    bot_ring = [bm.verts.new(Vector((x, y, dome_z(x, y) - thickness * 0.5))) for x, y in poly_xy]

    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((top_center, top_ring[i], top_ring[ni]))
        bm.faces.new((bot_center, bot_ring[ni], bot_ring[i]))
        bm.faces.new((top_ring[i], bot_ring[i], bot_ring[ni], top_ring[ni]))

    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=34.0)
    add_bevel_and_weighted_normals(obj, width=bevel_width, segments=2, angle_deg=34.0)
    return obj


def make_serrated_gnathal_blade(
    name: str,
    root_pts: Sequence[Sequence[float]],
    edge_pts: Sequence[Sequence[float]],
    root_thickness: float = 0.014,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a razor-sharp curved bony guillotine jaw blade with beveled root & keen cutting edge."""
    n = len(root_pts)
    if n < 3 or len(edge_pts) != n:
        raise ValueError("root_pts and edge_pts must have matching length >= 3")

    r_vecs = [Vector(p) for p in root_pts]
    e_vecs = [Vector(p) for p in edge_pts]
    bm = bmesh.new()

    out_root, in_root, out_mid, in_mid, tip_verts = [], [], [], [], []
    for i in range(n):
        tan = r_vecs[min(n - 1, i + 1)] - r_vecs[max(0, i - 1)]
        chord = e_vecs[i] - r_vecs[i]
        nrm = tan.cross(chord)
        if nrm.length < 1e-6:
            nrm = Vector((1.0, 0.0, 0.0))
        else:
            nrm.normalize()

        mid = r_vecs[i].lerp(e_vecs[i], 0.56)
        out_root.append(bm.verts.new(r_vecs[i] + nrm * (root_thickness * 0.5)))
        in_root.append(bm.verts.new(r_vecs[i] - nrm * (root_thickness * 0.5)))
        out_mid.append(bm.verts.new(mid + nrm * (root_thickness * 0.28)))
        in_mid.append(bm.verts.new(mid - nrm * (root_thickness * 0.28)))
        tip_verts.append(bm.verts.new(e_vecs[i]))

    for i in range(n - 1):
        # Outer & inner wedge faces tapering to a razor-sharp cutting crest
        bm.faces.new((out_root[i], out_root[i + 1], out_mid[i + 1], out_mid[i]))
        bm.faces.new((out_mid[i], out_mid[i + 1], tip_verts[i + 1], tip_verts[i]))
        bm.faces.new((in_root[i], in_mid[i], in_mid[i + 1], in_root[i + 1]))
        bm.faces.new((in_mid[i], tip_verts[i], tip_verts[i + 1], in_mid[i + 1]))
        bm.faces.new((in_root[i], in_root[i + 1], out_root[i + 1], out_root[i]))

    # End caps
    bm.faces.new((out_root[0], out_mid[0], in_mid[0], in_root[0]))
    bm.faces.new((out_mid[0], tip_verts[0], in_mid[0]))
    bm.faces.new((in_root[-1], in_mid[-1], out_mid[-1], out_root[-1]))
    bm.faces.new((in_mid[-1], tip_verts[-1], out_mid[-1]))

    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=36.0)
    return obj


def make_fern_frond_spray(
    name: str,
    origin: Sequence[float],
    direction_yaw_deg: float,
    pitch_deg: float = 28.0,
    length: float = 0.26,
    max_width: float = 0.085,
    pinnae_pairs: int = 8,
    arch_drop: float = 0.055,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Build a crisp botanical arching fern frond with central rachis stem & paired diamond leaflets."""
    bm = bmesh.new()
    # Central tapered rachis stem
    steps = pinnae_pairs + 2
    stem_pts = []
    for k in range(steps):
        t = k / float(steps - 1)
        x = t * length
        z = math.sin(t * math.pi * 0.72) * arch_drop - (t ** 2.1) * arch_drop * 0.75
        stem_pts.append(Vector((x, 0.0, z)))

    # Slender diamond-section rachis
    stem_rings = []
    for k, p in enumerate(stem_pts):
        t = k / float(steps - 1)
        r = 0.0045 * (1.0 - 0.72 * t)
        stem_rings.append(
            [
                bm.verts.new(p + Vector((0.0, -r, 0.0))),
                bm.verts.new(p + Vector((0.0, 0.0, r))),
                bm.verts.new(p + Vector((0.0, r, 0.0))),
                bm.verts.new(p + Vector((0.0, 0.0, -r))),
            ]
        )
    for k in range(len(stem_rings) - 1):
        r0, r1 = stem_rings[k], stem_rings[k + 1]
        for s in range(4):
            sn = (s + 1) % 4
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    # Paired arched pinnae leaflets radiating along both sides of the rachis (solid thin blades)
    for i in range(1, pinnae_pairs + 1):
        t = i / float(pinnae_pairs + 1)
        env = math.sin(t * math.pi) ** 0.78
        w = max_width * env
        half_blade = (length / max(3, pinnae_pairs)) * 0.44 * (0.72 + 0.35 * env)
        base = Vector(
            (
                t * length,
                0.0,
                math.sin(t * math.pi * 0.72) * arch_drop - (t ** 2.1) * arch_drop * 0.75,
            )
        )
        for side in (-1.0, 1.0):
            sweep_fwd = half_blade * 0.75
            lift = 0.008 * env
            drop = -0.007 * env
            p0 = base + Vector((-half_blade * 0.32, side * 0.002, 0.0))
            p1 = base + Vector((half_blade * 0.48, side * 0.002, 0.0))
            p_mid_a = base + Vector((sweep_fwd * 0.35 - half_blade * 0.48, side * w * 0.56, lift))
            p_mid_b = base + Vector((sweep_fwd * 0.35 + half_blade * 0.54, side * w * 0.52, lift))
            p_tip = base + Vector((sweep_fwd, side * w, drop))

            # Give 2mm solid thickness so backface culling in WebGL never hides underside of leaves!
            th = Vector((0.0, 0.0, 0.0022))
            v0t, v1t, v2t, v3t, v4t = (bm.verts.new(pt + th) for pt in (p0, p1, p_mid_b, p_tip, p_mid_a))
            v0b, v1b, v2b, v3b, v4b = (bm.verts.new(pt - th) for pt in (p0, p1, p_mid_b, p_tip, p_mid_a))
            if side > 0:
                bm.faces.new((v0t, v1t, v2t, v4t))
                bm.faces.new((v4t, v2t, v3t))
                bm.faces.new((v0b, v4b, v2b, v1b))
                bm.faces.new((v4b, v3b, v2b))
            else:
                bm.faces.new((v0t, v4t, v2t, v1t))
                bm.faces.new((v4t, v3t, v2t))
                bm.faces.new((v0b, v1b, v2b, v4b))
                bm.faces.new((v4b, v2b, v3b))

    rot_m = Euler((0.0, math.radians(-pitch_deg), math.radians(direction_yaw_deg)), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(origin)) @ rot_m, verts=bm.verts)
    return make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=55.0)


def make_eyeball(
    name: str,
    center: Sequence[float],
    radius: float,
    scale_xyz: Sequence[float] = (1.0, 1.0, 1.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=radius)
    for v in bm.verts:
        v.co.x *= scale_xyz[0]
        v.co.y *= scale_xyz[1]
        v.co.z *= scale_xyz[2]
    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=None)
    set_smooth_shading(obj, True)
    return obj


# ---------------------------------------------------------------------------
# Voxel-Remesh Muscle Fusion, Cavity Carving & Hard-Armor Plate Sculptors
# ---------------------------------------------------------------------------


def voxel_fuse_and_sculpt(
    objs: Sequence[bpy.types.Object],
    name: str,
    voxel_size: float = 0.0055,
    smooth_iters: int = 3,
    smooth_factor: float = 0.5,
    displace_strength: float = 0.0,
    displace_scale: float = 0.055,
    target_tris: int = 12000,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Organically fuse anatomical muscles, skull, brow, jaw & fin bases via Blender 5.3 Voxel Remesh.

    Eliminates disconnected tube/toy seams completely, carves optional 3D procedural micro-relief
    (dermal osteoderms / skin grain / fossil porosity), and decimates cleanly to game-ready topology.
    """
    fused = join_mesh_objects(objs, name=name, mat=mat, smooth_angle_deg=None)
    apply_all_transforms(fused)
    recalculate_normals_outside(fused)

    _select_only(fused)
    rem = fused.modifiers.new(name="V4VoxelRemesh", type="REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = max(0.0025, float(voxel_size))
    rem.adaptivity = 0.0
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    if smooth_iters > 0:
        _select_only(fused)
        sm = fused.modifiers.new(name="V4Smooth", type="SMOOTH")
        sm.factor = smooth_factor
        sm.iterations = int(smooth_iters)
        bpy.ops.object.modifier_apply(modifier=sm.name)

    if abs(displace_strength) > 1e-6:
        tex_name = f"__museum_disp_{name}"
        tex = bpy.data.textures.new(tex_name, type="CLOUDS")
        tex.noise_scale = displace_scale
        tex.noise_depth = 3
        _select_only(fused)
        disp = fused.modifiers.new(name="V4Displace", type="DISPLACE")
        disp.texture = tex
        disp.texture_coords = "OBJECT"
        disp.strength = displace_strength
        disp.mid_level = 0.5
        bpy.ops.object.modifier_apply(modifier=disp.name)
        bpy.data.textures.remove(tex)

    if target_tris > 0 and get_object_triangle_count(fused) > target_tris:
        decimate_preserve_uv(fused, max_tris=target_tris)

    recalculate_normals_outside(fused)
    set_smooth_shading(fused, True)
    if mat is not None:
        assign_material(fused, mat)
    return fused


def boolean_carve_cavities(
    base_obj: bpy.types.Object,
    cutter_objs: Sequence[bpy.types.Object],
    smooth_iters: int = 1,
) -> bpy.types.Object:
    """Carve real recessed eye orbits, nostril pits, or jaw hollows into a sculpted mesh."""
    if not cutter_objs:
        return base_obj

    cutter = join_mesh_objects(cutter_objs, name="__museum_bool_cutter__", mat=None)
    apply_all_transforms(cutter)
    recalculate_normals_outside(cutter)

    _select_only(base_obj)
    bmod = base_obj.modifiers.new(name="V4Carve", type="BOOLEAN")
    bmod.operation = "DIFFERENCE"
    bmod.object = cutter
    try:
        bmod.solver = "FLOAT"
    except Exception:
        pass
    try:
        bpy.ops.object.modifier_apply(modifier=bmod.name)
    except Exception:
        try:
            bmod.solver = "EXACT"
            bpy.ops.object.modifier_apply(modifier=bmod.name)
        except Exception:
            base_obj.modifiers.remove(bmod)

    bpy.data.objects.remove(cutter, do_unlink=True)

    if smooth_iters > 0:
        _select_only(base_obj)
        sm = base_obj.modifiers.new(name="V4CarveSmooth", type="SMOOTH")
        sm.factor = 0.35
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier=sm.name)

    recalculate_normals_outside(base_obj)
    set_smooth_shading(base_obj, True)
    return base_obj


def make_angular_armor_plate(
    name: str,
    poly_xy: Sequence[tuple[float, float]],
    thickness: float = 0.016,
    arch_x: float = 0.028,
    arch_y: float = 0.012,
    center: Sequence[float] = (0.0, 0.0, 0.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.0035,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a curved, beveled polygonal dermal bone armor plate (placoderm / cranial shield)."""
    bm = bmesh.new()
    n = len(poly_xy)
    if n < 3:
        raise ValueError("Armor plate needs >= 3 polygon vertices")

    # Compute center for radial dome arching
    cx = sum(p[0] for p in poly_xy) / float(n)
    cy = sum(p[1] for p in poly_xy) / float(n)
    max_rx = max(1e-4, max(abs(p[0] - cx) for p in poly_xy))
    max_ry = max(1e-4, max(abs(p[1] - cy) for p in poly_xy))

    def dome_z(x: float, y: float) -> float:
        nx = (x - cx) / max_rx
        ny = (y - cy) / max_ry
        return -arch_x * (nx * nx) - arch_y * (ny * ny)

    top_center = bm.verts.new(Vector((cx, cy, thickness * 0.52)))
    bot_center = bm.verts.new(Vector((cx, cy, -thickness * 0.48)))

    top_ring = [bm.verts.new(Vector((x, y, dome_z(x, y) + thickness * 0.5))) for x, y in poly_xy]
    bot_ring = [bm.verts.new(Vector((x, y, dome_z(x, y) - thickness * 0.5))) for x, y in poly_xy]

    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((top_center, top_ring[i], top_ring[ni]))
        bm.faces.new((bot_center, bot_ring[ni], bot_ring[i]))
        bm.faces.new((top_ring[i], bot_ring[i], bot_ring[ni], top_ring[ni]))

    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=34.0)
    add_bevel_and_weighted_normals(obj, width=bevel_width, segments=2, angle_deg=34.0)
    return obj


def make_serrated_gnathal_blade(
    name: str,
    root_pts: Sequence[Sequence[float]],
    edge_pts: Sequence[Sequence[float]],
    root_thickness: float = 0.014,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a razor-sharp curved bony guillotine jaw blade with beveled root & keen cutting edge."""
    n = len(root_pts)
    if n < 3 or len(edge_pts) != n:
        raise ValueError("root_pts and edge_pts must have matching length >= 3")

    r_vecs = [Vector(p) for p in root_pts]
    e_vecs = [Vector(p) for p in edge_pts]
    bm = bmesh.new()

    out_root, in_root, out_mid, in_mid, tip_verts = [], [], [], [], []
    for i in range(n):
        tan = r_vecs[min(n - 1, i + 1)] - r_vecs[max(0, i - 1)]
        chord = e_vecs[i] - r_vecs[i]
        nrm = tan.cross(chord)
        if nrm.length < 1e-6:
            nrm = Vector((1.0, 0.0, 0.0))
        else:
            nrm.normalize()

        mid = r_vecs[i].lerp(e_vecs[i], 0.56)
        out_root.append(bm.verts.new(r_vecs[i] + nrm * (root_thickness * 0.5)))
        in_root.append(bm.verts.new(r_vecs[i] - nrm * (root_thickness * 0.5)))
        out_mid.append(bm.verts.new(mid + nrm * (root_thickness * 0.28)))
        in_mid.append(bm.verts.new(mid - nrm * (root_thickness * 0.28)))
        tip_verts.append(bm.verts.new(e_vecs[i]))

    for i in range(n - 1):
        # Outer & inner wedge faces tapering to a razor-sharp cutting crest
        bm.faces.new((out_root[i], out_root[i + 1], out_mid[i + 1], out_mid[i]))
        bm.faces.new((out_mid[i], out_mid[i + 1], tip_verts[i + 1], tip_verts[i]))
        bm.faces.new((in_root[i], in_mid[i], in_mid[i + 1], in_root[i + 1]))
        bm.faces.new((in_mid[i], tip_verts[i], tip_verts[i + 1], in_mid[i + 1]))
        bm.faces.new((in_root[i], in_root[i + 1], out_root[i + 1], out_root[i]))

    # End caps
    bm.faces.new((out_root[0], out_mid[0], in_mid[0], in_root[0]))
    bm.faces.new((out_mid[0], tip_verts[0], in_mid[0]))
    bm.faces.new((in_root[-1], in_mid[-1], out_mid[-1], out_root[-1]))
    bm.faces.new((in_mid[-1], tip_verts[-1], out_mid[-1]))

    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=36.0)
    return obj


# ---------------------------------------------------------------------------
# Multi-Layer Chapter I Procedural PBR Shaders (Blender 5.3.1 Safe)
# ---------------------------------------------------------------------------


def make_pbr_wet_marine_material(
    name: str,
    dorsal_hex: str = "#2F8A99",
    flank_hex: str = "#7ED9DD",
    belly_hex: str = "#CBECEF",
    groove_hex: str = "#164452",
    scale: float = 18.0,
    roughness_range: tuple[float, float] = (0.14, 0.34),
    metallic: float = 0.14,
    coat_weight: float = 0.85,
    bump_strength: float = 0.36,
) -> bpy.types.Material:
    """Wet iridescent marine chordate / fish skin shader (chevron shimmer + low wet roughness)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = 0.10

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Soft organic marine dermal mottling & micro-specular grain (lets 3D sculpted V-myomeres shine!)
    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.noise_type = "FBM"
    noise_macro.inputs["Scale"].default_value = scale * 0.45
    noise_macro.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], noise_macro.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = scale * 1.4
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    # Countershading: rich dorsal tone -> iridescent silver-teal flank -> pale pearl belly
    counter_ramp = nt.nodes.new("ShaderNodeValToRGB")
    counter_ramp.color_ramp.elements[0].position = 0.16
    counter_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(belly_hex)
    e_mid = counter_ramp.color_ramp.elements.new(0.52)
    e_mid.color = hex_to_linear_rgba(flank_hex)
    counter_ramp.color_ramp.elements[2].position = 0.84
    counter_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(dorsal_hex)
    nt.links.new(sep.outputs["Z"], counter_ramp.inputs["Fac"])

    mix_mottle = nt.nodes.new("ShaderNodeMix")
    mix_mottle.data_type = "RGBA"
    mix_mottle.inputs["A"].default_value = hex_to_linear_rgba(groove_hex)
    nt.links.new(counter_ramp.outputs["Color"], mix_mottle.inputs["B"])

    mottle_ramp = nt.nodes.new("ShaderNodeMapRange")
    mottle_ramp.clamp = True
    mottle_ramp.inputs["From Min"].default_value = 0.18
    mottle_ramp.inputs["From Max"].default_value = 0.82
    mottle_ramp.inputs["To Min"].default_value = 0.72
    mottle_ramp.inputs["To Max"].default_value = 1.0
    nt.links.new(noise_macro.outputs["Fac"], mottle_ramp.inputs["Value"])
    nt.links.new(mottle_ramp.outputs["Result"], mix_mottle.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_mottle.outputs["Result"],
        cavity_hex=groove_hex,
        edge_hex=belly_hex,
        ao_distance=0.14,
        ao_strength=0.52,
        edge_strength=0.30,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], roughness_range[0], roughness_range[1])

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.50
    nt.links.new(noise_macro.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(noise.outputs["Fac"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=bump_strength * 0.75, distance=0.006)
    return mat


def make_gltf_translucent_fin_material(
    name: str = "PBR_pikaia_dorsal_fin",
    color_hex: str = "#84EAEB",
    alpha: float = 0.48,
    roughness: float = 0.16,
    metallic: float = 0.08,
) -> bpy.types.Material:
    """Core glTF 2.0 `alphaMode=BLEND` translucent fin membrane (zero extra extensions!)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha
    # Strict core glTF 2.0 defaults -> zero KHR_materials_ior / clearcoat / transmission!
    bsdf.inputs["IOR"].default_value = 1.5
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.0
    bsdf.inputs["Emission Strength"].default_value = 0.0
    if hasattr(mat, "blend_method"):
        try:
            mat.blend_method = "BLEND"
        except Exception:
            pass
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = False
    return mat


def make_pbr_chitin_material(
    name: str,
    base_hex: str = "#7A4222",
    amber_hex: str = "#BD793E",
    dark_hex: str = "#2A140A",
    scale: float = 16.0,
    roughness_range: tuple[float, float] = (0.16, 0.38),
    metallic: float = 0.12,
    coat_weight: float = 0.78,
    bump_strength: float = 0.30,
) -> bpy.types.Material:
    """Glossy wet arthropod chitin / carapace shader (Anomalocaris, Arthropleura)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = 0.14

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "MULTIFRACTAL"
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = scale * 2.8
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = ramp.color_ramp.elements.new(0.56)
    e_m.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.86
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(amber_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=amber_hex,
        ao_distance=0.14,
        ao_strength=0.52,
        edge_strength=0.34,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], roughness_range[0], roughness_range[1])

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.35
    nt.links.new(noise.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=bump_strength, distance=0.007)
    return mat


def make_pbr_rhombic_scale_material(
    name: str,
    olive_hex: str = "#4E5F36",
    bronze_hex: str = "#8C7B48",
    belly_hex: str = "#B4A67C",
    dark_hex: str = "#222C18",
    scale: float = 34.0,
    roughness_range: tuple[float, float] = (0.16, 0.38),
    coat_weight: float = 0.80,
    bump_strength: float = 0.44,
) -> bpy.types.Material:
    """Wet diamond rhombic scale shader for Tiktaalik roseae (45-deg Voronoi scales + countershading)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Coat Weight"].default_value = coat_weight
    bsdf.inputs["Coat Roughness"].default_value = 0.14

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Rotate object coordinates 45 degrees & use Manhattan/F1 Voronoi for crisp rhombic diamond fish scales!
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, math.radians(45.0), math.radians(45.0))
    mp.inputs["Scale"].default_value = (1.3, 1.3, 1.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    vor_scale = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_scale.feature = "DISTANCE_TO_EDGE"
    vor_scale.distance = "MANHATTAN"
    vor_scale.inputs["Scale"].default_value = scale
    vor_scale.inputs["Randomness"].default_value = 0.22
    nt.links.new(mp.outputs["Vector"], vor_scale.inputs["Vector"])

    mottle = nt.nodes.new("ShaderNodeTexNoise")
    mottle.noise_type = "FBM"
    mottle.inputs["Scale"].default_value = 9.5
    mottle.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], mottle.inputs["Vector"])

    # Dorsal olive-bronze mottled back -> paler warm belly
    dorsal_ramp = nt.nodes.new("ShaderNodeValToRGB")
    dorsal_ramp.color_ramp.elements[0].position = 0.28
    dorsal_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = dorsal_ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(olive_hex)
    dorsal_ramp.color_ramp.elements[2].position = 0.82
    dorsal_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(bronze_hex)
    nt.links.new(mottle.outputs["Fac"], dorsal_ramp.inputs["Fac"])

    belly_mask = nt.nodes.new("ShaderNodeMapRange")
    belly_mask.clamp = True
    belly_mask.inputs["From Min"].default_value = 0.14
    belly_mask.inputs["From Max"].default_value = 0.44
    belly_mask.inputs["To Min"].default_value = 0.0
    belly_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], belly_mask.inputs["Value"])

    mix_belly = nt.nodes.new("ShaderNodeMix")
    mix_belly.data_type = "RGBA"
    mix_belly.inputs["A"].default_value = hex_to_linear_rgba(belly_hex)
    nt.links.new(dorsal_ramp.outputs["Color"], mix_belly.inputs["B"])
    nt.links.new(belly_mask.outputs["Result"], mix_belly.inputs["Factor"])

    # Darken scale seam edges slightly so each rhombic scale reads sharply
    seam_mask = nt.nodes.new("ShaderNodeMapRange")
    seam_mask.clamp = True
    seam_mask.inputs["From Min"].default_value = 0.0
    seam_mask.inputs["From Max"].default_value = 0.18
    seam_mask.inputs["To Min"].default_value = 0.55
    seam_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(vor_scale.outputs["Distance"], seam_mask.inputs["Value"])

    mix_seam = nt.nodes.new("ShaderNodeMix")
    mix_seam.data_type = "RGBA"
    mix_seam.inputs["A"].default_value = hex_to_linear_rgba(dark_hex)
    nt.links.new(mix_belly.outputs["Result"], mix_seam.inputs["B"])
    nt.links.new(seam_mask.outputs["Result"], mix_seam.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_seam.outputs["Result"],
        cavity_hex=dark_hex,
        edge_hex=bronze_hex,
        ao_distance=0.16,
        ao_strength=0.44,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    # Smooth wet scale crowns, rougher scale crevices
    r_inv = nt.nodes.new("ShaderNodeMapRange")
    r_inv.clamp = True
    r_inv.inputs["From Min"].default_value = 0.0
    r_inv.inputs["From Max"].default_value = 0.35
    r_inv.inputs["To Min"].default_value = roughness_range[1]
    r_inv.inputs["To Max"].default_value = roughness_range[0]
    nt.links.new(vor_scale.outputs["Distance"], r_inv.inputs["Value"])
    nt.links.new(r_inv.outputs["Result"], bsdf.inputs["Roughness"])

    _wire_bump(nt, bsdf, vor_scale.outputs["Distance"], strength=bump_strength, distance=0.008)
    return mat


def make_pbr_fur_material(
    name: str,
    base_hex: str = "#634E3E",
    tip_hex: str = "#9B836B",
    dark_hex: str = "#2A1F17",
    belly_hex: str = "#B8A28B",
    scale: float = 28.0,
    roughness_range: tuple[float, float] = (0.62, 0.88),
    bump_strength: float = 0.42,
) -> bpy.types.Material:
    """Anisotropic combed mammalian fur shader for Purgatorius (fine hair-strand normal + tonal depth)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.45
    bsdf.inputs["Sheen Roughness"].default_value = 0.60

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Stretch noise strongly along X (head-to-tail axis) for fine combed fur strands!
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.45, 4.8, 4.8)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    hair_strands = nt.nodes.new("ShaderNodeTexNoise")
    hair_strands.noise_type = "FBM"
    hair_strands.inputs["Scale"].default_value = scale
    hair_strands.inputs["Detail"].default_value = 12.0
    hair_strands.inputs["Roughness"].default_value = 0.72
    hair_strands.inputs["Distortion"].default_value = 0.45
    nt.links.new(mp.outputs["Vector"], hair_strands.inputs["Vector"])

    macro_coat = nt.nodes.new("ShaderNodeTexNoise")
    macro_coat.noise_type = "FBM"
    macro_coat.inputs["Scale"].default_value = 6.5
    macro_coat.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], macro_coat.inputs["Vector"])

    blend_f = nt.nodes.new("ShaderNodeMix")
    blend_f.data_type = "FLOAT"
    blend_f.inputs["Factor"].default_value = 0.45
    nt.links.new(hair_strands.outputs["Fac"], blend_f.inputs["A"])
    nt.links.new(macro_coat.outputs["Fac"], blend_f.inputs["B"])

    fur_ramp = nt.nodes.new("ShaderNodeValToRGB")
    fur_ramp.color_ramp.elements[0].position = 0.24
    fur_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = fur_ramp.color_ramp.elements.new(0.54)
    e_m.color = hex_to_linear_rgba(base_hex)
    fur_ramp.color_ramp.elements[2].position = 0.84
    fur_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(tip_hex)
    nt.links.new(blend_f.outputs["Result"], fur_ramp.inputs["Fac"])

    belly_mask = nt.nodes.new("ShaderNodeMapRange")
    belly_mask.clamp = True
    belly_mask.inputs["From Min"].default_value = 0.18
    belly_mask.inputs["From Max"].default_value = 0.48
    belly_mask.inputs["To Min"].default_value = 0.0
    belly_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], belly_mask.inputs["Value"])

    mix_belly = nt.nodes.new("ShaderNodeMix")
    mix_belly.data_type = "RGBA"
    mix_belly.inputs["A"].default_value = hex_to_linear_rgba(belly_hex)
    nt.links.new(fur_ramp.outputs["Color"], mix_belly.inputs["B"])
    nt.links.new(belly_mask.outputs["Result"], mix_belly.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_belly.outputs["Result"],
        cavity_hex=dark_hex,
        edge_hex=tip_hex,
        ao_distance=0.12,
        ao_strength=0.45,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, hair_strands.outputs["Fac"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, hair_strands.outputs["Fac"], strength=bump_strength, distance=0.006)
    return mat


def make_pbr_glossy_eye_material(
    name: str,
    iris_hex: str = "#16110D",
    rim_hex: str = "#38281B",
    roughness: float = 0.08,
) -> bpy.types.Material:
    """Bright glossy animal eye material (dark wet cornea + subtle iris highlight)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.05
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Coat Weight"].default_value = 1.0
    bsdf.inputs["Coat Roughness"].default_value = 0.04

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.48
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(iris_hex)
    ramp.color_ramp.elements[1].position = 0.60
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba(rim_hex)
    nt.links.new(geom.outputs["Pointiness"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_pbr_mossy_bark_material(
    name: str,
    bark_hex: str = "#3E2B1E",
    bark_hi_hex: str = "#684B34",
    moss_hex: str = "#3B5E30",
    moss_hi_hex: str = "#6B8E4A",
    moss_amount: float = 0.48,
    scale: float = 11.0,
) -> bpy.types.Material:
    """Deeply furrowed ancient bark blended with damp emerald moss patches on upward-facing surfaces."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.2, 4.2, 0.9)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    bark_noise = nt.nodes.new("ShaderNodeTexNoise")
    bark_noise.noise_type = "MULTIFRACTAL"
    bark_noise.inputs["Scale"].default_value = scale
    bark_noise.inputs["Detail"].default_value = 10.0
    bark_noise.inputs["Distortion"].default_value = 1.2
    nt.links.new(mp.outputs["Vector"], bark_noise.inputs["Vector"])

    moss_noise = nt.nodes.new("ShaderNodeTexNoise")
    moss_noise.noise_type = "FBM"
    moss_noise.inputs["Scale"].default_value = scale * 0.65
    moss_noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], moss_noise.inputs["Vector"])

    bark_ramp = nt.nodes.new("ShaderNodeValToRGB")
    bark_ramp.color_ramp.elements[0].position = 0.25
    bark_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#1B120C")
    e_bm = bark_ramp.color_ramp.elements.new(0.55)
    e_bm.color = hex_to_linear_rgba(bark_hex)
    bark_ramp.color_ramp.elements[2].position = 0.85
    bark_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(bark_hi_hex)
    nt.links.new(bark_noise.outputs["Fac"], bark_ramp.inputs["Fac"])

    moss_ramp = nt.nodes.new("ShaderNodeValToRGB")
    moss_ramp.color_ramp.elements[0].position = 0.28
    moss_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(moss_hex)
    moss_ramp.color_ramp.elements[1].position = 0.78
    moss_ramp.color_ramp.elements[1].color = hex_to_linear_rgba(moss_hi_hex)
    nt.links.new(moss_noise.outputs["Fac"], moss_ramp.inputs["Fac"])

    # Upward normal * noise controls natural damp moss colonization
    up_mask = nt.nodes.new("ShaderNodeMapRange")
    up_mask.clamp = True
    up_mask.inputs["From Min"].default_value = 0.25
    up_mask.inputs["From Max"].default_value = 0.82
    up_mask.inputs["To Min"].default_value = 0.0
    up_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep_n.outputs["Z"], up_mask.inputs["Value"])

    mul_m = nt.nodes.new("ShaderNodeMath")
    mul_m.operation = "MULTIPLY"
    mul_m.use_clamp = True
    nt.links.new(up_mask.outputs["Result"], mul_m.inputs[0])
    nt.links.new(moss_noise.outputs["Fac"], mul_m.inputs[1])

    moss_fac = nt.nodes.new("ShaderNodeMapRange")
    moss_fac.clamp = True
    moss_fac.inputs["From Min"].default_value = max(0.05, 0.62 - moss_amount * 0.55)
    moss_fac.inputs["From Max"].default_value = min(0.95, 0.86 - moss_amount * 0.35)
    moss_fac.inputs["To Min"].default_value = 0.0
    moss_fac.inputs["To Max"].default_value = 0.92
    nt.links.new(mul_m.outputs["Value"], moss_fac.inputs["Value"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    nt.links.new(bark_ramp.outputs["Color"], mix_col.inputs["A"])
    nt.links.new(moss_ramp.outputs["Color"], mix_col.inputs["B"])
    nt.links.new(moss_fac.outputs["Result"], mix_col.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_col.outputs["Result"],
        cavity_hex="#15100B",
        edge_hex=bark_hi_hex,
        ao_distance=0.18,
        ao_strength=0.48,
        edge_strength=0.18,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, bark_noise.outputs["Fac"], 0.62, 0.92)
    _wire_bump(nt, bsdf, bark_noise.outputs["Fac"], strength=0.52, distance=0.014)
    return mat


def make_pbr_fern_foliage_material(
    name: str,
    dark_hex: str = "#1C3B22",
    base_hex: str = "#326434",
    tip_hex: str = "#6FA44E",
    roughness_range: tuple[float, float] = (0.38, 0.64),
) -> bpy.types.Material:
    """Lush botanical fern/Archaeopteris frond shader with vein micro-bump and waxy leaf sheen."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = 0.25
    bsdf.inputs["Coat Roughness"].default_value = 0.30

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = 18.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.24
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.85
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(tip_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=tip_hex,
        ao_distance=0.14,
        ao_strength=0.38,
        edge_strength=0.25,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, noise.outputs["Fac"], strength=0.24, distance=0.005)
    return mat


def make_pbr_stromatolite_material(
    name: str,
    mineral_hex: str = "#2F5852",
    biofilm_hex: str = "#3E9B80",
    highlight_hex: str = "#84C8AE",
    dark_hex: str = "#142B29",
) -> bpy.types.Material:
    """Concentric mineral-banded stromatolite dome + wet cyanobacterial emerald biofilm."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.04
    bsdf.inputs["Coat Weight"].default_value = 0.72
    bsdf.inputs["Coat Roughness"].default_value = 0.16

    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Z"
    wave.inputs["Scale"].default_value = 9.5
    wave.inputs["Distortion"].default_value = 4.2
    wave.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = 18.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    blend = nt.nodes.new("ShaderNodeMix")
    blend.data_type = "FLOAT"
    blend.inputs["Factor"].default_value = 0.34
    nt.links.new(wave.outputs["Fac"], blend.inputs["A"])
    nt.links.new(noise.outputs["Fac"], blend.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e1 = ramp.color_ramp.elements.new(0.48)
    e1.color = hex_to_linear_rgba(mineral_hex)
    e2 = ramp.color_ramp.elements.new(0.74)
    e2.color = hex_to_linear_rgba(biofilm_hex)
    ramp.color_ramp.elements[3].position = 0.92
    ramp.color_ramp.elements[3].color = hex_to_linear_rgba(highlight_hex)
    nt.links.new(blend.outputs["Result"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=highlight_hex,
        ao_distance=0.18,
        ao_strength=0.48,
        edge_strength=0.28,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, blend.outputs["Result"], 0.18, 0.44)
    _wire_bump(nt, bsdf, blend.outputs["Result"], strength=0.45, distance=0.012)
    return mat


def make_pbr_burgess_fossil_material(name: str = "Cambrian_SilverFossil") -> bpy.types.Material:
    """Silvery carbon-film soft-body Burgess Shale fossil sheen contrasting dark charcoal slate."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.62
    bsdf.inputs["Coat Weight"].default_value = 0.45
    bsdf.inputs["Coat Roughness"].default_value = 0.22

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = 26.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#6E7B82")
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba("#D6E4EA")
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex="#2D353A",
        edge_hex="#EDF6FA",
        ao_distance=0.08,
        ao_strength=0.35,
        edge_strength=0.42,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], 0.20, 0.42)
    _wire_bump(nt, bsdf, noise.outputs["Fac"], strength=0.22, distance=0.005)
    return mat


def make_pbr_volcanic_meteor_material(
    name: str = "Paleocene_ChicxulubMeteor",
    emission_strength: float = 2.6,
    scale: float = 8.5,
) -> bpy.types.Material:
    """Scorched pitted iron-basalt meteorite with HDR incandescent orange-red lava fissure veins."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.16
    bsdf.inputs["Emission Strength"].default_value = emission_strength

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Domain-warped Voronoi edge cracks for dramatic molten magma veins!
    warp_n = nt.nodes.new("ShaderNodeTexNoise")
    warp_n.noise_type = "FBM"
    warp_n.inputs["Scale"].default_value = scale * 0.85
    warp_n.inputs["Detail"].default_value = 7.0
    nt.links.new(tc.outputs["Object"], warp_n.inputs["Vector"])

    warp_v = nt.nodes.new("ShaderNodeMix")
    warp_v.data_type = "VECTOR"
    warp_v.inputs["Factor"].default_value = 0.32
    nt.links.new(tc.outputs["Object"], warp_v.inputs["A"])
    nt.links.new(warp_n.outputs["Color"], warp_v.inputs["B"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = scale * 0.72
    nt.links.new(warp_v.outputs["Result"], vor.inputs["Vector"])

    crust_n = nt.nodes.new("ShaderNodeTexNoise")
    crust_n.noise_type = "MULTIFRACTAL"
    crust_n.inputs["Scale"].default_value = scale * 2.4
    crust_n.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Object"], crust_n.inputs["Vector"])

    # Scorched dark basalt & oxidized iron crust
    base_ramp = nt.nodes.new("ShaderNodeValToRGB")
    base_ramp.color_ramp.elements[0].position = 0.22
    base_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#120E0D")
    e_m = base_ramp.color_ramp.elements.new(0.58)
    e_m.color = hex_to_linear_rgba("#29211E")
    base_ramp.color_ramp.elements[2].position = 0.88
    base_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#4A362C")
    nt.links.new(crust_n.outputs["Fac"], base_ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        base_ramp.outputs["Color"],
        cavity_hex="#090707",
        edge_hex="#5A453A",
        ao_distance=0.18,
        ao_strength=0.45,
        edge_strength=0.25,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    # Narrow glowing lava cracks (HDR > 1.5 triggers Selective Bloom cleanly!)
    crack_mask = nt.nodes.new("ShaderNodeMapRange")
    crack_mask.clamp = True
    crack_mask.inputs["From Min"].default_value = 0.0
    crack_mask.inputs["From Max"].default_value = 0.095
    crack_mask.inputs["To Min"].default_value = 1.0
    crack_mask.inputs["To Max"].default_value = 0.0
    nt.links.new(vor.outputs["Distance"], crack_mask.inputs["Value"])

    heat_var = nt.nodes.new("ShaderNodeMapRange")
    heat_var.clamp = True
    heat_var.inputs["From Min"].default_value = 0.25
    heat_var.inputs["From Max"].default_value = 0.78
    heat_var.inputs["To Min"].default_value = 0.35
    heat_var.inputs["To Max"].default_value = 1.0
    nt.links.new(warp_n.outputs["Fac"], heat_var.inputs["Value"])

    heat_mul = nt.nodes.new("ShaderNodeMath")
    heat_mul.operation = "MULTIPLY"
    heat_mul.use_clamp = True
    nt.links.new(crack_mask.outputs["Result"], heat_mul.inputs[0])
    nt.links.new(heat_var.outputs["Result"], heat_mul.inputs[1])

    em_ramp = nt.nodes.new("ShaderNodeValToRGB")
    em_ramp.color_ramp.elements[0].position = 0.14
    em_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    e1 = em_ramp.color_ramp.elements.new(0.45)
    e1.color = hex_to_linear_rgba("#D92606")
    e2 = em_ramp.color_ramp.elements.new(0.76)
    e2.color = hex_to_linear_rgba("#FF6B14")
    em_ramp.color_ramp.elements[3].position = 0.96
    em_ramp.color_ramp.elements[3].color = hex_to_linear_rgba("#FFD65E")
    nt.links.new(heat_mul.outputs["Value"], em_ramp.inputs["Fac"])
    nt.links.new(em_ramp.outputs["Color"], bsdf.inputs["Emission Color"])

    _wire_mapped_roughness(nt, bsdf, crust_n.outputs["Fac"], 0.42, 0.86)

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.45
    nt.links.new(crust_n.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.62, distance=0.016)
    return mat


def make_pbr_fossil_bone_material(
    name: str = "Paleocene_FossilBone",
    ivory_hex: str = "#B9A484",
    weathered_hex: str = "#7A644B",
    crevice_hex: str = "#32261C",
) -> bpy.types.Material:
    """Weathered fossilized T. rex ivory-brown bone with fine longitudinal Haversian grain."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.6, 3.8, 1.6)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "MULTIFRACTAL"
    noise.inputs["Scale"].default_value = 14.0
    noise.inputs["Detail"].default_value = 10.0
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 12.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(crevice_hex)
    e_m = ramp.color_ramp.elements.new(0.54)
    e_m.color = hex_to_linear_rgba(weathered_hex)
    ramp.color_ramp.elements[2].position = 0.85
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(ivory_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=crevice_hex,
        edge_hex="#D6C4A6",
        ao_distance=0.16,
        ao_strength=0.50,
        edge_strength=0.28,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], 0.56, 0.86)

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.25
    nt.links.new(noise.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.40, distance=0.010)
    return mat


def make_pbr_river_predator_scale_material(
    name: str = "Tiktaalik_RiverCamoScales",
    scale: float = 36.0,
) -> bpy.types.Material:
    """Museum-realistic dappled muddy-olive / charcoal-spotted wet rhombic fish scales for Tiktaalik."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.06
    bsdf.inputs["Coat Weight"].default_value = 0.88
    bsdf.inputs["Coat Roughness"].default_value = 0.12

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # 45-deg rotated Manhattan Voronoi -> tight interlocking rhombic ganoid fish scales
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, math.radians(45.0), math.radians(45.0))
    mp.inputs["Scale"].default_value = (1.35, 1.35, 1.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    vor_scale = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_scale.feature = "DISTANCE_TO_EDGE"
    vor_scale.distance = "MANHATTAN"
    vor_scale.inputs["Scale"].default_value = scale
    vor_scale.inputs["Randomness"].default_value = 0.18
    nt.links.new(mp.outputs["Vector"], vor_scale.inputs["Vector"])

    # Organic riverbed camouflage mottling (alligator-gar / lungfish dark blotches over olive-ochre!)
    camo_macro = nt.nodes.new("ShaderNodeTexNoise")
    camo_macro.noise_type = "MULTIFRACTAL"
    camo_macro.inputs["Scale"].default_value = 8.5
    camo_macro.inputs["Detail"].default_value = 9.0
    camo_macro.inputs["Distortion"].default_value = 0.85
    nt.links.new(tc.outputs["Object"], camo_macro.inputs["Vector"])

    spots = nt.nodes.new("ShaderNodeTexVoronoi")
    spots.feature = "F1"
    spots.inputs["Scale"].default_value = 13.5
    nt.links.new(tc.outputs["Object"], spots.inputs["Vector"])

    camo_ramp = nt.nodes.new("ShaderNodeValToRGB")
    camo_ramp.color_ramp.elements[0].position = 0.25
    camo_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#1A1F14")  # dark charcoal-olive blotch
    e1 = camo_ramp.color_ramp.elements.new(0.52)
    e1.color = hex_to_linear_rgba("#3D472B")  # muted swampy river olive
    e2 = camo_ramp.color_ramp.elements.new(0.76)
    e2.color = hex_to_linear_rgba("#6E653E")  # warm mud-bronze flank
    camo_ramp.color_ramp.elements[3].position = 0.92
    camo_ramp.color_ramp.elements[3].color = hex_to_linear_rgba("#92865A")  # ochre highlight
    nt.links.new(camo_macro.outputs["Fac"], camo_ramp.inputs["Fac"])

    # Subtle dark alligator-gar dorsal spots
    spot_mask = nt.nodes.new("ShaderNodeMapRange")
    spot_mask.clamp = True
    spot_mask.inputs["From Min"].default_value = 0.14
    spot_mask.inputs["From Max"].default_value = 0.34
    spot_mask.inputs["To Min"].default_value = 0.55
    spot_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(spots.outputs["Distance"], spot_mask.inputs["Value"])

    mix_spots = nt.nodes.new("ShaderNodeMix")
    mix_spots.data_type = "RGBA"
    mix_spots.inputs["A"].default_value = hex_to_linear_rgba("#161A11")
    nt.links.new(camo_ramp.outputs["Color"], mix_spots.inputs["B"])
    nt.links.new(spot_mask.outputs["Result"], mix_spots.inputs["Factor"])

    # Pale sandy-cream countershaded underside
    belly_mask = nt.nodes.new("ShaderNodeMapRange")
    belly_mask.clamp = True
    belly_mask.inputs["From Min"].default_value = 0.12
    belly_mask.inputs["From Max"].default_value = 0.42
    belly_mask.inputs["To Min"].default_value = 0.0
    belly_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], belly_mask.inputs["Value"])

    mix_belly = nt.nodes.new("ShaderNodeMix")
    mix_belly.data_type = "RGBA"
    mix_belly.inputs["A"].default_value = hex_to_linear_rgba("#A89A74")
    nt.links.new(mix_spots.outputs["Result"], mix_belly.inputs["B"])
    nt.links.new(belly_mask.outputs["Result"], mix_belly.inputs["Factor"])

    # Crisp dark scale seams
    seam_mask = nt.nodes.new("ShaderNodeMapRange")
    seam_mask.clamp = True
    seam_mask.inputs["From Min"].default_value = 0.0
    seam_mask.inputs["From Max"].default_value = 0.18
    seam_mask.inputs["To Min"].default_value = 0.48
    seam_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(vor_scale.outputs["Distance"], seam_mask.inputs["Value"])

    mix_seam = nt.nodes.new("ShaderNodeMix")
    mix_seam.data_type = "RGBA"
    mix_seam.inputs["A"].default_value = hex_to_linear_rgba("#151910")
    nt.links.new(mix_belly.outputs["Result"], mix_seam.inputs["B"])
    nt.links.new(seam_mask.outputs["Result"], mix_seam.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_seam.outputs["Result"],
        cavity_hex="#11150D",
        edge_hex="#8E8458",
        ao_distance=0.14,
        ao_strength=0.52,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    r_inv = nt.nodes.new("ShaderNodeMapRange")
    r_inv.clamp = True
    r_inv.inputs["From Min"].default_value = 0.0
    r_inv.inputs["From Max"].default_value = 0.34
    r_inv.inputs["To Min"].default_value = 0.38
    r_inv.inputs["To Max"].default_value = 0.14
    nt.links.new(vor_scale.outputs["Distance"], r_inv.inputs["Value"])
    nt.links.new(r_inv.outputs["Result"], bsdf.inputs["Roughness"])

    _wire_bump(nt, bsdf, vor_scale.outputs["Distance"], strength=0.52, distance=0.008)
    return mat


def make_pbr_placoderm_armor_material(name: str = "Dunk_InterlockingArmor") -> bpy.types.Material:
    """Heavy pitted prehistoric dermal bone armor plates with dark sutures & worn wet ridges."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Coat Weight"].default_value = 0.72
    bsdf.inputs["Coat Roughness"].default_value = 0.18

    tc = nt.nodes.new("ShaderNodeTexCoord")

    n_bone = nt.nodes.new("ShaderNodeTexNoise")
    n_bone.noise_type = "MULTIFRACTAL"
    n_bone.inputs["Scale"].default_value = 12.0
    n_bone.inputs["Detail"].default_value = 11.0
    n_bone.inputs["Roughness"].default_value = 0.68
    nt.links.new(tc.outputs["Object"], n_bone.inputs["Vector"])

    vor_pit = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_pit.feature = "F1"
    vor_pit.inputs["Scale"].default_value = 34.0
    nt.links.new(tc.outputs["Object"], vor_pit.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#1E1C19")
    e1 = ramp.color_ramp.elements.new(0.52)
    e1.color = hex_to_linear_rgba("#4A443A")
    e2 = ramp.color_ramp.elements.new(0.78)
    e2.color = hex_to_linear_rgba("#6E6554")
    ramp.color_ramp.elements[3].position = 0.94
    ramp.color_ramp.elements[3].color = hex_to_linear_rgba("#928873")
    nt.links.new(n_bone.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex="#141210",
        edge_hex="#A49A82",
        ao_distance=0.14,
        ao_strength=0.58,
        edge_strength=0.38,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_bone.outputs["Fac"], 0.22, 0.50)

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.42
    nt.links.new(n_bone.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor_pit.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.62, distance=0.012)
    return mat


def make_pbr_meteor_bowshock_material(
    name: str = "Paleocene_PlungingMeteorHDR",
    emission_strength: float = 3.2,
    scale: float = 9.0,
) -> bpy.types.Material:
    """Superheated plunging Chicxulub asteroid: white-gold/molten leading nose + fissured black basalt back."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.20
    bsdf.inputs["Emission Strength"].default_value = emission_strength

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Leading nose faces down-front-right (very tip of Generated Z < 0.42) -> tight fiery bow-shock rim
    # while preserving dramatic dark scorched basalt rock facets across the asteroid body!
    inv_z = nt.nodes.new("ShaderNodeMath")
    inv_z.operation = "SUBTRACT"
    inv_z.inputs[0].default_value = 1.0
    nt.links.new(sep.outputs["Z"], inv_z.inputs[1])

    nose_grad = nt.nodes.new("ShaderNodeMapRange")
    nose_grad.clamp = True
    nose_grad.inputs["From Min"].default_value = 0.62
    nose_grad.inputs["From Max"].default_value = 0.98
    nose_grad.inputs["To Min"].default_value = 0.0
    nose_grad.inputs["To Max"].default_value = 0.88
    nt.links.new(inv_z.outputs["Value"], nose_grad.inputs["Value"])

    warp_n = nt.nodes.new("ShaderNodeTexNoise")
    warp_n.noise_type = "FBM"
    warp_n.inputs["Scale"].default_value = scale * 0.85
    warp_n.inputs["Detail"].default_value = 7.0
    nt.links.new(tc.outputs["Object"], warp_n.inputs["Vector"])

    warp_v = nt.nodes.new("ShaderNodeMix")
    warp_v.data_type = "VECTOR"
    warp_v.inputs["Factor"].default_value = 0.34
    nt.links.new(tc.outputs["Object"], warp_v.inputs["A"])
    nt.links.new(warp_n.outputs["Color"], warp_v.inputs["B"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = scale * 0.78
    nt.links.new(warp_v.outputs["Result"], vor.inputs["Vector"])

    crust_n = nt.nodes.new("ShaderNodeTexNoise")
    crust_n.noise_type = "MULTIFRACTAL"
    crust_n.inputs["Scale"].default_value = scale * 2.2
    crust_n.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Object"], crust_n.inputs["Vector"])

    base_ramp = nt.nodes.new("ShaderNodeValToRGB")
    base_ramp.color_ramp.elements[0].position = 0.22
    base_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#0E0A0A")
    e_m = base_ramp.color_ramp.elements.new(0.58)
    e_m.color = hex_to_linear_rgba("#261D1A")
    base_ramp.color_ramp.elements[2].position = 0.88
    base_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#4B3328")
    nt.links.new(crust_n.outputs["Fac"], base_ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        base_ramp.outputs["Color"],
        cavity_hex="#080606",
        edge_hex="#5A4236",
        ao_distance=0.16,
        ao_strength=0.45,
        edge_strength=0.24,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    # Combine crisp narrow molten lava fissures + concentrated superheated leading rim!
    crack_mask = nt.nodes.new("ShaderNodeMapRange")
    crack_mask.clamp = True
    crack_mask.inputs["From Min"].default_value = 0.0
    crack_mask.inputs["From Max"].default_value = 0.088
    crack_mask.inputs["To Min"].default_value = 1.0
    crack_mask.inputs["To Max"].default_value = 0.0
    nt.links.new(vor.outputs["Distance"], crack_mask.inputs["Value"])

    nose_heat = nt.nodes.new("ShaderNodeMath")
    nose_heat.operation = "MULTIPLY"
    nose_heat.use_clamp = True
    nt.links.new(nose_grad.outputs["Result"], nose_heat.inputs[0])
    nt.links.new(warp_n.outputs["Fac"], nose_heat.inputs[1])

    total_heat = nt.nodes.new("ShaderNodeMath")
    total_heat.operation = "MAXIMUM"
    total_heat.use_clamp = True
    nt.links.new(crack_mask.outputs["Result"], total_heat.inputs[0])
    nt.links.new(nose_heat.outputs["Value"], total_heat.inputs[1])

    em_ramp = nt.nodes.new("ShaderNodeValToRGB")
    em_ramp.color_ramp.elements[0].position = 0.22
    em_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    e1 = em_ramp.color_ramp.elements.new(0.48)
    e1.color = hex_to_linear_rgba("#B81602")
    e2 = em_ramp.color_ramp.elements.new(0.76)
    e2.color = hex_to_linear_rgba("#FF4E08")
    em_ramp.color_ramp.elements[3].position = 0.96
    em_ramp.color_ramp.elements[3].color = hex_to_linear_rgba("#FFD25C")
    nt.links.new(total_heat.outputs["Value"], em_ramp.inputs["Fac"])
    nt.links.new(em_ramp.outputs["Color"], bsdf.inputs["Emission Color"])

    _wire_mapped_roughness(nt, bsdf, crust_n.outputs["Fac"], 0.40, 0.86)
    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.45
    nt.links.new(crust_n.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(vor.outputs["Distance"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.64, distance=0.016)
    return mat
