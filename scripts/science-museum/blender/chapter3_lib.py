"""Chapter III Architectural, Hard-Surface, Mural, Livestock & Space-Tech Library (v4.1).

Shared foundation for `V4-MS-07D` (`stage-08-sapiens-early` -> `stage-11-digital`):
- Zero legacy Blender 3.x APIs (`ShaderNodeTexMusgrave`, `use_auto_smooth`, old BSDF sockets).
- Zero external Python deps (uses Blender 5.3.1 built-in `numpy` for Lascaux mineral-pigment
  mural synthesis).
- Mandatory `BEVEL` + `Weighted Normal` helpers for all architectural & mechanical solids.
- Sub-D domesticated curly-wool Neolithic sheep builder (`build_neolithic_sheep_parts`).
- Surgical NASA JWST Tier 1 cleaner & 4-material metallic PBR upgrader (`import_cleaned_jwst_pbr`).
"""

from __future__ import annotations

import math
import os
from typing import Sequence

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

from creature_lib import (
    loft_anatomical_tube,
    make_eyeball,
    make_pbr_glossy_eye_material,
)
from pbr_lib import (
    BAKED_DIR,
    _add_ao_and_pointiness_mix,
    _new_material_tree,
    _wire_bump,
    _wire_mapped_roughness,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    decimate_preserve_uv,
    get_world_bbox,
    hex_to_linear_rgba,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    place_object_xy,
    set_smooth_by_angle,
    set_smooth_shading,
)
from wildlife_lib import sample_bezier


# ---------------------------------------------------------------------------
# Hard-Surface & Architectural Beveled Geometry Primitives
# ---------------------------------------------------------------------------


def make_beveled_box(
    name: str,
    size: Sequence[float],
    center: Sequence[float] = (0.0, 0.0, 0.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.008,
    bevel_segments: int = 2,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a beveled architectural/mechanical cuboid with Weighted Normals (zero razor 90-deg edges)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=35.0)
    safe_bevel = min(bevel_width, min(sx, sy, sz) * 0.22)
    add_bevel_and_weighted_normals(obj, width=safe_bevel, segments=bevel_segments, angle_deg=35.0)
    return obj


def make_beveled_cylinder(
    name: str,
    r_bot: float,
    r_top: float,
    height: float,
    segs: int = 24,
    center: Sequence[float] = (0.0, 0.0, 0.0),
    rot_deg: Sequence[float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.004,
    bevel_segments: int = 2,
    cap_ends: bool = True,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a beveled mechanical/architectural cylinder or tapered column with Weighted Normals."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segs,
        radius1=r_bot,
        radius2=r_top,
        depth=height,
    )
    rot_m = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(center)) @ rot_m, verts=bm.verts)
    obj = make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=36.0)
    safe_bevel = min(bevel_width, min(r_bot, r_top, height) * 0.20)
    if safe_bevel > 0.0004 and cap_ends:
        add_bevel_and_weighted_normals(obj, width=safe_bevel, segments=bevel_segments, angle_deg=36.0)
    else:
        apply_all_transforms(obj)
        set_smooth_by_angle(obj, 36.0)
    return obj


# ---------------------------------------------------------------------------
# Stage 08 Lascaux / Chauvet Full-Color Mineral Pigment Canvas Generator (NumPy)
# ---------------------------------------------------------------------------


def _paint_ellipse(
    canvas: np.ndarray,
    yy: np.ndarray,
    xx: np.ndarray,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    angle_deg: float,
    color_rgb: tuple[float, float, float],
    alpha: float,
    softness: float = 0.16,
    grain: np.ndarray | None = None,
) -> None:
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    dx = xx - cx
    dy = yy - cy
    ux = (dx * ca + dy * sa) / max(1e-4, rx)
    uy = (-dx * sa + dy * ca) / max(1e-4, ry)
    dist = np.sqrt(ux * ux + uy * uy)
    mask = np.clip((1.0 + softness - dist) / max(1e-4, softness * 1.45), 0.0, 1.0)
    if grain is not None:
        mask = mask * np.clip(0.68 + 0.52 * grain, 0.0, 1.0)
    w = (mask * alpha)[:, :, None]
    col = np.array(color_rgb, dtype=np.float32)[None, None, :]
    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - w) + col * w


def _sample_catmull_rom(pts: Sequence[tuple[float, float]], subs_per_seg: int = 10) -> list[tuple[float, float]]:
    """Subdivide control points into a smooth organic Catmull-Rom brushstroke curve."""
    if len(pts) < 3:
        return list(pts)
    ext = [pts[0], *pts, pts[-1]]
    out: list[tuple[float, float]] = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(subs_per_seg):
            t = s / float(subs_per_seg)
            t2 = t * t
            t3 = t2 * t
            x = 0.5 * (
                (2.0 * p1[0])
                + (-p0[0] + p2[0]) * t
                + (2.0 * p0[0] - 5.0 * p1[0] + 4.0 * p2[0] - p3[0]) * t2
                + (-p0[0] + 3.0 * p1[0] - 3.0 * p2[0] + p3[0]) * t3
            )
            y = 0.5 * (
                (2.0 * p1[1])
                + (-p0[1] + p2[1]) * t
                + (2.0 * p0[1] - 5.0 * p1[1] + 4.0 * p2[1] - p3[1]) * t2
                + (-p0[1] + 3.0 * p1[1] - 3.0 * p2[1] + p3[1]) * t3
            )
            out.append((x, y))
    out.append(pts[-1])
    return out


