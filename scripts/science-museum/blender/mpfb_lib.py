"""MPFB2 + MakeHuman System Assets anatomical hominin builder for Blender 5.3.1 (v4.1).

Builds anatomically accurate, posed, period-dressed hominins (`specimen_main`) for Stages 04-11:
- Auto-discovers user-installed MPFB2 extension (`bl_ext.blender_org.mpfb`) without `--factory-startup`.
- Applies species-specific macro details and morph targets (brow ridge, sloping forehead,
  prognathism, occipital vault, stature, limb proportions).
- Loads authentic `makehuman_system_assets` skins, eyes, eyebrows, and hair when installed
  (with clean procedural fallbacks if an asset is unavailable).
- Poses naturally via MPFB2's `game_engine` rig using deterministic world-space bone rotations,
  applies Armature & Helper-Mask modifiers into a clean Static Posed Mesh (100% compatible with
  Strata-Weave `EdgesGeometry` and `DioramaAnimator` grounded breathing).
- Enhances MakeHuman skin with micro-pore Bump, natural roughness variation & cavity AO, then
  Cycles-bakes clean glTF 2.0 PBR maps (`albedo.png`, `normal.png`, `orm.png`).
"""

from __future__ import annotations

import importlib
import math
import os
from dataclasses import dataclass, field
from typing import Any, Callable

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

from bake_lib import bake_and_replace_material
from pbr_lib import (
    BAKED_DIR,
    apply_all_transforms,
    assign_material,
    decimate_preserve_uv,
    get_world_bbox,
    hex_to_linear_rgba,
    join_mesh_objects,
    make_bmesh_obj,
    make_pbr_leather_fabric_material,
    make_pbr_wood_material,
    recalculate_normals_outside,
    set_smooth_by_angle,
    set_smooth_shading,
)


@dataclass
class MpfbServices:
    module_name: str
    HumanService: Any
    AssetService: Any
    TargetService: Any
    RigService: Any
    MaterialService: Any
    LocationService: Any


_CACHED_MPFB: MpfbServices | None = None


def load_mpfb_services() -> MpfbServices:
    """Discover and initialize the user-installed MPFB2 extension (requires running without --factory-startup)."""
    global _CACHED_MPFB
    if _CACHED_MPFB is not None:
        return _CACHED_MPFB

    candidates = [
        "bl_ext.blender_org.mpfb",
        "bl_ext.user_default.mpfb",
        "mpfb",
    ]
    base_mod_name: str | None = None
    for cand in candidates:
        try:
            importlib.import_module(cand)
            base_mod_name = cand
            break
        except ImportError:
            continue

    if base_mod_name is None:
        raise RuntimeError(
            "MPFB2 extension could not be imported. Ensure Blender 5.3 runs WITHOUT --factory-startup "
            "and has read access to %APPDATA%\\Blender Foundation\\Blender\\5.3\\extensions\\blender_org\\."
        )

    hs = importlib.import_module(f"{base_mod_name}.services.humanservice").HumanService
    asvc = importlib.import_module(f"{base_mod_name}.services.assetservice").AssetService
    tsvc = importlib.import_module(f"{base_mod_name}.services.targetservice").TargetService
    rsvc = importlib.import_module(f"{base_mod_name}.services.rigservice").RigService
    msvc = importlib.import_module(f"{base_mod_name}.services.materialservice").MaterialService
    lsvc = importlib.import_module(f"{base_mod_name}.services.locationservice").LocationService

    asvc.update_all_asset_lists()
    _CACHED_MPFB = MpfbServices(
        module_name=base_mod_name,
        HumanService=hs,
        AssetService=asvc,
        TargetService=tsvc,
        RigService=rsvc,
        MaterialService=msvc,
        LocationService=lsvc,
    )
    return _CACHED_MPFB


@dataclass(frozen=True)
class HomininSpec:
    stage_id: str
    species_key: str
    target_height_m: float = 1.74
    macro_details: dict[str, Any] = field(default_factory=dict)
    morph_targets: dict[str, float] = field(default_factory=dict)
    skin_keyword: str = "Middleage african male"
    hair_keyword: str = "afro01"
    hair_tint_hex: str = "#1C140F"
    eyebrow_keyword: str = "eyebrow003"
    eyebrow_tint_hex: str = "#1B130E"
    eye_variant: str = "low-poly"
    skin_grime_hex: str = "#3E291B"
    skin_grime_amount: float = 0.16
    skin_roughness_range: tuple[float, float] = (0.44, 0.70)
    # World-space bone rotation specs: bone_name -> list of (axis_str 'X'|'Y'|'Z', degrees)
    pose_world_rotations: dict[str, list[tuple[str, float]]] = field(default_factory=dict)
    finger_curl_r: float = 0.0
    finger_curl_l: float = 0.0
    body_max_tris: int = 18000
    body_bake_res: int = 1024
    gear_bake_res: int = 512
    spear_hand: str = "l"  # 'l' (viewer's right) or 'r' (viewer's left)
    # Optional extended morphology/coat/gear hooks (defaults preserve Stage 06 golden behavior)
    body_fur_mode: str = "none"  # "none" | "smithsonian_chestnut"
    body_fur_hex: str = "#5A331C"
    body_fur_tip_hex: str = "#8C5934"
    body_fur_dark_hex: str = "#2A150A"
    skin_cold_flush: float = 0.0
    hair_scale_xyz: tuple[float, float, float] | None = None
    hair_z_offset: float = 0.0
    disable_hair: bool = False
    gear_cache_salt: str = "paleolithic-gear-v2"
    custom_gear_builder: Callable[[dict[str, Any]], list[bpy.types.Object]] | None = None
    # Optional rigged MakeHuman system clothes/shoes (e.g. ("shoes03",)) baked cleanly into gear PBR
    clothes_keywords: tuple[str, ...] = ()
    clothes_material_builder: Callable[[str, bpy.types.Object], None] | None = None


def _find_target_path(mpfb: MpfbServices, fragment: str) -> str | None:
    targets_root = os.path.join(mpfb.LocationService.get_mpfb_data(), "targets")
    if not os.path.isdir(targets_root):
        return None
    frag_lower = fragment.lower()
    for root, _dirs, files in os.walk(targets_root):
        for fn in files:
            low = fn.lower()
            if low.endswith((".target.gz", ".target")) and frag_lower in low:
                return os.path.join(root, fn)
    return None


def _find_mhclo_asset(mpfb: MpfbServices, category: str, keyword: str) -> str | None:
    try:
        items = mpfb.AssetService.list_mhclo_assets(category)
    except Exception:
        return None
    kw = keyword.lower()
    for path in items:
        if kw in str(path).lower():
            return str(path)
    return str(items[0]) if items else None


def _find_skin_path(mpfb: MpfbServices, keyword: str) -> str | None:
    skins = mpfb.AssetService.get_asset_list("skins")
    if not skins:
        return None
    if keyword in skins:
        return skins[keyword].get("full_path")
    kw = keyword.lower()
    for name, meta in skins.items():
        if kw in name.lower():
            return meta.get("full_path")
    first = next(iter(skins.values()))
    return first.get("full_path")