def _paint_polyline(
    canvas: np.ndarray,
    yy: np.ndarray,
    xx: np.ndarray,
    pts: Sequence[tuple[float, float]],
    thickness: float,
    color_rgb: tuple[float, float, float],
    alpha: float,
    softness: float = 0.007,
    grain: np.ndarray | None = None,
    taper_end: bool = False,
) -> None:
    if len(pts) < 2:
        return
    smooth_pts = _sample_catmull_rom(pts, subs_per_seg=8) if len(pts) >= 3 else list(pts)
    n_segs = len(smooth_pts) - 1
    best_mask = np.zeros_like(xx, dtype=np.float32)
    for i in range(n_segs):
        x0, y0 = smooth_pts[i]
        x1, y1 = smooth_pts[i + 1]
        vx, vy = x1 - x0, y1 - y0
        l2 = max(1e-7, vx * vx + vy * vy)
        t_local = np.clip(((xx - x0) * vx + (yy - y0) * vy) / l2, 0.0, 1.0)
        px = x0 + t_local * vx
        py = y0 + t_local * vy
        d = np.hypot(xx - px, yy - py)
        frac = (i + t_local) / float(max(1, n_segs))
        r_cur = thickness * (1.15 - 0.72 * frac) if taper_end else thickness * (0.85 + 0.30 * np.sin(frac * math.pi))
        seg_mask = np.clip((r_cur + softness - d) / max(1e-4, softness * 1.6), 0.0, 1.0)
        best_mask = np.maximum(best_mask, seg_mask)

    mask = best_mask
    if grain is not None:
        mask = mask * np.clip(0.56 + 0.66 * grain, 0.0, 1.0)
    w = (mask * alpha)[:, :, None]
    col = np.array(color_rgb, dtype=np.float32)[None, None, :]
    canvas[:, :, :3] = canvas[:, :, :3] * (1.0 - w) + col * w


def _paint_negative_hand_stencil(
    canvas: np.ndarray,
    yy: np.ndarray,
    xx: np.ndarray,
    cx: float,
    cy: float,
    scale: float,
    rot_deg: float,
    ochre_rgb: tuple[float, float, float],
    wall_rgb: tuple[float, float, float],
    grain: np.ndarray,
) -> None:
    """Paint an authentic blown-ochre negative hand stencil (red mineral halo around pale handprint)."""
    rad = math.radians(rot_deg)
    ca, sa = math.cos(rad), math.sin(rad)

    def to_world(lx: float, ly: float) -> tuple[float, float]:
        wx = cx + (lx * ca - ly * sa) * scale
        wy = cy + (lx * sa + ly * ca) * scale
        return (wx, wy)

    # 1. Blown-pigment irregular red-ochre spray cloud halo
    _paint_ellipse(
        canvas, yy, xx, cx, cy + 0.015 * scale, 0.135 * scale, 0.165 * scale, rot_deg,
        ochre_rgb, alpha=0.82, softness=0.52, grain=grain,
    )
    # 2. Inner crisp stenciled negative palm & 5 spread fingers revealing warm pale limestone wall!
    palm_c = to_world(0.0, -0.025)
    _paint_ellipse(
        canvas, yy, xx, palm_c[0], palm_c[1], 0.044 * scale, 0.050 * scale, rot_deg,
        wall_rgb, alpha=0.92, softness=0.14,
    )
    wrist_c = to_world(0.0, -0.088)
    _paint_ellipse(
        canvas, yy, xx, wrist_c[0], wrist_c[1], 0.028 * scale, 0.036 * scale, rot_deg,
        wall_rgb, alpha=0.84, softness=0.22,
    )
    fingers = [
        # Thumb + index + middle + ring + pinky
        ((-0.036, -0.022), (-0.078, 0.014)),
        ((-0.026, 0.014), (-0.042, 0.092)),
        ((-0.005, 0.020), (-0.004, 0.108)),
        ((0.018, 0.016), (0.028, 0.095)),
        ((0.036, 0.006), (0.056, 0.068)),
    ]
    for p0, p1 in fingers:
        _paint_polyline(
            canvas, yy, xx, [to_world(*p0), to_world(*p1)],
            thickness=0.0105 * scale, color_rgb=wall_rgb, alpha=0.92, softness=0.005 * scale,
        )


def generate_lascaux_cave_art_png(stage_id: str = "stage-08-sapiens-early", size: int = 1024) -> str:
    """Synthesize a vivid, authentic 1024x1024 Lascaux/Chauvet mineral-pigment cave mural PNG via NumPy."""
    out_dir = os.path.join(BAKED_DIR, stage_id)
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "lascaux_mural_src.png")

    rng = np.random.default_rng(80842)
    ys = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xs = np.linspace(0.0, 1.0, size, dtype=np.float32)
    xx, yy = np.meshgrid(xs, ys)

    # Multi-frequency limestone rock grain & mineral patina (zero flat wallpaper!)
    low_n = (
        0.50
        + 0.22 * np.sin(xx * 9.5 + 0.6) * np.cos(yy * 7.8 - 0.4)
        + 0.16 * np.sin((xx * 1.4 - yy) * 16.0 + 1.2)
        + 0.12 * np.cos((xx + yy * 1.6) * 28.0)
    )
    fine_n = rng.uniform(0.0, 1.0, size=(size, size)).astype(np.float32)
    # Mild box blur on fine noise for realistic porous limestone mineral grain
    grain = (
        0.40 * low_n
        + 0.35 * fine_n
        + 0.25 * (np.roll(fine_n, 1, axis=0) + np.roll(fine_n, -1, axis=0) + np.roll(fine_n, 1, axis=1) + np.roll(fine_n, -1, axis=1)) * 0.25
    )
    grain = np.clip(grain, 0.0, 1.0)

    # Warm Lascaux ochre-cream calcite limestone wall base (with soot-darkened lower/outer edges)
    wall_base = np.array([0.74, 0.62, 0.45], dtype=np.float32)
    wall_dark = np.array([0.46, 0.36, 0.25], dtype=np.float32)
    canvas = np.ones((size, size, 4), dtype=np.float32)
    canvas[:, :, :3] = wall_dark[None, None, :] * (1.0 - grain[:, :, None]) + wall_base[None, None, :] * grain[:, :, None]

    # Natural sedimentary rock striations & faint edge vignetting so mural sits organically inside cave rock
    strata = 0.06 * np.sin(yy * 38.0 + 1.8 * np.sin(xx * 6.0))
    vig = np.clip(1.0 - 0.42 * ((xx - 0.5) ** 2 * 2.4 + (yy - 0.52) ** 2 * 2.2), 0.48, 1.0)
    canvas[:, :, :3] = np.clip((canvas[:, :, :3] + strata[:, :, None]) * vig[:, :, None], 0.06, 0.96)

    # Mineral pigment palette (authentic iron oxide red, golden yellow ochre, burnt sienna, wood charcoal)
    RED_OCHRE = (0.64, 0.16, 0.08)
    BURNT_SIENNA = (0.74, 0.29, 0.11)
    YELLOW_OCHRE = (0.86, 0.58, 0.18)
    GOLD_BELLY = (0.88, 0.75, 0.48)
    CHARCOAL = (0.09, 0.07, 0.06)
    WALL_PALE = (0.76, 0.65, 0.49)

    # 1. HERO MOTIF A — Charging Lascaux Steppe Bison (lower-left to center, facing left!)
    # Massive red-ochre/burnt-sienna humped shoulder & muscular torso
    _paint_ellipse(canvas, yy, xx, 0.42, 0.49, 0.17, 0.105, -8.0, RED_OCHRE, 0.88, 0.22, grain)
    _paint_ellipse(canvas, yy, xx, 0.34, 0.54, 0.115, 0.095, 18.0, BURNT_SIENNA, 0.90, 0.22, grain)
    _paint_ellipse(canvas, yy, xx, 0.52, 0.48, 0.105, 0.078, -14.0, BURNT_SIENNA, 0.84, 0.24, grain)
    # Pale ochre-gold flank highlight
    _paint_ellipse(canvas, yy, xx, 0.45, 0.46, 0.085, 0.042, -8.0, YELLOW_OCHRE, 0.46, 0.36, grain)
    # Dark bearded head lowered to charge
    _paint_ellipse(canvas, yy, xx, 0.24, 0.49, 0.068, 0.058, 28.0, CHARCOAL, 0.88, 0.20, grain)
    _paint_ellipse(canvas, yy, xx, 0.26, 0.53, 0.055, 0.045, 10.0, RED_OCHRE, 0.65, 0.28, grain)
    # Bold Lascaux charcoal contour outline (dorsal hump, rump, beard, tail, charging legs & sweeping horns!)
    bison_back = [
        (0.20, 0.51), (0.24, 0.57), (0.31, 0.63), (0.39, 0.62),
        (0.49, 0.56), (0.58, 0.54), (0.63, 0.49), (0.62, 0.41),
    ]
    _paint_polyline(canvas, yy, xx, bison_back, 0.011, CHARCOAL, 0.94, 0.006, grain)
    bison_belly = [(0.23, 0.43), (0.28, 0.39), (0.37, 0.39), (0.48, 0.40), (0.57, 0.41)]
    _paint_polyline(canvas, yy, xx, bison_belly, 0.010, CHARCOAL, 0.90, 0.006, grain)
    # Sweeping curved horns
    _paint_polyline(canvas, yy, xx, [(0.24, 0.55), (0.20, 0.61), (0.22, 0.65)], 0.007, CHARCOAL, 0.95, 0.004, grain)
    _paint_polyline(canvas, yy, xx, [(0.26, 0.56), (0.23, 0.62), (0.26, 0.66)], 0.006, CHARCOAL, 0.92, 0.004, grain)
    # 4 dynamic tapering running bison legs + sweeping curved tail
    for leg in [
        [(0.31, 0.42), (0.29, 0.34), (0.24, 0.25)],
        [(0.37, 0.41), (0.37, 0.33), (0.34, 0.24)],
        [(0.53, 0.43), (0.55, 0.34), (0.52, 0.25)],
        [(0.59, 0.44), (0.63, 0.35), (0.66, 0.26)],
        [(0.62, 0.50), (0.68, 0.49), (0.71, 0.42)],  # Tail
    ]:
        _paint_polyline(canvas, yy, xx, leg, 0.011, CHARCOAL, 0.92, 0.005, grain, taper_end=True)
    # Eye accent
    _paint_ellipse(canvas, yy, xx, 0.235, 0.505, 0.008, 0.007, 0.0, GOLD_BELLY, 0.88, 0.20)
    _paint_ellipse(canvas, yy, xx, 0.235, 0.505, 0.004, 0.004, 0.0, CHARCOAL, 0.95, 0.15)

    # 2. HERO MOTIF B — Iconic Lascaux Golden-Ochre Wild Horse ("Chinese Horse", upper-right!)
    _paint_ellipse(canvas, yy, xx, 0.66, 0.74, 0.125, 0.062, 6.0, YELLOW_OCHRE, 0.90, 0.22, grain)
    _paint_ellipse(canvas, yy, xx, 0.67, 0.71, 0.090, 0.030, 5.0, GOLD_BELLY, 0.72, 0.28, grain)
    # Arched neck & refined horse head facing right
    _paint_polyline(canvas, yy, xx, [(0.74, 0.76), (0.80, 0.82), (0.85, 0.81), (0.87, 0.76)], 0.022, YELLOW_OCHRE, 0.90, 0.008, grain)
    # Dark charcoal upright bristled mane, muzzle, back line, 4 galloping legs & flowing tail
    _paint_polyline(canvas, yy, xx, [(0.55, 0.77), (0.64, 0.79), (0.74, 0.80), (0.80, 0.85), (0.84, 0.84)], 0.011, CHARCOAL, 0.92, 0.006, grain)
    _paint_polyline(canvas, yy, xx, [(0.84, 0.82), (0.88, 0.76), (0.84, 0.74)], 0.009, CHARCOAL, 0.94, 0.005, grain)
    for h_leg in [
        [(0.74, 0.72), (0.79, 0.65), (0.84, 0.60)],
        [(0.71, 0.71), (0.73, 0.64), (0.75, 0.56)],
        [(0.58, 0.72), (0.55, 0.64), (0.51, 0.58)],
        [(0.55, 0.73), (0.50, 0.67), (0.46, 0.62)],
        [(0.54, 0.77), (0.48, 0.74), (0.44, 0.68)],  # Flowing horse tail
    ]:
        _paint_polyline(canvas, yy, xx, h_leg, 0.0095, CHARCOAL, 0.90, 0.004, grain, taper_end=True)

    # 3. HERO MOTIF C — Blown-Ochre Negative Hand Stencils (2 crisp silhouettes framing the beasts!)
    _paint_negative_hand_stencil(canvas, yy, xx, 0.21, 0.77, scale=0.88, rot_deg=14.0, ochre_rgb=RED_OCHRE, wall_rgb=WALL_PALE, grain=grain)
    _paint_negative_hand_stencil(canvas, yy, xx, 0.82, 0.36, scale=0.92, rot_deg=-16.0, ochre_rgb=RED_OCHRE, wall_rgb=WALL_PALE, grain=grain)

    # 4. Symbolic ochre mineral dot rows & barbed hunting darts (authentic Lascaux/Sulawesi motif)
    for di in range(7):
        _paint_ellipse(canvas, yy, xx, 0.36 + di * 0.036, 0.78 + 0.012 * math.sin(di), 0.011, 0.011, 0.0, RED_OCHRE, 0.84, 0.30, grain)
    _paint_polyline(canvas, yy, xx, [(0.45, 0.31), (0.55, 0.35)], 0.0045, RED_OCHRE, 0.82, 0.003, grain)
    _paint_polyline(canvas, yy, xx, [(0.52, 0.365), (0.55, 0.35), (0.53, 0.325)], 0.004, RED_OCHRE, 0.82, 0.003, grain)

    # Save via Blender's native PNG writer (sRGB, zero Pillow needed!)
    img = bpy.data.images.new("__museum_lascaux_canvas__", width=size, height=size, alpha=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(np.clip(canvas, 0.0, 1.0).ravel())
    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return out_path


# ---------------------------------------------------------------------------
# Stage 09 Sub-D Domesticated Curly-Wool Neolithic Sheep Builder
# ---------------------------------------------------------------------------


def make_pbr_curly_wool_material(
    name: str = "Sheep_CurlyCreamWool",
    cream_hex: str = "#EAE0CA",
    shadow_hex: str = "#A8987D",
    deep_hex: str = "#6D5E4A",
) -> bpy.types.Material:
    """Fluffy curly cream fleece PBR shader using Voronoi wool curls + Noise + AO."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.55
    bsdf.inputs["Sheen Roughness"].default_value = 0.72

    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 34.0
    vor.inputs["Randomness"].default_value = 0.90
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = 12.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    blend = nt.nodes.new("ShaderNodeMix")
    blend.data_type = "FLOAT"
    blend.inputs["Factor"].default_value = 0.45
    nt.links.new(vor.outputs["Distance"], blend.inputs["A"])
    nt.links.new(noise.outputs["Fac"], blend.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(shadow_hex)
    ramp.color_ramp.elements[1].position = 0.76
    ramp.color_ramp.elements[1].color = hex_to_linear_rgba(cream_hex)
    nt.links.new(blend.outputs["Result"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=deep_hex,
        edge_hex="#F6EFE0",
        ao_distance=0.12,
        ao_strength=0.45,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, blend.outputs["Result"], 0.76, 0.94)
    _wire_bump(nt, bsdf, vor.outputs["Distance"], strength=0.48, distance=0.010)
    return mat


def build_neolithic_sheep_parts(
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot_z_deg: float = 0.0,
    scale: float = 1.0,
) -> list[bpy.types.Object]:
    """Build an anatomical, curly-fleeced domesticated Neolithic sheep (0% metaballs!)."""
    mat_wool = make_pbr_curly_wool_material("Agri_SheepWool")
    mat_face = make_pbr_woven_cloth_material(
        "Agri_SheepFaceSkin",
        base_hex="#46372C",
        highlight_hex="#685444",
        dark_hex="#1F1711",
        weave_scale=35.0,
        roughness_range=(0.66, 0.86),
        bump_strength=0.20,
    )
    mat_hoof = make_pbr_woven_cloth_material(
        "Agri_SheepHoof",
        base_hex="#221B16",
        highlight_hex="#3A2F27",
        dark_hex="#100C0A",
        weave_scale=28.0,
        roughness_range=(0.35, 0.56),
        bump_strength=0.14,
    )
    mat_eye = make_pbr_glossy_eye_material("Agri_SheepEye", iris_hex="#19120D", rim_hex="#4A3422", roughness=0.05)

    parts: list[bpy.types.Object] = []

    # 1. Woolly rounded barrel torso (facing -Y)
    body_pts = sample_bezier(
        [
            (0.0, 0.16, 0.165),
            (0.0, 0.04, 0.185),
            (0.0, -0.09, 0.180),
            (0.0, -0.17, 0.175),
        ],
        steps=10,
    )
    rx_b = [0.068, 0.094, 0.108, 0.114, 0.112, 0.106, 0.100, 0.092, 0.076, 0.052]
    rz_b = [0.064, 0.090, 0.102, 0.106, 0.104, 0.100, 0.094, 0.088, 0.072, 0.048]
    parts.append(
        loft_anatomical_tube(
            "sheep_body_core",
            points=body_pts,
            radii_x=rx_b,
            radii_z_top=rz_b,
            segs=16,
            profile_fn=lambda t, th: (
                1.0 + 0.08 * math.sin(th * 5.0 + t * 11.0),
                1.0 + 0.07 * math.cos(th * 4.0 + t * 9.0),
            ),
            subsurf_levels=1,
            mat=mat_wool,
        )
    )

    # Fluffy sculpted 3D fleece shoulder, haunch, and crown tufts for tactile silhouette
    tuft_specs = [
        ((0.0, -0.14, 0.255), (0.068, 0.068, 0.052), 91.0),
        ((0.0, 0.02, 0.258), (0.082, 0.090, 0.054), 92.0),
        ((0.0, 0.13, 0.228), (0.076, 0.072, 0.056), 93.0),
        ((0.078, -0.04, 0.182), (0.052, 0.085, 0.064), 94.0),
        ((-0.078, -0.04, 0.182), (0.052, 0.085, 0.064), 95.0),
        ((0.0, 0.20, 0.150), (0.036, 0.044, 0.046), 96.0),  # Woolly tail puff
    ]
    for ti, (pos, rads, sd) in enumerate(tuft_specs):
        parts.append(
            make_faceted_rock(
                f"sheep_fleece_tuft_{ti}",
                radii=rads,
                center=pos,
                seed=sd,
                cragginess=0.14,
                subdiv=2,
                flatten_bottom=False,
                mat=mat_wool,
            )
        )

    # 2. Alert raised wool neck & refined dark-faced sheep head with gentle snout
    neck_pts = sample_bezier([(0.0, -0.13, 0.195), (0.0, -0.19, 0.245), (0.0, -0.225, 0.275)], steps=6)
    parts.append(
        loft_anatomical_tube(
            "sheep_neck",
            points=neck_pts,
            radii_x=[0.068, 0.062, 0.055, 0.048, 0.042, 0.036],
            radii_z_top=[0.066, 0.060, 0.052, 0.046, 0.040, 0.035],
            segs=12,
            subsurf_levels=1,
            mat=mat_wool,
        )
    )
    head_pts = sample_bezier([(0.0, -0.205, 0.285), (0.0, -0.265, 0.272), (0.0, -0.328, 0.248)], steps=7)
    parts.append(
        loft_anatomical_tube(
            "sheep_head",
            points=head_pts,
            radii_x=[0.042, 0.046, 0.042, 0.036, 0.030, 0.025, 0.019],
            radii_z_top=[0.040, 0.044, 0.040, 0.034, 0.028, 0.024, 0.018],
            segs=12,
            subsurf_levels=1,
            mat=mat_face,
        )
    )
    # Wool topknot on forehead
    parts.append(
        make_faceted_rock(
            "sheep_topknot",
            radii=(0.038, 0.042, 0.028),
            center=(0.0, -0.225, 0.312),
            seed=97.0,
            cragginess=0.14,
            subdiv=2,
            flatten_bottom=False,
            mat=mat_wool,
        )
    )
    # Drooping ears & glossy eyes
    for side in (-1.0, 1.0):
        ear_pts = [
            (side * 0.038, -0.220, 0.286),
            (side * 0.072, -0.215, 0.274),
            (side * 0.094, -0.212, 0.252),
        ]
        parts.append(
            loft_anatomical_tube(
                f"sheep_ear_{'r' if side > 0 else 'l'}",
                points=ear_pts,
                radii_x=[0.014, 0.016, 0.008],
                radii_z_top=[0.007, 0.009, 0.005],
                segs=10,
                mat=mat_face,
            )
        )
        parts.append(
            make_eyeball(
                f"sheep_eye_{'r' if side > 0 else 'l'}",
                (side * 0.034, -0.268, 0.280),
                0.0085,
                mat=mat_eye,
            )
        )

    # 3. Four slender dark legs with hooves grounded cleanly at z=0.0
    leg_coords = [
        ("fl", -0.056, -0.105, -0.118),
        ("fr", 0.056, -0.105, -0.096),
        ("bl", -0.058, 0.105, 0.116),
        ("br", 0.058, 0.105, 0.096),
    ]
    for tag, lx, ly_top, ly_bot in leg_coords:
        parts.append(
            loft_anatomical_tube(
                f"sheep_leg_{tag}",
                points=[(lx, ly_top, 0.145), (lx, (ly_top + ly_bot) * 0.5, 0.078), (lx, ly_bot, 0.022)],
                radii_x=[0.024, 0.016, 0.013],
                radii_z_top=[0.026, 0.017, 0.014],
                segs=10,
                mat=mat_face,
            )
        )
        parts.append(
            loft_anatomical_tube(
                f"sheep_hoof_{tag}",
                points=[(lx, ly_bot, 0.024), (lx, ly_bot - 0.005, 0.0)],
                radii_x=[0.014, 0.016],
                radii_z_top=[0.015, 0.018],
                segs=10,
                mat=mat_hoof,
            )
        )

    # Apply world placement & scale to all parts cleanly
    rot_m = Euler((0.0, 0.0, math.radians(rot_z_deg)), "XYZ").to_matrix().to_4x4()
    xform = Matrix.Translation(Vector(center)) @ rot_m @ Matrix.Scale(scale, 4)
    for p in parts:
        p.data.transform(xform)
        p.data.update()
    return parts


# ---------------------------------------------------------------------------
# Chapter III Specialist Multi-Layer PBR Shaders (Blender 5.3.1 Native)
# ---------------------------------------------------------------------------


def make_pbr_mudbrick_plaster_material(
    name: str = "Agri_MudbrickAdobe",
    base_hex: str = "#B68F62",
    warm_hex: str = "#D2AE80",
    dark_hex: str = "#5C432A",
    scale: float = 9.0,
) -> bpy.types.Material:
    """Sun-baked Mesopotamian mudbrick plaster with fine straw flecks & hairline drying cracks."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")

    n_plaster = nt.nodes.new("ShaderNodeTexNoise")
    n_plaster.noise_type = "MULTIFRACTAL"
    n_plaster.inputs["Scale"].default_value = scale
    n_plaster.inputs["Detail"].default_value = 10.0
    n_plaster.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], n_plaster.inputs["Vector"])

    vor_cracks = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_cracks.feature = "DISTANCE_TO_EDGE"
    vor_cracks.inputs["Scale"].default_value = scale * 1.4
    nt.links.new(tc.outputs["Object"], vor_cracks.inputs["Vector"])

    crack_ramp = nt.nodes.new("ShaderNodeValToRGB")
    crack_ramp.color_ramp.elements[0].position = 0.0
    crack_ramp.color_ramp.elements[0].color = (0.58, 0.58, 0.58, 1.0)
    crack_ramp.color_ramp.elements[1].position = 0.055
    crack_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor_cracks.outputs["Distance"], crack_ramp.inputs["Fac"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.86
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(warm_hex)
    nt.links.new(n_plaster.outputs["Fac"], ramp.inputs["Fac"])

    mix_cr = nt.nodes.new("ShaderNodeMix")
    mix_cr.data_type = "RGBA"
    mix_cr.inputs["A"].default_value = hex_to_linear_rgba(dark_hex)
    nt.links.new(ramp.outputs["Color"], mix_cr.inputs["B"])
    nt.links.new(crack_ramp.outputs["Color"], mix_cr.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_cr.outputs["Result"],
        cavity_hex=dark_hex,
        edge_hex=warm_hex,
        ao_distance=0.22,
        ao_strength=0.46,
        edge_strength=0.24,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_plaster.outputs["Fac"], 0.78, 0.96)

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.30
    nt.links.new(n_plaster.outputs["Fac"], b_mix.inputs["A"])
    nt.links.new(crack_ramp.outputs["Color"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.44, distance=0.012)
    return mat


def make_pbr_woven_cloth_material(
    name: str,
    base_hex: str = "#DDD0B4",
    highlight_hex: str = "#EFE6D2",
    dark_hex: str = "#8B7D64",
    weave_scale: float = 55.0,
    roughness_range: tuple[float, float] = (0.70, 0.92),
    bump_strength: float = 0.24,
    sheen_weight: float = 0.38,
) -> bpy.types.Material:
    """Multi-layer woven textile PBR shader (linen, wool waistcoat, tailored cotton/coat)."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = sheen_weight
    bsdf.inputs["Sheen Roughness"].default_value = 0.62

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Orthogonal fine warp/weft thread weave
    wave_x = nt.nodes.new("ShaderNodeTexWave")
    wave_x.wave_type = "BANDS"
    wave_x.bands_direction = "X"
    wave_x.inputs["Scale"].default_value = weave_scale
    wave_x.inputs["Distortion"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], wave_x.inputs["Vector"])

    wave_y = nt.nodes.new("ShaderNodeTexWave")
    wave_y.wave_type = "BANDS"
    wave_y.bands_direction = "Y"
    wave_y.inputs["Scale"].default_value = weave_scale
    wave_y.inputs["Distortion"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], wave_y.inputs["Vector"])

    weave = nt.nodes.new("ShaderNodeMix")
    weave.data_type = "FLOAT"
    weave.inputs["Factor"].default_value = 0.5
    nt.links.new(wave_x.outputs["Fac"], weave.inputs["A"])
    nt.links.new(wave_y.outputs["Fac"], weave.inputs["B"])

    macro = nt.nodes.new("ShaderNodeTexNoise")
    macro.noise_type = "FBM"
    macro.inputs["Scale"].default_value = 7.5
    macro.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], macro.inputs["Vector"])

    blend = nt.nodes.new("ShaderNodeMix")
    blend.data_type = "FLOAT"
    blend.inputs["Factor"].default_value = 0.30
    nt.links.new(macro.outputs["Fac"], blend.inputs["A"])
    nt.links.new(weave.outputs["Result"], blend.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = ramp.color_ramp.elements.new(0.54)
    e_m.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.86
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(highlight_hex)
    nt.links.new(blend.outputs["Result"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=highlight_hex,
        ao_distance=0.14,
        ao_strength=0.42,
        edge_strength=0.20,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, blend.outputs["Result"], roughness_range[0], roughness_range[1])
    _wire_bump(nt, bsdf, weave.outputs["Result"], strength=bump_strength, distance=0.005)
    return mat


def make_pbr_cobblestone_wet_material(
    name: str = "Ind_WetCobblestone",
    stone_hex: str = "#4E4D4B",
    light_hex: str = "#7A7772",
    moss_hex: str = "#2A3826",
    scale: float = 11.5,
) -> bpy.types.Material:
    """Damp 19th-century granite cobblestone courtyard with mossy seams & wet glossy puddle sheen."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.04
    bsdf.inputs["Coat Weight"].default_value = 0.72
    bsdf.inputs["Coat Roughness"].default_value = 0.14

    tc = nt.nodes.new("ShaderNodeTexCoord")

    vor_edge = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_edge.feature = "DISTANCE_TO_EDGE"
    vor_edge.inputs["Scale"].default_value = scale
    vor_edge.inputs["Randomness"].default_value = 0.62
    nt.links.new(tc.outputs["Object"], vor_edge.inputs["Vector"])

    vor_id = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_id.feature = "F1"
    vor_id.inputs["Scale"].default_value = scale
    vor_id.inputs["Randomness"].default_value = 0.62
    nt.links.new(tc.outputs["Object"], vor_id.inputs["Vector"])

    wet_noise = nt.nodes.new("ShaderNodeTexNoise")
    wet_noise.noise_type = "FBM"
    wet_noise.inputs["Scale"].default_value = 2.6
    wet_noise.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], wet_noise.inputs["Vector"])

    # Mortar seam mask (0 = deep damp mossy crevice, 1 = stone crown)
    seam_ramp = nt.nodes.new("ShaderNodeValToRGB")
    seam_ramp.color_ramp.elements[0].position = 0.025
    seam_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    seam_ramp.color_ramp.elements[1].position = 0.14
    seam_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor_edge.outputs["Distance"], seam_ramp.inputs["Fac"])

    stone_ramp = nt.nodes.new("ShaderNodeValToRGB")
    stone_ramp.color_ramp.elements[0].position = 0.20
    stone_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#323130")
    e_m = stone_ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(stone_hex)
    stone_ramp.color_ramp.elements[2].position = 0.88
    stone_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(light_hex)
    nt.links.new(vor_id.outputs["Color"], stone_ramp.inputs["Fac"])

    mix_moss = nt.nodes.new("ShaderNodeMix")
    mix_moss.data_type = "RGBA"
    mix_moss.inputs["A"].default_value = hex_to_linear_rgba(moss_hex)
    nt.links.new(stone_ramp.outputs["Color"], mix_moss.inputs["B"])
    nt.links.new(seam_ramp.outputs["Color"], mix_moss.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_moss.outputs["Result"],
        cavity_hex="#141614",
        edge_hex=light_hex,
        ao_distance=0.22,
        ao_strength=0.45,
        edge_strength=0.20,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    # Glossy damp sheen in wet patches & seams (0.16..0.58) so baked ORM sparkles in AgX + PMREM!
    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.78
    r_map.inputs["To Min"].default_value = 0.16
    r_map.inputs["To Max"].default_value = 0.56
    nt.links.new(wet_noise.outputs["Fac"], r_map.inputs["Value"])
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    _wire_bump(nt, bsdf, seam_ramp.outputs["Color"], strength=0.62, distance=0.016)
    return mat


def make_pbr_victorian_brick_material(
    name: str = "Ind_SootyRedBrick",
    brick_a_hex: str = "#8C3B2B",
    brick_b_hex: str = "#5E2419",
    mortar_hex: str = "#6B645C",
    soot_hex: str = "#1B1817",
    scale: float = 9.0,
) -> bpy.types.Material:
    """Running-bond Victorian red brick masonry darkened by coal soot near base & flue rim."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    # Project horizontal brick courses cleanly around box walls (use X+Y sum & Z for running bond!)
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    xy_sum = nt.nodes.new("ShaderNodeMath")
    xy_sum.operation = "ADD"
    nt.links.new(sep.outputs["X"], xy_sum.inputs[0])
    nt.links.new(sep.outputs["Y"], xy_sum.inputs[1])

    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(xy_sum.outputs["Value"], comb.inputs["X"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Y"])

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.5
    brick.inputs["Scale"].default_value = scale
    brick.inputs["Mortar Size"].default_value = 0.028
    brick.inputs["Mortar Smooth"].default_value = 0.12
    brick.inputs["Brick Width"].default_value = 0.52
    brick.inputs["Row Height"].default_value = 0.22
    brick.inputs["Color1"].default_value = hex_to_linear_rgba(brick_a_hex)
    brick.inputs["Color2"].default_value = hex_to_linear_rgba(brick_b_hex)
    brick.inputs["Mortar"].default_value = hex_to_linear_rgba(mortar_hex)
    nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])

    # Coal soot weathering noise
    soot_n = nt.nodes.new("ShaderNodeTexNoise")
    soot_n.noise_type = "FBM"
    soot_n.inputs["Scale"].default_value = 5.5
    soot_n.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], soot_n.inputs["Vector"])

    soot_fac = nt.nodes.new("ShaderNodeMapRange")
    soot_fac.clamp = True
    soot_fac.inputs["From Min"].default_value = 0.32
    soot_fac.inputs["From Max"].default_value = 0.85
    soot_fac.inputs["To Min"].default_value = 0.15
    soot_fac.inputs["To Max"].default_value = 0.55
    nt.links.new(soot_n.outputs["Fac"], soot_fac.inputs["Value"])

    mix_soot = nt.nodes.new("ShaderNodeMix")
    mix_soot.data_type = "RGBA"
    mix_soot.inputs["B"].default_value = hex_to_linear_rgba(soot_hex)
    nt.links.new(brick.outputs["Color"], mix_soot.inputs["A"])
    nt.links.new(soot_fac.outputs["Result"], mix_soot.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_soot.outputs["Result"],
        cavity_hex="#181312",
        edge_hex="#A44D3A",
        ao_distance=0.22,
        ao_strength=0.46,
        edge_strength=0.18,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, soot_n.outputs["Fac"], 0.72, 0.94)
    _wire_bump(nt, bsdf, brick.outputs["Fac"], strength=0.52, distance=0.012)
    return mat


def make_pbr_emissive_hdr_material(
    name: str,
    base_hex: str,
    emissive_hex: str,
    emission_strength: float = 2.8,
    roughness: float = 0.25,
    metallic: float = 0.0,
) -> bpy.types.Material:
    """Clean HDR emissive material (`Emission Strength > 1.5`) triggering Selective WebGL Bloom."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(base_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba(emissive_hex)
    bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


# ---------------------------------------------------------------------------
# Stage 11 Tier 1 NASA JWST Cleaner & 4-Material Metallic PBR Upgrader
# ---------------------------------------------------------------------------


def _make_clean_jwst_pbr_mat(
    name: str,
    hex_col: str,
    metallic: float,
    roughness: float,
) -> bpy.types.Material:
    """Create a pure glTF 2.0 metallic/dielectric PBR material (zero non-allowlisted extensions)."""
    mat, _nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_col)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = 1.5
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.0
    return mat