def _select_only(obj: bpy.types.Object) -> None:
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_world_bone_rotations(
    rig: bpy.types.Object,
    rotations_by_bone: dict[str, list[tuple[str, float]]],
) -> None:
    """Apply clean world-axis rotations sequentially onto pose bones (parent-to-child hierarchy)."""
    _select_only(rig)
    bpy.ops.object.mode_set(mode="POSE")

    axis_map = {
        "X": Vector((1.0, 0.0, 0.0)),
        "Y": Vector((0.0, 1.0, 0.0)),
        "Z": Vector((0.0, 0.0, 1.0)),
    }

    for bone_name, ops in rotations_by_bone.items():
        pb = rig.pose.bones.get(bone_name)
        if pb is None:
            continue
        pb.rotation_mode = "QUATERNION"
        for axis_str, deg in ops:
            if abs(deg) < 1e-4:
                continue
            bpy.context.view_layer.update()
            world_axis = axis_map[axis_str.upper()]
            # Convert world rotation axis into bone's current local pose space
            bone_world_3x3 = (rig.matrix_world @ pb.matrix).to_3x3()
            local_axis = (bone_world_3x3.inverted() @ world_axis).normalized()
            delta_q = Quaternion(local_axis, math.radians(deg))
            pb.rotation_quaternion = (pb.rotation_quaternion @ delta_q).normalized()

    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")


def curl_hand_fingers(rig: bpy.types.Object, side: str = "r", strength: float = 0.82) -> None:
    """Curl finger phalanges naturally around a gripped spear/tool shaft."""
    if strength <= 0.01:
        return
    s = side.lower()
    _select_only(rig)
    bpy.ops.object.mode_set(mode="POSE")

    finger_bases = ("index", "middle", "ring", "pinky")
    for f in finger_bases:
        for seg, base_deg in (("01", 58.0), ("02", 74.0), ("03", 50.0)):
            pb = rig.pose.bones.get(f"{f}_{seg}_{s}")
            if pb is None:
                continue
            pb.rotation_mode = "XYZ"
            pb.rotation_euler.x += math.radians(base_deg * strength)

    # Opposing thumb curl around shaft
    for seg, rx, rz in (("01", 32.0, -20.0), ("02", 38.0, -14.0), ("03", 28.0, -10.0)):
        pb = rig.pose.bones.get(f"thumb_{seg}_{s}")
        if pb is None:
            continue
        pb.rotation_mode = "XYZ"
        sign = 1.0 if s == "r" else -1.0
        pb.rotation_euler.x += math.radians(rx * strength)
        pb.rotation_euler.z += math.radians(rz * strength * sign)

    bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode="OBJECT")


def get_bone_world_endpoints(rig: bpy.types.Object, bone_name: str) -> tuple[Vector, Vector]:
    """Return world-space (head, tail) of a posed bone after view_layer evaluation."""
    bpy.context.view_layer.update()
    pb = rig.pose.bones.get(bone_name)
    if pb is None:
        return Vector((0.0, 0.0, 1.0)), Vector((0.0, 0.0, 1.1))
    mw = rig.matrix_world
    return (mw @ pb.head), (mw @ pb.tail)


def _enhance_mpfb_skin_material(
    mat: bpy.types.Material,
    grime_hex: str = "#3E291B",
    grime_amount: float = 0.16,
    roughness_range: tuple[float, float] = (0.44, 0.70),
    cold_flush: float = 0.0,
) -> None:
    """Layer natural skin roughness, micro-pore bump, subtle patina, and optional Arctic cold flush."""
    if not mat or not mat.node_tree:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return

    bsdf.inputs["Metallic"].default_value = 0.0
    base_in = bsdf.inputs["Base Color"]
    orig_base_socket = base_in.links[0].from_socket if base_in.is_linked else None

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Fine skin pore + dry weather grain
    n_pores = nt.nodes.new("ShaderNodeTexNoise")
    n_pores.noise_type = "FBM"
    n_pores.inputs["Scale"].default_value = 95.0
    n_pores.inputs["Detail"].default_value = 8.0
    n_pores.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], n_pores.inputs["Vector"])

    # Macro skin variation (sun exposure / savanna earth patina)
    n_patina = nt.nodes.new("ShaderNodeTexNoise")
    n_patina.noise_type = "FBM"
    n_patina.inputs["Scale"].default_value = 6.5
    n_patina.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], n_patina.inputs["Vector"])

    # Cavity AO darkening
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 12
    ao.inputs["Distance"].default_value = 0.16

    if orig_base_socket is not None:
        # Subtle earth/sun-weathered mix
        grime_fac = nt.nodes.new("ShaderNodeMath")
        grime_fac.operation = "MULTIPLY"
        grime_fac.use_clamp = True
        grime_fac.inputs[1].default_value = grime_amount
        nt.links.new(n_patina.outputs["Fac"], grime_fac.inputs[0])

        mix_grime = nt.nodes.new("ShaderNodeMix")
        mix_grime.data_type = "RGBA"
        mix_grime.inputs["B"].default_value = hex_to_linear_rgba(grime_hex)
        nt.links.new(orig_base_socket, mix_grime.inputs["A"])
        nt.links.new(grime_fac.outputs["Value"], mix_grime.inputs["Factor"])

        color_sock = mix_grime.outputs["Result"]

        # Optional Ice Age cold rosy flush on upper face/cheeks/nose/brows (Neanderthal)
        if cold_flush > 0.01:
            sep_g = nt.nodes.new("ShaderNodeSeparateXYZ")
            nt.links.new(tc.outputs["Generated"], sep_g.inputs["Vector"])

            z_head = nt.nodes.new("ShaderNodeMapRange")
            z_head.clamp = True
            z_head.inputs["From Min"].default_value = 0.80
            z_head.inputs["From Max"].default_value = 0.94
            z_head.inputs["To Min"].default_value = 0.0
            z_head.inputs["To Max"].default_value = 1.0
            nt.links.new(sep_g.outputs["Z"], z_head.inputs["Value"])

            flush_mul = nt.nodes.new("ShaderNodeMath")
            flush_mul.operation = "MULTIPLY"
            flush_mul.use_clamp = True
            flush_mul.inputs[1].default_value = min(0.55, cold_flush)
            nt.links.new(z_head.outputs["Result"], flush_mul.inputs[0])

            flush_var = nt.nodes.new("ShaderNodeMath")
            flush_var.operation = "MULTIPLY"
            flush_var.use_clamp = True
            nt.links.new(flush_mul.outputs["Value"], flush_var.inputs[0])
            nt.links.new(n_patina.outputs["Fac"], flush_var.inputs[1])

            mix_flush = nt.nodes.new("ShaderNodeMix")
            mix_flush.data_type = "RGBA"
            mix_flush.inputs["B"].default_value = hex_to_linear_rgba("#9E4B42")
            nt.links.new(color_sock, mix_flush.inputs["A"])
            nt.links.new(flush_var.outputs["Value"], mix_flush.inputs["Factor"])
            color_sock = mix_flush.outputs["Result"]

        # Multiply subtle cavity AO (0.74..1.0) into Base Color so muscle/face folds read richly
        ao_map = nt.nodes.new("ShaderNodeMapRange")
        ao_map.clamp = True
        ao_map.inputs["From Min"].default_value = 0.0
        ao_map.inputs["From Max"].default_value = 1.0
        ao_map.inputs["To Min"].default_value = 0.74
        ao_map.inputs["To Max"].default_value = 1.0
        nt.links.new(ao.outputs["AO"], ao_map.inputs["Value"])

        mix_ao = nt.nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = 1.0
        nt.links.new(color_sock, mix_ao.inputs["A"])
        nt.links.new(ao_map.outputs["Result"], mix_ao.inputs["B"])

        for lk in list(base_in.links):
            nt.links.remove(lk)
        nt.links.new(mix_ao.outputs["Result"], base_in)

    # Textured skin roughness (forehead/nose oilier, shins/arms drier)
    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.clamp = True
    r_map.inputs["From Min"].default_value = 0.0
    r_map.inputs["From Max"].default_value = 1.0
    r_map.inputs["To Min"].default_value = roughness_range[0]
    r_map.inputs["To Max"].default_value = roughness_range[1]
    nt.links.new(n_patina.outputs["Fac"], r_map.inputs["Value"])
    for lk in list(bsdf.inputs["Roughness"].links):
        nt.links.remove(lk)
    nt.links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    # Micro skin-pore normal bump
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.003
    nt.links.new(n_pores.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


def _apply_smithsonian_body_fur_shader(
    mat: bpy.types.Material,
    landmarks: dict[str, Vector],
    fur_hex: str = "#5A331C",
    tip_hex: str = "#8C5934",
    dark_hex: str = "#2A150A",
) -> None:
    """Blend natural chestnut-brown body fur onto MPFB2 skin while preserving bare face/hands/feet.

    Follows museum-grade Smithsonian/AMNH *Australopithecus afarensis* reconstructions:
    - Face mask (around eyes, nose, lips), palms/fingers, and bare soles remain weathered dark-brown skin.
    - Torso, shoulders, upper/lower limbs, back, neck, and scalp transition smoothly into fine
      anisotropic combed chestnut-brown fur with micro hair-strand bump and warm highlights.
    """
    if not mat or not mat.node_tree:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return

    base_in = bsdf.inputs["Base Color"]
    skin_socket = base_in.links[0].from_socket if base_in.is_linked else None
    if skin_socket is None:
        return

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # 1. Anisotropic vertical combed fur strands (stretched along Z so hair flows downward naturally)
    mp_fur = nt.nodes.new("ShaderNodeMapping")
    mp_fur.inputs["Scale"].default_value = (4.8, 4.8, 0.72)
    nt.links.new(tc.outputs["Object"], mp_fur.inputs["Vector"])

    n_strands = nt.nodes.new("ShaderNodeTexNoise")
    n_strands.noise_type = "FBM"
    n_strands.inputs["Scale"].default_value = 54.0
    n_strands.inputs["Detail"].default_value = 12.0
    n_strands.inputs["Roughness"].default_value = 0.72
    n_strands.inputs["Distortion"].default_value = 0.45
    nt.links.new(mp_fur.outputs["Vector"], n_strands.inputs["Vector"])

    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.noise_type = "FBM"
    n_macro.inputs["Scale"].default_value = 9.0
    n_macro.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], n_macro.inputs["Vector"])

    f_blend = nt.nodes.new("ShaderNodeMix")
    f_blend.data_type = "FLOAT"
    f_blend.inputs["Factor"].default_value = 0.36
    nt.links.new(n_strands.outputs["Fac"], f_blend.inputs["A"])
    nt.links.new(n_macro.outputs["Fac"], f_blend.inputs["B"])

    fur_ramp = nt.nodes.new("ShaderNodeValToRGB")
    fur_ramp.color_ramp.elements[0].position = 0.22
    fur_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = fur_ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(fur_hex)
    fur_ramp.color_ramp.elements[2].position = 0.86
    fur_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(tip_hex)
    nt.links.new(f_blend.outputs["Result"], fur_ramp.inputs["Fac"])

    # Multiply cavity AO into fur color for anatomical muscle/joint depth
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 10
    ao.inputs["Distance"].default_value = 0.16
    ao_mr = nt.nodes.new("ShaderNodeMapRange")
    ao_mr.clamp = True
    ao_mr.inputs["To Min"].default_value = 0.62
    ao_mr.inputs["To Max"].default_value = 1.0
    nt.links.new(ao.outputs["AO"], ao_mr.inputs["Value"])

    fur_ao = nt.nodes.new("ShaderNodeMix")
    fur_ao.data_type = "RGBA"
    fur_ao.blend_type = "MULTIPLY"
    fur_ao.inputs["Factor"].default_value = 1.0
    nt.links.new(fur_ramp.outputs["Color"], fur_ao.inputs["A"])
    nt.links.new(ao_mr.outputs["Result"], fur_ao.inputs["B"])

    # 2. Compute smooth bare-skin protection zones in Object space using exact posed bone landmarks!
    def _sphere_mask(center: Vector, r_inner: float, r_outer: float) -> bpy.types.NodeSocket:
        dist = nt.nodes.new("ShaderNodeVectorMath")
        dist.operation = "DISTANCE"
        dist.inputs[1].default_value = (center.x, center.y, center.z)
        nt.links.new(tc.outputs["Object"], dist.inputs[0])

        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value = r_inner
        mr.inputs["From Max"].default_value = r_outer
        mr.inputs["To Min"].default_value = 0.0  # 0 = bare skin inside zone
        mr.inputs["To Max"].default_value = 1.0  # 1 = fur outside zone
        nt.links.new(dist.outputs["Value"], mr.inputs["Value"])
        return mr.outputs["Result"]

    head_mid = landmarks["head"].lerp(landmarks["head_t"], 0.42)
    face_center = Vector((head_mid.x, head_mid.y - 0.088, head_mid.z - 0.014))
    m_face = _sphere_mask(face_center, 0.068, 0.118)
    m_hand_l = _sphere_mask(landmarks["middle_02_l"], 0.068, 0.125)
    m_hand_r = _sphere_mask(landmarks["middle_02_r"], 0.068, 0.125)

    # Bare feet (below ankle Z)
    sep_obj = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep_obj.inputs["Vector"])
    foot_z = min(landmarks["foot_l"].z, landmarks["foot_r"].z)
    m_feet = nt.nodes.new("ShaderNodeMapRange")
    m_feet.clamp = True
    m_feet.inputs["From Min"].default_value = foot_z - 0.01
    m_feet.inputs["From Max"].default_value = foot_z + 0.075
    m_feet.inputs["To Min"].default_value = 0.0
    m_feet.inputs["To Max"].default_value = 1.0
    nt.links.new(sep_obj.outputs["Z"], m_feet.inputs["Value"])

    # Combine masks via MULTIPLY so any bare region keeps skin visible, with organic feathery noise edge
    def _mul(a: bpy.types.NodeSocket, b: bpy.types.NodeSocket) -> bpy.types.NodeSocket:
        m = nt.nodes.new("ShaderNodeMath")
        m.operation = "MULTIPLY"
        m.use_clamp = True
        nt.links.new(a, m.inputs[0])
        nt.links.new(b, m.inputs[1])
        return m.outputs["Value"]

    fur_mask = _mul(_mul(m_face, m_hand_l), _mul(m_hand_r, m_feet.outputs["Result"]))

    # Organic feathered fur coverage (slightly sparser on chest/belly center, richer on back/shoulders/limbs)
    cov_boost = nt.nodes.new("ShaderNodeMapRange")
    cov_boost.clamp = True
    cov_boost.inputs["From Min"].default_value = 0.18
    cov_boost.inputs["From Max"].default_value = 0.78
    cov_boost.inputs["To Min"].default_value = 0.74
    cov_boost.inputs["To Max"].default_value = 0.96
    nt.links.new(n_macro.outputs["Fac"], cov_boost.inputs["Value"])
    fur_factor = _mul(fur_mask, cov_boost.outputs["Result"])

    # Mix skin -> fur color
    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    nt.links.new(skin_socket, mix_col.inputs["A"])
    nt.links.new(fur_ao.outputs["Result"], mix_col.inputs["B"])
    nt.links.new(fur_factor, mix_col.inputs["Factor"])

    for lk in list(base_in.links):
        nt.links.remove(lk)
    nt.links.new(mix_col.outputs["Result"], base_in)

    # Fur roughness (drier matte fur ~0.72..0.90 vs smoother bare face skin ~0.52..0.68)
    rough_in = bsdf.inputs["Roughness"]
    orig_r = rough_in.links[0].from_socket if rough_in.is_linked else None
    fur_r = nt.nodes.new("ShaderNodeMapRange")
    fur_r.clamp = True
    fur_r.inputs["To Min"].default_value = 0.70
    fur_r.inputs["To Max"].default_value = 0.90
    nt.links.new(n_strands.outputs["Fac"], fur_r.inputs["Value"])

    if orig_r is not None:
        mix_r = nt.nodes.new("ShaderNodeMix")
        mix_r.data_type = "FLOAT"
        nt.links.new(orig_r, mix_r.inputs["A"])
        nt.links.new(fur_r.outputs["Result"], mix_r.inputs["B"])
        nt.links.new(fur_factor, mix_r.inputs["Factor"])
        for lk in list(rough_in.links):
            nt.links.remove(lk)
        nt.links.new(mix_r.outputs["Result"], rough_in)

    # Strong combed hair-strand normal bump ONLY where fur grows
    norm_in = bsdf.inputs["Normal"]
    orig_n = norm_in.links[0].from_socket if norm_in.is_linked else None
    fur_bump_str = nt.nodes.new("ShaderNodeMath")
    fur_bump_str.operation = "MULTIPLY"
    fur_bump_str.use_clamp = True
    fur_bump_str.inputs[1].default_value = 0.44
    nt.links.new(fur_factor, fur_bump_str.inputs[0])

    fur_bump = nt.nodes.new("ShaderNodeBump")
    fur_bump.inputs["Distance"].default_value = 0.006
    nt.links.new(fur_bump_str.outputs["Value"], fur_bump.inputs["Strength"])
    nt.links.new(n_strands.outputs["Fac"], fur_bump.inputs["Height"])
    if orig_n is not None:
        nt.links.new(orig_n, fur_bump.inputs["Normal"])
    for lk in list(norm_in.links):
        nt.links.remove(lk)
    nt.links.new(fur_bump.outputs["Normal"], norm_in)