def import_cleaned_jwst_pbr(
    glb_path: str,
    node_name: str = "hotspot_rocket_telescope",
    target_height: float = 0.64,
    max_width: float = 0.94,
    position: tuple[float, float, float] = (-0.72, 0.36, 0.72),
    rot_deg: tuple[float, float, float] = (14.0, -10.0, -34.0),
    max_tris: int = 20000,
) -> bpy.types.Object:
    """Import NASA JWST Public Domain GLB, delete stray detached `aft_flap*`, and upgrade to 4 metallic PBR materials.

    - Surgically removes ALL stray `aft_flap*`, `flap_hinge*`, `flap*_rot`, `flp_hingegrp*` sub-meshes
      (including `aft_flap_assy1` detached way off at X = -18.64..-13.84!) plus any sub-mesh extending
      beyond `X < -10.45`.
    - Consolidates 46 legacy `m=0.0` Maya Blinn materials into 4 crisp metallic PBR materials so the
      18 hexagonal mirrors gleam in 24k gold (`m=0.96`) and the 5-layer Kapton sunshield shines in
      metallic silver-violet (`m=0.86`) while keeping draw calls strictly <= 4 primitives.
    """
    if not os.path.isfile(glb_path):
        raise FileNotFoundError(f"Missing NASA JWST GLB: {glb_path}")

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]

    # Collect ancestor names so we catch every descendant of `flap1_rot`, `flap2_rot`, `flapmid_rot`, etc.
    def _has_forbidden_ancestor_or_name(obj: bpy.types.Object) -> bool:
        cur: bpy.types.Object | None = obj
        while cur is not None:
            low = cur.name.lower()
            if any(tok in low for tok in ("aft_flap", "flap_hinge", "flp_hinge", "flap1_rot", "flap2_rot", "flapmid_rot")):
                return True
            cur = cur.parent
        return False

    kept_meshes: list[bpy.types.Object] = []
    removed_meshes: list[bpy.types.Object] = []
    non_meshes: list[bpy.types.Object] = []

    for o in imported:
        if o.type != "MESH" or len(o.data.vertices) == 0:
            non_meshes.append(o)
            continue

        if _has_forbidden_ancestor_or_name(o):
            removed_meshes.append(o)
            continue

        # Also drop any detached stray fragment floating past the aft sunshield tip (X < -10.45)
        mw = o.matrix_world
        xs = [(mw @ Vector(c)).x for c in o.bound_box]
        if min(xs) < -10.45:
            removed_meshes.append(o)
            continue

        kept_meshes.append(o)

    print(
        f"[V4 JWST] Cleaned NASA scan: kept={len(kept_meshes)} meshes, stripped={len(removed_meshes)} stray/flap meshes",
        flush=True,
    )

    # Detach parents preserving world transforms BEFORE removing Empties
    for m in kept_meshes:
        mw = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = mw

    for o in removed_meshes + non_meshes:
        bpy.data.objects.remove(o, do_unlink=True)

    # 4 pristine glTF-native metallic/graphite PBR materials
    mat_gold = _make_clean_jwst_pbr_mat("JWST_GoldMirrors", "#F2BE38", metallic=0.96, roughness=0.14)
    mat_kapton_violet = _make_clean_jwst_pbr_mat("JWST_KaptonViolet", "#A888B5", metallic=0.86, roughness=0.22)
    mat_silver = _make_clean_jwst_pbr_mat("JWST_KaptonSilver", "#CFD7E2", metallic=0.90, roughness=0.20)
    mat_carbon = _make_clean_jwst_pbr_mat("JWST_CarbonFrame", "#1F242D", metallic=0.26, roughness=0.40)

    def _classify_jwst_material(raw_name: str, obj_name: str) -> bpy.types.Material:
        low_m = raw_name.lower()
        low_o = obj_name.lower()
        if "mirror_blinn" in low_m or "sa_edge_gold" in low_m or ("mirror" in low_o and "arm" not in low_o and "side" not in low_o and "omni" not in low_m):
            return mat_gold
        if any(k in low_m for k in ("shld_pink", "pinkmli", "pmli")):
            return mat_kapton_violet
        if any(k in low_m for k in ("shld_silv", "silver_mli", "smli", "alum", "omnimirror", "sc_ring", "whitepaint")):
            return mat_silver
        return mat_carbon

    for m in kept_meshes:
        if len(m.data.materials) == 0:
            m.data.materials.append(_classify_jwst_material("", m.name))
        else:
            for idx, orig in enumerate(list(m.data.materials)):
                m.data.materials[idx] = _classify_jwst_material(orig.name if orig else "", m.name)

    jwst = join_mesh_objects(kept_meshes, name=node_name, mat=None, smooth_angle_deg=None)
    jwst.data.validate(verbose=False)
    set_smooth_by_angle(jwst, angle_deg=32.0)

    # Collapse-decimate smoothly down to budget while preserving the 18 gold mirror facets & 5 sunshield sheets
    decimate_preserve_uv(jwst, max_tris=max_tris)

    # Orient cleanly so the iconic 18 gold hexagonal mirrors face 3/4 toward the camera (-Y)
    # In NASA raw coords: primary mirrors face +X, sunshield stretches along X & Y, tower rises along +Z.
    # Rotating +Z by (-90 + rot_z_deg) aims the gold hexagonal mirrors cleanly toward -Y (viewer)!
    place_object_xy(
        jwst,
        target_height=target_height,
        max_width=max_width,
        position=position,
        rot_deg=(rot_deg[0], rot_deg[1], -90.0 + rot_deg[2]),
    )
    # Center vertically around target orbit altitude `position[2]` (place_object_xy seated bottom at position[2])
    mins, maxs = get_world_bbox([jwst])
    cur_cy = (mins.z + maxs.z) * 0.5
    jwst.location.z += (position[2] - cur_cy)
    apply_all_transforms(jwst)
    return jwst