def _clean_alpha_card_material(
    obj: bpy.types.Object,
    mat_name: str,
    tint_hex: str,
    roughness: float = 0.72,
    save_dir: str | None = None,
    max_res: int = 512,
) -> None:
    """Convert MakeHuman hair/eyebrow MAKESKIN into clean glTF 2.0 alpha-masked material."""
    if not obj.data.materials:
        return
    src_mat = obj.data.materials[0]
    if not src_mat or not src_mat.node_tree:
        return

    src_img = next(
        (n.image for n in src_mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image is not None),
        None,
    )

    mat = bpy.data.materials.new(name=mat_name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["IOR"].default_value = 1.5
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Blender 5.3 glTF exporter maps CLIP / hashed blend or alpha threshold via material alpha
    try:
        mat.blend_method = "CLIP"
        mat.alpha_threshold = 0.35
    except Exception:
        pass
    mat.use_backface_culling = False

    if src_img is not None:
        # Bake a tinted compact RGBA PNG into v4/baked so the exported glTF is self-contained & fast
        if save_dir is not None:
            os.makedirs(save_dir, exist_ok=True)
            out_png = os.path.join(save_dir, f"{mat_name}.png")
            import numpy as np

            w, h = src_img.size
            pix = np.empty(w * h * 4, dtype=np.float32)
            src_img.pixels.foreach_get(pix)
            arr = pix.reshape((h, w, 4))
            # Parse tint directly in sRGB [0..1] (since `new_img.pixels` writes direct byte/sRGB values)
            h_hex = tint_hex.lstrip("#")
            sr, sg, sb = (int(h_hex[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
            lum = 0.48 + 0.72 * (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2])
            arr[:, :, 0] = np.clip(sr * lum, 0.0, 1.0)
            arr[:, :, 1] = np.clip(sg * lum, 0.0, 1.0)
            arr[:, :, 2] = np.clip(sb * lum, 0.0, 1.0)

            new_img = bpy.data.images.new(name=f"{mat_name}_tex", width=w, height=h, alpha=True)
            new_img.colorspace_settings.name = "sRGB"
            new_img.pixels.foreach_set(arr.ravel())
            if max(w, h) > max_res:
                scale = max_res / float(max(w, h))
                new_img.scale(max(64, int(w * scale)), max(64, int(h * scale)))
            new_img.filepath_raw = out_png
            new_img.file_format = "PNG"
            new_img.save()
            bpy.data.images.remove(new_img)
            use_img = bpy.data.images.load(out_png, check_existing=True)
            use_img.colorspace_settings.name = "sRGB"
        else:
            use_img = src_img

        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = use_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    else:
        bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(tint_hex)

    obj.data.materials.clear()
    obj.data.materials.append(mat)


def _clean_eye_material(obj: bpy.types.Object, mat_name: str, save_dir: str) -> None:
    """Convert MakeHuman eye texture into crisp opaque glossy PBR eyes (0 WebGL alpha-sort artifacts)."""
    if not obj.data.materials:
        return
    src_mat = obj.data.materials[0]
    src_img = (
        next(
            (n.image for n in src_mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image is not None),
            None,
        )
        if src_mat and src_mat.node_tree
        else None
    )

    mat = bpy.data.materials.new(name=mat_name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.08
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["IOR"].default_value = 1.5
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if src_img is not None:
        os.makedirs(save_dir, exist_ok=True)
        out_png = os.path.join(save_dir, f"{mat_name}.png")
        w, h = src_img.size
        import numpy as np

        pix = np.empty(w * h * 4, dtype=np.float32)
        src_img.pixels.foreach_get(pix)
        new_img = bpy.data.images.new(name=f"{mat_name}_tex", width=w, height=h, alpha=False)
        new_img.colorspace_settings.name = "sRGB"
        new_img.pixels.foreach_set(pix)
        if max(w, h) > 256:
            new_img.scale(256, 256)
        new_img.filepath_raw = out_png
        new_img.file_format = "PNG"
        new_img.save()
        bpy.data.images.remove(new_img)
        use_img = bpy.data.images.load(out_png, check_existing=True)
        use_img.colorspace_settings.name = "sRGB"

        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = use_img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#3D2818")

    obj.data.materials.clear()
    obj.data.materials.append(mat)


def _apply_all_modifiers_and_clear_parent(obj: bpy.types.Object) -> None:
    """Bake active ShapeKeys + Armature + Mask + Subsurf cleanly via depsgraph into a static mesh."""
    _select_only(obj)
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    new_mesh = bpy.data.meshes.new_from_object(eval_obj, preserve_all_data_layers=True, depsgraph=depsgraph)
    old_mesh = obj.data
    mw = obj.matrix_world.copy()
    obj.modifiers.clear()
    obj.parent = None
    obj.data = new_mesh
    obj.matrix_world = mw
    if old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)

    apply_all_transforms(obj)
    # NOTE: Do NOT call `recalculate_normals_outside(obj)` here — MakeHuman body/clothes/hair meshes
    # already have outward-authored normals, and calling `recalc_face_normals` after a `MASK` modifier
    # deletes hidden torso faces can flip open-ended arm/hand tube islands inside-out (causing AO=0)!


# ---------------------------------------------------------------------------
# Paleolithic Sculpted Gear Helpers (Fitted to Live Posed Rig Bones)
# ---------------------------------------------------------------------------


def _sample_body_cross_section(
    body_obj: bpy.types.Object,
    center_xy: tuple[float, float],
    z_level: float,
    angle_rad: float,
    fallback_r: float = 0.14,
) -> float:
    """Raycast inward toward `body_obj` at `(z_level, angle_rad)` to measure exact surface radius."""
    cx, cy = center_xy
    dx = math.cos(angle_rad)
    dy = math.sin(angle_rad)
    origin = Vector((cx + dx * 0.65, cy + dy * 0.65, z_level))
    direction = Vector((-dx, -dy, 0.0))
    ok, hit_loc, _normal, _face = body_obj.ray_cast(origin, direction)
    if ok:
        r = math.hypot(hit_loc.x - cx, hit_loc.y - cy)
        if 0.04 < r < 0.42:
            return r
    return fallback_r


def sculpt_paleolithic_loincloth(
    body_obj: bpy.types.Object,
    pelvis_head: Vector,
    mat_hide: bpy.types.Material,
    mat_cord: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Sculpt a body-hugging draped rawhide loincloth + waist cord conformed directly to `body_obj`."""
    parts: list[bpy.types.Object] = []
    waist_z = pelvis_head.z + 0.030
    cx = pelvis_head.x
    cy = pelvis_head.y

    # Measure smooth radial profile directly from the posed body surface at waist & hip bands
    segs = 44
    waist_radii: list[float] = []
    hip_radii: list[float] = []
    thigh_radii: list[float] = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        r_w = _sample_body_cross_section(body_obj, (cx, cy), waist_z, ang, fallback_r=0.145)
        r_h = _sample_body_cross_section(body_obj, (cx, cy), waist_z - 0.11, ang, fallback_r=0.168)
        r_t = _sample_body_cross_section(body_obj, (cx, cy), waist_z - 0.24, ang, fallback_r=0.175)
        waist_radii.append(r_w)
        hip_radii.append(max(r_w, r_h))
        thigh_radii.append(max(r_h, r_t))

    # Smooth profiles slightly so hide bridges naturally across glute/thigh clefts
    def _smooth_ring(vals: list[float], passes: int = 2) -> list[float]:
        cur = list(vals)
        n = len(cur)
        for _ in range(passes):
            cur = [0.25 * cur[(i - 1) % n] + 0.50 * cur[i] + 0.25 * cur[(i + 1) % n] for i in range(n)]
        return cur

    waist_radii = _smooth_ring(waist_radii, passes=2)
    hip_radii = _smooth_ring(hip_radii, passes=3)
    thigh_radii = _smooth_ring(thigh_radii, passes=4)

    # 1. Snug twisted rawhide waist cord hugging skin (+8mm)
    bm_belt = bmesh.new()
    tube_segs = 10
    cord_r = 0.0115
    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        dip = -0.024 * max(0.0, -math.sin(ang))
        r_surf = waist_radii[i] + 0.008
        p = Vector((cx + math.cos(ang) * r_surf, cy + math.sin(ang) * r_surf, waist_z + dip))
        radial = Vector((math.cos(ang), math.sin(ang), 0.0)).normalized()
        up = Vector((0.0, 0.0, 1.0))
        row = []
        for ts in range(tube_segs):
            ta = (2.0 * math.pi * ts) / tube_segs
            r_mod = cord_r * (1.0 + 0.15 * math.sin(ang * 9.0 + ta * 2.0))
            row.append(bm_belt.verts.new(p + radial * (math.cos(ta) * r_mod) + up * (math.sin(ta) * r_mod)))
        rings.append(row)
    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for ts in range(tube_segs):
            tn = (ts + 1) % tube_segs
            bm_belt.faces.new((r0[ts], r0[tn], r1[tn], r1[ts]))
    parts.append(make_bmesh_obj("erectus_waist_cord", bm_belt, mat=mat_cord, smooth_angle_deg=45.0))

    # 2. Wrap-around tanned animal hide loincloth hugging waist -> draping organically over hips & thighs
    bm_hide = bmesh.new()
    h_rows = 14
    skirt_len = 0.35
    grid: list[list[bmesh.types.BMVert]] = []
    for ri in range(h_rows + 1):
        t = ri / float(h_rows)
        row = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            front_dip = -0.024 * max(0.0, -math.sin(ang)) * (1.0 - 0.55 * t)
            side_slit = 0.088 * (math.cos(ang) ** 2) * (t ** 1.25)
            jagged_hem = (0.022 * math.sin(ang * 5.0 + 0.8) + 0.014 * math.cos(ang * 9.0)) * (t ** 1.5)
            fold = (0.009 * math.sin(ang * 8.0 + t * 2.4) + 0.005 * math.cos(ang * 13.0)) * (t ** 0.85)
            # Interpolate waist -> hip -> flared thigh contour with snug clearance
            if t < 0.45:
                u = t / 0.45
                base_r = waist_radii[si] * (1.0 - u) + hip_radii[si] * u
            else:
                u = (t - 0.45) / 0.55
                base_r = hip_radii[si] * (1.0 - u) + (thigh_radii[si] + 0.024 * u) * u
            r = base_r + 0.005 + 0.012 * t + fold
            x = cx + math.cos(ang) * r
            y = cy + math.sin(ang) * r
            z = waist_z + 0.006 + front_dip - (skirt_len - side_slit + jagged_hem) * t
            row.append(bm_hide.verts.new(Vector((x, y, z))))
        grid.append(row)

    for ri in range(h_rows):
        for si in range(segs):
            sn = (si + 1) % segs
            bm_hide.faces.new((grid[ri][si], grid[ri + 1][si], grid[ri + 1][sn], grid[ri][sn]))

    hide_obj = make_bmesh_obj("erectus_hide_loincloth", bm_hide, mat=mat_hide, smooth_angle_deg=45.0)
    _select_only(hide_obj)
    sol = hide_obj.modifiers.new(name="HideThickness", type="SOLIDIFY")
    sol.thickness = 0.009
    sol.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol.name)
    recalculate_normals_outside(hide_obj)
    set_smooth_by_angle(hide_obj, 42.0)
    parts.append(hide_obj)

    return parts


def sculpt_diagonal_leather_strap(
    body_obj: bpy.types.Object,
    shoulder_pos: Vector,
    hip_pos: Vector,
    torso_center: Vector,
    mat_cord: bpy.types.Material,
) -> bpy.types.Object:
    """Create a weathered rawhide sling strap raycast-conformed cleanly onto the torso surface."""
    bm = bmesh.new()
    segs = 44
    strap_w = 0.034
    strap_t = 0.009

    # Sample actual chest/shoulder/back surface points via inward raycast around diagonal loop
    pts: list[Vector] = []
    normals: list[Vector] = []
    for i in range(segs):
        t = i / float(segs)
        ang = t * 2.0 * math.pi  # 0=top shoulder, pi/2=front chest, pi=hip side, 3pi/2=back
        s = 0.5 - 0.5 * math.cos(ang)  # 0 at shoulder, 1 at hip
        anchor = shoulder_pos.lerp(hip_pos, s)
        # Ray direction outward from torso spine at this height
        if s < 0.08:
            out_dir = Vector((0.0, -math.sin(ang) * 0.4, 1.0)).normalized()
        else:
            side_sign = 1.0 if hip_pos.x >= torso_center.x else -1.0
            out_dir = Vector((side_sign * (s ** 1.4) * 0.65, -math.sin(ang), 0.12 * (1.0 - s))).normalized()

        ray_origin = anchor + out_dir * 0.55
        ok, hit_loc, hit_norm, _face = body_obj.ray_cast(ray_origin, -out_dir)
        if ok and (hit_loc - anchor).length < 0.34:
            p = hit_loc + out_dir * 0.007
            n = (hit_norm * 0.6 + out_dir * 0.4).normalized()
        else:
            p = anchor + out_dir * 0.13
            n = out_dir
        pts.append(p)
        normals.append(n)

    # Smooth path gently so strap lies flat & taut over pectoral/collarbone creases
    for _ in range(2):
        smoothed: list[Vector] = []
        for i in range(segs):
            p_sm = pts[(i - 1) % segs] * 0.25 + pts[i] * 0.50 + pts[(i + 1) % segs] * 0.25
            # Re-push slightly outside body surface if smoothing pulled inward
            ok, hit_loc, _hn, _f = body_obj.ray_cast(p_sm + normals[i] * 0.25, -normals[i])
            if ok and (p_sm - hit_loc).dot(normals[i]) < 0.005:
                p_sm = hit_loc + normals[i] * 0.007
            smoothed.append(p_sm)
        pts = smoothed

    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(segs):
        p_prev = pts[(i - 1) % segs]
        p_curr = pts[i]
        p_next = pts[(i + 1) % segs]
        tangent = (p_next - p_prev).normalized()
        out_dir = normals[i]
        width_dir = tangent.cross(out_dir)
        if width_dir.length < 1e-4:
            width_dir = Vector((1.0, 0.0, 0.0))
        width_dir.normalize()
        hw = strap_w * 0.5
        ht = strap_t * 0.5
        ring = [
            bm.verts.new(p_curr - width_dir * hw - out_dir * ht),
            bm.verts.new(p_curr + width_dir * hw - out_dir * ht),
            bm.verts.new(p_curr + width_dir * hw + out_dir * ht),
            bm.verts.new(p_curr - width_dir * hw + out_dir * ht),
        ]
        rings.append(ring)

    for i in range(segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % segs]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))

    return make_bmesh_obj("erectus_chest_strap", bm, mat=mat_cord, smooth_angle_deg=40.0)


def sculpt_hunting_spear(
    grip_center: Vector,
    spear_dir: Vector,
    length: float = 1.84,
    grip_ratio: float = 0.54,
    mat_shaft: bpy.types.Material | None = None,
    mat_lash: bpy.types.Material | None = None,
    mat_tip: bpy.types.Material | None = None,
) -> list[bpy.types.Object]:
    """Sculpt a fire-hardened Paleolithic wooden hunting spear anchored cleanly in `grip_center`."""
    d = spear_dir.normalized()
    ref = Vector((0.0, 1.0, 0.0)) if abs(d.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    u = d.cross(ref).normalized()
    v = d.cross(u).normalized()

    butt_pos = grip_center - d * (length * grip_ratio)
    tip_start = butt_pos + d * (length * 0.84)
    tip_end = butt_pos + d * length

    def _build_tapered_segment(
        name: str,
        p0: Vector,
        p1: Vector,
        r_fn: Any,
        rings: int,
        segs: int,
        mat: bpy.types.Material | None,
    ) -> bpy.types.Object:
        bm = bmesh.new()
        rows: list[list[bmesh.types.BMVert]] = []
        for ri in range(rings + 1):
            t = ri / float(rings)
            p = p0.lerp(p1, t)
            # Subtle organic hand-carved sapling crook
            wobble = u * (math.sin(t * math.pi * 2.2) * 0.004) + v * (math.cos(t * math.pi * 1.7) * 0.003)
            rad = r_fn(t)
            row = []
            for si in range(segs):
                ang = (2.0 * math.pi * si) / segs
                knot = 1.0 + 0.06 * math.sin(ang * 4.0 + t * 9.0)
                offset = (u * math.cos(ang) + v * math.sin(ang)) * (rad * knot)
                row.append(bm.verts.new(p + wobble + offset))
            rows.append(row)
        for ri in range(rings):
            for si in range(segs):
                sn = (si + 1) % segs
                bm.faces.new((rows[ri][si], rows[ri][sn], rows[ri + 1][sn], rows[ri + 1][si]))
        bm.faces.new(list(reversed(rows[0])))
        bm.faces.new(rows[-1])
        return make_bmesh_obj(name, bm, mat=mat, smooth_angle_deg=42.0)

    # Wooden shaft
    shaft = _build_tapered_segment(
        "erectus_spear_shaft",
        butt_pos,
        tip_start,
        lambda t: 0.015 + 0.004 * math.sin(t * math.pi),
        rings=16,
        segs=14,
        mat=mat_shaft,
    )
    # Fire-hardened sharpened spear point
    tip = _build_tapered_segment(
        "erectus_spear_tip",
        tip_start - d * 0.02,
        tip_end,
        lambda t: max(0.0018, 0.0185 * (1.0 - t) ** 0.82),
        rings=8,
        segs=12,
        mat=mat_tip or mat_shaft,
    )
    # Rawhide hand-grip wrap around `grip_center`
    grip_wrap = _build_tapered_segment(
        "erectus_spear_grip",
        grip_center - d * 0.085,
        grip_center + d * 0.085,
        lambda t: 0.0215 + 0.002 * math.sin(t * math.pi * 9.0),
        rings=14,
        segs=14,
        mat=mat_lash or mat_shaft,
    )
    return [shaft, tip, grip_wrap]


# ---------------------------------------------------------------------------
# Main MPFB2 Hominin Assembly Function
# ---------------------------------------------------------------------------


def build_mpfb_hominin(
    spec: HomininSpec,
    position_xy: tuple[float, float] = (0.0, 0.0),
    rot_z_deg: float = 0.0,
    with_paleolithic_gear: bool = True,
    with_spear: bool = True,
    bake_pbr: bool = True,
    force_rebake: bool = False,
) -> bpy.types.Object:
    """Create, morph, dress, pose, bake PBR, and finalize an MPFB2 `specimen_main` mesh."""
    mpfb = load_mpfb_services()
    asset_tex_dir = os.path.join(BAKED_DIR, spec.stage_id, f"{spec.species_key}_assets")

    # 1. Create base anatomical human via MPFB2 (`detailed_helpers=True` is REQUIRED so JointCubes
    #    exist and `add_builtin_rig` fits every bone accurately to the morphed + grounded body!)
    macro = mpfb.TargetService.get_default_macro_info_dict()
    for k, v in spec.macro_details.items():
        if k == "race" and isinstance(v, dict):
            macro["race"].update(v)
        else:
            macro[k] = v

    human = mpfb.HumanService.create_human(
        mask_helpers=True,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )
    human.name = f"{spec.species_key}_body"

    # 2. Apply species-specific anatomical morph targets (e.g. brow ridge, sloping forehead, jaw)
    for target_frag, weight in spec.morph_targets.items():
        tpath = _find_target_path(mpfb, target_frag)
        if tpath is not None:
            try:
                mpfb.TargetService.load_target(human, tpath, weight=float(weight))
            except Exception as err:
                print(f"[V4 MPFB] WARN target {target_frag}: {err}", flush=True)

    # 3. Assign MakeHuman System Assets skin
    skin_path = _find_skin_path(mpfb, spec.skin_keyword)
    if skin_path:
        mpfb.HumanService.set_character_skin(
            skin_path,
            human,
            skin_type="MAKESKIN",
            material_instances=False,
        )
        for mat in human.data.materials:
            if mat:
                _enhance_mpfb_skin_material(
                    mat,
                    grime_hex=spec.skin_grime_hex,
                    grime_amount=spec.skin_grime_amount,
                    roughness_range=spec.skin_roughness_range,
                    cold_flush=spec.skin_cold_flush,
                )

    # 4. Attach built-in game_engine rig FIRST (fitted to JointCubes + morphed body), then add
    #    eyes/eyebrows/hair so MPFB2 automatically binds & weight-interpolates them onto the fitted rig!
    rig = mpfb.HumanService.add_builtin_rig(human, "game_engine", import_weights=True)
    mpfb.HumanService.refit(human)
    bpy.context.view_layer.update()

    accessory_objs: list[tuple[str, bpy.types.Object]] = []

    eye_path = _find_mhclo_asset(mpfb, "eyes", spec.eye_variant)
    if eye_path:
        eye_obj = mpfb.HumanService.add_mhclo_asset(
            eye_path,
            human,
            asset_type="Eyes",
            subdiv_levels=1 if "low-poly" in eye_path else 0,
            material_type="MAKESKIN",
        )
        accessory_objs.append(("eyes", eye_obj))

    brow_path = _find_mhclo_asset(mpfb, "eyebrows", spec.eyebrow_keyword)
    if brow_path:
        brow_obj = mpfb.HumanService.add_mhclo_asset(
            brow_path,
            human,
            asset_type="Eyebrows",
            subdiv_levels=0,
            material_type="MAKESKIN",
        )
        accessory_objs.append(("eyebrows", brow_obj))

    if not spec.disable_hair:
        hair_path = _find_mhclo_asset(mpfb, "hair", spec.hair_keyword)
        if hair_path:
            hair_obj = mpfb.HumanService.add_mhclo_asset(
                hair_path,
                human,
                asset_type="Hair",
                subdiv_levels=0,
                material_type="MAKESKIN",
            )
            accessory_objs.append(("hair", hair_obj))

    loaded_clothes: list[tuple[str, bpy.types.Object]] = []
    for cl_kw in spec.clothes_keywords:
        cl_path = _find_mhclo_asset(mpfb, "clothes", cl_kw)
        if cl_path:
            try:
                cl_obj = mpfb.HumanService.add_mhclo_asset(
                    cl_path,
                    human,
                    asset_type="Clothes",
                    subdiv_levels=0,
                    material_type="MAKESKIN",
                )
                loaded_clothes.append((cl_kw, cl_obj))
            except Exception as err:
                print(f"[V4 MPFB] WARN clothes {cl_kw}: {err}", flush=True)

    # 5. Pose naturally in world axes + curl fingers
    if spec.pose_world_rotations:
        apply_world_bone_rotations(rig, spec.pose_world_rotations)
    if spec.finger_curl_r > 0.01:
        curl_hand_fingers(rig, side="r", strength=spec.finger_curl_r)
    if spec.finger_curl_l > 0.01:
        curl_hand_fingers(rig, side="l", strength=spec.finger_curl_l)

    # Read exact posed bone landmarks BEFORE removing the armature!
    pelvis_h, _pelvis_t = get_bone_world_endpoints(rig, "pelvis")
    thigh_l_h, _ = get_bone_world_endpoints(rig, "thigh_l")
    thigh_r_h, _ = get_bone_world_endpoints(rig, "thigh_r")
    calf_l_h, calf_l_t = get_bone_world_endpoints(rig, "calf_l")
    calf_r_h, calf_r_t = get_bone_world_endpoints(rig, "calf_r")
    spine1_h, _ = get_bone_world_endpoints(rig, "spine_01")
    spine2_h, _ = get_bone_world_endpoints(rig, "spine_02")
    spine3_h, _ = get_bone_world_endpoints(rig, "spine_03")
    neck_h, _ = get_bone_world_endpoints(rig, "neck_01")
    sh_l_h, _ = get_bone_world_endpoints(rig, "upperarm_l")
    sh_r_h, _ = get_bone_world_endpoints(rig, "upperarm_r")
    lo_l_h, _ = get_bone_world_endpoints(rig, "lowerarm_l")
    lo_r_h, _ = get_bone_world_endpoints(rig, "lowerarm_r")
    hand_l_h, hand_l_t = get_bone_world_endpoints(rig, "hand_l")
    hand_r_h, hand_r_t = get_bone_world_endpoints(rig, "hand_r")
    _, mid_l_t = get_bone_world_endpoints(rig, "middle_02_l")
    _, mid_r_t = get_bone_world_endpoints(rig, "middle_02_r")
    spear_side = spec.spear_hand.lower()
    hand_s_h = hand_l_h if spear_side == "l" else hand_r_h
    mid_s_t = mid_l_t if spear_side == "l" else mid_r_t
    head_h, head_t = get_bone_world_endpoints(rig, "head")
    foot_l_h, foot_l_t = get_bone_world_endpoints(rig, "foot_l")
    foot_r_h, foot_r_t = get_bone_world_endpoints(rig, "foot_r")
    body_stature_pre_scale = max(0.8, head_t.z - min(foot_l_h.z, foot_r_h.z) + 0.08)

    landmarks: dict[str, Vector] = {
        "pelvis": pelvis_h,
        "thigh_l": thigh_l_h,
        "thigh_r": thigh_r_h,
        "calf_l": calf_l_h,
        "calf_l_t": calf_l_t,
        "calf_r": calf_r_h,
        "calf_r_t": calf_r_t,
        "spine_01": spine1_h,
        "spine_02": spine2_h,
        "spine_03": spine3_h,
        "neck": neck_h,
        "head": head_h,
        "head_t": head_t,
        "upperarm_l": sh_l_h,
        "upperarm_r": sh_r_h,
        "lowerarm_l": lo_l_h,
        "lowerarm_r": lo_r_h,
        "hand_l": hand_l_h,
        "hand_l_t": hand_l_t,
        "hand_r": hand_r_h,
        "hand_r_t": hand_r_t,
        "middle_02_l": mid_l_t,
        "middle_02_r": mid_r_t,
        "foot_l": foot_l_h,
        "foot_l_t": foot_l_t,
        "foot_r": foot_r_h,
        "foot_r_t": foot_r_t,
    }

    # 6. Apply Armature + ShapeKeys + Helper-Mask into crisp Static Posed Meshes
    _apply_all_modifiers_and_clear_parent(human)
    set_smooth_shading(human, True)

    # Apply anatomical body-fur shader AFTER static pose so Object coordinates match live landmarks!
    if spec.body_fur_mode == "smithsonian_chestnut":
        for mat in human.data.materials:
            if mat:
                _apply_smithsonian_body_fur_shader(
                    mat,
                    landmarks=landmarks,
                    fur_hex=spec.body_fur_hex,
                    tip_hex=spec.body_fur_tip_hex,
                    dark_hex=spec.body_fur_dark_hex,
                )

    posed_accessories: list[tuple[str, bpy.types.Object]] = []
    for kind, acc in accessory_objs:
        _apply_all_modifiers_and_clear_parent(acc)
        if kind == "hair" and (spec.hair_scale_xyz is not None or abs(spec.hair_z_offset) > 1e-4):
            h_mins, h_maxs = get_world_bbox([acc])
            hc = (h_mins + h_maxs) * 0.5
            sx, sy, sz = spec.hair_scale_xyz or (1.0, 1.0, 1.0)
            for v in acc.data.vertices:
                v.co.x = hc.x + (v.co.x - hc.x) * sx
                v.co.y = hc.y + (v.co.y - hc.y) * sy
                v.co.z = hc.z + (v.co.z - hc.z) * sz + spec.hair_z_offset
            acc.data.update()
        set_smooth_shading(acc, True)
        posed_accessories.append((kind, acc))

    posed_clothes: list[bpy.types.Object] = []
    for cl_kw, cl_obj in loaded_clothes:
        _apply_all_modifiers_and_clear_parent(cl_obj)
        set_smooth_shading(cl_obj, True)
        if spec.clothes_material_builder is not None:
            spec.clothes_material_builder(cl_kw, cl_obj)
        posed_clothes.append(cl_obj)

    # Remove temporary armature cleanly
    bpy.data.objects.remove(rig, do_unlink=True)

    # Decimate body gently if above budget while preserving MakeHuman UVMap
    decimate_preserve_uv(human, max_tris=spec.body_max_tris)

    # 7. Author period clothing & spear fitted directly onto the posed body coordinates
    gear_parts: list[bpy.types.Object] = list(posed_clothes)
    if with_paleolithic_gear:
        mat_hide = make_pbr_leather_fabric_material(
            f"{spec.species_key}_hide_mat",
            base_hex="#684127",
            worn_hex="#926341",
            crevice_hex="#2B190E",
            scale=18.0,
        )
        mat_cord = make_pbr_leather_fabric_material(
            f"{spec.species_key}_cord_mat",
            base_hex="#472C1A",
            worn_hex="#6E482D",
            crevice_hex="#1F120A",
            scale=26.0,
        )
        gear_parts.extend(
            sculpt_paleolithic_loincloth(
                body_obj=human,
                pelvis_head=pelvis_h,
                mat_hide=mat_hide,
                mat_cord=mat_cord,
            )
        )
        # Diagonal rawhide chest strap raycast-conformed cleanly across shoulder & torso
        strap_sh = sh_r_h if spear_side == "l" else sh_l_h
        strap_hip = thigh_l_h if spear_side == "l" else thigh_r_h
        gear_parts.append(
            sculpt_diagonal_leather_strap(
                body_obj=human,
                shoulder_pos=Vector((strap_sh.x * 0.62, spine3_h.y, strap_sh.z + 0.065)),
                hip_pos=Vector((strap_hip.x * 1.45, pelvis_h.y, pelvis_h.z + 0.020)),
                torso_center=Vector((spine3_h.x, spine3_h.y, spine3_h.z)),
                mat_cord=mat_cord,
            )
        )

    if with_spear:
        mat_shaft = make_pbr_wood_material(
            f"{spec.species_key}_spear_shaft_mat",
            bark_hex="#5A3C24",
            core_hex="#8E6743",
            charred_ratio=0.08,
            scale=14.0,
        )
        mat_tip = make_pbr_wood_material(
            f"{spec.species_key}_spear_tip_mat",
            bark_hex="#231914",
            core_hex="#3B2A1E",
            charred_ratio=0.68,
            scale=18.0,
        )
        mat_lash = make_pbr_leather_fabric_material(
            f"{spec.species_key}_spear_lash_mat",
            base_hex="#4A2E1B",
            worn_hex="#734C30",
            crevice_hex="#1D1109",
            scale=28.0,
        )
        # Anchor spear directly in the curled gripping palm, angled cleanly outward clear of face
        palm_pos = hand_s_h.lerp(mid_s_t, 0.55)
        spear_x_tilt = 0.09 if spear_side == "l" else -0.09
        spear_dir = Vector((spear_x_tilt, -0.07, 0.99)).normalized()
        # Plant spear butt firmly below foot level (-0.035m) so it seats solidly into uneven terrain with 0% floating!
        spear_len = body_stature_pre_scale * 1.03
        butt_dist = max(0.60, palm_pos.z + 0.035)
        grip_ratio = min(0.75, max(0.50, butt_dist / spear_len))
        gear_parts.extend(
            sculpt_hunting_spear(
                grip_center=palm_pos,
                spear_dir=spear_dir,
                length=spear_len,
                grip_ratio=grip_ratio,
                mat_shaft=mat_shaft,
                mat_lash=mat_lash,
                mat_tip=mat_tip,
            )
        )

    if spec.custom_gear_builder is not None:
        custom_parts = spec.custom_gear_builder(
            {
                "body_obj": human,
                "landmarks": landmarks,
                "stature": body_stature_pre_scale,
                "spec": spec,
            }
        )
        if custom_parts:
            gear_parts.extend(custom_parts)

    gear_joined: bpy.types.Object | None = None
    if gear_parts:
        gear_joined = join_mesh_objects(gear_parts, name=f"{spec.species_key}_gear", mat=None)

    # 8. Cycles CPU PBR Bake (body 1024px + gear 512px) & clean eye/hair/eyebrow materials
    if bake_pbr:
        bake_and_replace_material(
            stage_id=spec.stage_id,
            obj=human,
            asset_key=f"{spec.species_key}_body",
            resolution=spec.body_bake_res,
            samples=24,
            preserve_existing_uv=True,
            force_rebake=force_rebake,
            normal_strength=0.90 if spec.body_fur_mode != "none" else 0.85,
            cache_salt=(
                f"{spec.skin_keyword}:{spec.skin_grime_amount}:{spec.skin_roughness_range}:"
                f"{spec.body_fur_mode}:{spec.body_fur_hex}:{spec.skin_cold_flush}"
            ),
        )
        if gear_joined is not None:
            bake_and_replace_material(
                stage_id=spec.stage_id,
                obj=gear_joined,
                asset_key=f"{spec.species_key}_gear",
                resolution=spec.gear_bake_res,
                samples=24,
                preserve_existing_uv=False,
                force_rebake=force_rebake,
                normal_strength=0.95,
                cache_salt=spec.gear_cache_salt,
            )
        for kind, acc in posed_accessories:
            if kind == "eyes":
                _clean_eye_material(acc, f"PBR_{spec.species_key}_eyes", asset_tex_dir)
            elif kind == "hair":
                _clean_alpha_card_material(
                    acc,
                    f"PBR_{spec.species_key}_hair",
                    tint_hex=spec.hair_tint_hex,
                    roughness=0.78,
                    save_dir=asset_tex_dir,
                    max_res=512,
                )
            elif kind == "eyebrows":
                _clean_alpha_card_material(
                    acc,
                    f"PBR_{spec.species_key}_eyebrows",
                    tint_hex=spec.eyebrow_tint_hex,
                    roughness=0.80,
                    save_dir=asset_tex_dir,
                    max_res=256,
                )

    # 9. Join all body + accessories + gear into ONE `specimen_main` preserving material slots & UVs
    all_parts: list[bpy.types.Object] = [human]
    all_parts.extend(acc for _k, acc in posed_accessories)
    if gear_joined is not None:
        all_parts.append(gear_joined)

    specimen = join_mesh_objects(all_parts, name="specimen_main", mat=None, recalc_normals=False)

    # Scale cleanly using true anatomical body stature (feet to head crown, unaffected by spear tip)
    mins_all, maxs_all = get_world_bbox([specimen])
    scale_factor = spec.target_height_m / body_stature_pre_scale

    cx = (mins_all.x + maxs_all.x) * 0.5
    cy = (mins_all.y + maxs_all.y) * 0.5
    cz = mins_all.z
    for v in specimen.data.vertices:
        v.co.x = (v.co.x - cx) * scale_factor
        v.co.y = (v.co.y - cy) * scale_factor
        v.co.z = (v.co.z - cz) * scale_factor
    specimen.data.update()

    specimen.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_deg)), "XYZ")
    specimen.location = Vector((position_xy[0], position_xy[1], 0.0))
    apply_all_transforms(specimen)
    return specimen
