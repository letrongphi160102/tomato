"""Cycles CPU PBR baking, NumPy ORM packing, caching, and glTF 2.0 material rebuild library.

Bakes procedural Blender 5.3 shaders into clean 3-map (+ optional emissive) glTF 2.0 PBR textures:
- `albedo.png`   (sRGB): Pure unlit Base Color (supports dielectric, metallic, and SSS shaders cleanly).
- `normal.png`   (Non-Color): Tangent Space OpenGL +Y (`POS_X`, `POS_Y`, `POS_Z`).
- `orm.png`      (Non-Color): Packed via Blender built-in `numpy` (`R=AO`, `G=Roughness`, `B=Metallic`) — 0 `Pillow`.
- `emissive.png` (sRGB, optional): Normalized HDR emissive map paired with `KHR_materials_emissive_strength`.

Caches baked textures per asset under `.museum-assets-raw/pbr-staging/baked/<stageId>/<assetName>/`
with SHA-256 fingerprint validation and `--force-rebake` invalidation.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from dataclasses import dataclass
from typing import Any

import bpy
import numpy as np

from pbr_lib import BAKED_DIR, ensure_uv_map

BAKE_PIPELINE_VERSION = "cycles-numpy-orm-1"


@dataclass(frozen=True)
class BakedPbrMaps:
    albedo_path: str
    normal_path: str
    orm_path: str
    emissive_path: str | None
    emissive_strength: float
    resolution: int
    from_cache: bool
    seconds: float


def configure_cycles_cpu_bake(samples: int = 28, margin: int = 8) -> None:
    """Configure Cycles CPU + OpenImageDenoise cleanly for Intel UHD 620 / Windows CPU."""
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
    scene.cycles.glossy_bounces = 1
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0

    bake = scene.render.bake
    bake.use_selected_to_active = False
    bake.use_clear = True
    bake.margin = margin
    try:
        bake.margin_type = "ADJACENT_FACES"
    except Exception:
        pass
    bake.target = "IMAGE_TEXTURES"


def _compute_asset_bake_hash(
    obj: bpy.types.Object,
    resolution: int,
    samples: int,
    has_emissive: bool,
    emissive_strength: float,
    extra_salt: str = "",
) -> str:
    h = hashlib.sha256()
    h.update(BAKE_PIPELINE_VERSION.encode("utf-8"))
    h.update(f"|{obj.name}|{resolution}|{samples}|{has_emissive}|{emissive_strength:.3f}|{extra_salt}".encode("utf-8"))
    if obj.type == "MESH":
        mesh = obj.data
        h.update(f"|v={len(mesh.vertices)}|p={len(mesh.polygons)}".encode("utf-8"))
        # Sample deterministic vertex coordinates to catch pose/geometry edits
        step = max(1, len(mesh.vertices) // 64)
        for idx in range(0, len(mesh.vertices), step):
            v = mesh.vertices[idx]
            h.update(f"{v.co.x:.4f},{v.co.y:.4f},{v.co.z:.4f};".encode("utf-8"))
        for mat in mesh.materials:
            if not mat:
                continue
            h.update(f"|mat:{mat.name}".encode("utf-8"))
            if mat.node_tree:
                h.update(f"|nodes={len(mat.node_tree.nodes)}|links={len(mat.node_tree.links)}".encode("utf-8"))
                for n in mat.node_tree.nodes:
                    h.update(f"|{n.type}".encode("utf-8"))
                    if n.type == "BSDF_PRINCIPLED":
                        for inp_name in ("Base Color", "Roughness", "Metallic", "Emission Strength"):
                            inp = n.inputs.get(inp_name)
                            if inp is not None and not inp.is_linked:
                                val = inp.default_value
                                if hasattr(val, "__len__"):
                                    h.update(",".join(f"{float(x):.3f}" for x in val).encode("utf-8"))
                                else:
                                    h.update(f"{float(val):.3f}".encode("utf-8"))
    return h.hexdigest()[:20]


def _create_bake_image(name: str, resolution: int, colorspace: str, is_float: bool = False) -> bpy.types.Image:
    img = bpy.data.images.new(name=name, width=resolution, height=resolution, alpha=False, float_buffer=is_float)
    img.colorspace_settings.name = colorspace
    img.alpha_mode = "NONE"
    return img


def _set_active_bake_target_on_all_materials(obj: bpy.types.Object, img: bpy.types.Image) -> list[tuple[bpy.types.NodeTree, bpy.types.Node]]:
    """Create & select an unconnected Image Texture node as active bake target in every slot."""
    created: list[tuple[bpy.types.NodeTree, bpy.types.Node]] = []
    seen_mats: set[bpy.types.Material] = set()
    for slot in obj.material_slots:
        mat = slot.material
        if mat is None or mat in seen_mats:
            continue
        seen_mats.add(mat)
        nt = mat.node_tree
        if nt is None:
            continue
        for node in nt.nodes:
            node.select = False
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.name = "__museum_bake_target__"
        tex_node.image = img
        tex_node.select = True
        nt.nodes.active = tex_node
        created.append((nt, tex_node))
    return created


def _remove_temp_nodes(nodes_list: list[tuple[bpy.types.NodeTree, bpy.types.Node]]) -> None:
    for nt, node in nodes_list:
        try:
            nt.nodes.remove(node)
        except Exception:
            pass


def _find_output_and_bsdf(nt: bpy.types.NodeTree) -> tuple[bpy.types.Node | None, bpy.types.Node | None]:
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output), None)
    if out is None:
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    return out, bsdf


def _rewire_socket_to_emission(
    obj: bpy.types.Object,
    bsdf_input_name: str,
    fallback_scalar: float = 0.0,
    scale_strength: float = 1.0,
) -> tuple[list[tuple[bpy.types.NodeTree, bpy.types.Node]], list[tuple[bpy.types.NodeTree, bpy.types.NodeSocket, bpy.types.NodeSocket | None]]]:
    """Temporarily route a Principled BSDF input directly into an Emission shader for exact linear baking."""
    temp_nodes: list[tuple[bpy.types.NodeTree, bpy.types.Node]] = []
    restore_links: list[tuple[bpy.types.NodeTree, bpy.types.NodeSocket, bpy.types.NodeSocket | None]] = []
    seen_mats: set[bpy.types.Material] = set()

    for slot in obj.material_slots:
        mat = slot.material
        if mat is None or mat in seen_mats or mat.node_tree is None:
            continue
        seen_mats.add(mat)
        nt = mat.node_tree
        out, bsdf = _find_output_and_bsdf(nt)
        if out is None:
            continue

        surf_in = out.inputs["Surface"]
        orig_from = surf_in.links[0].from_socket if surf_in.is_linked else None
        restore_links.append((nt, surf_in, orig_from))

        em = nt.nodes.new("ShaderNodeEmission")
        em.name = "__museum_temp_emit__"
        em.inputs["Strength"].default_value = scale_strength
        temp_nodes.append((nt, em))

        if bsdf is not None and bsdf_input_name in bsdf.inputs:
            src_inp = bsdf.inputs[bsdf_input_name]
            if src_inp.is_linked:
                nt.links.new(src_inp.links[0].from_socket, em.inputs["Color"])
            else:
                val = src_inp.default_value
                if hasattr(val, "__len__") and len(val) >= 3:
                    em.inputs["Color"].default_value = (float(val[0]), float(val[1]), float(val[2]), 1.0)
                else:
                    s = float(val)
                    em.inputs["Color"].default_value = (s, s, s, 1.0)
        else:
            em.inputs["Color"].default_value = (fallback_scalar, fallback_scalar, fallback_scalar, 1.0)

        for link in list(surf_in.links):
            nt.links.remove(link)
        nt.links.new(em.outputs["Emission"], surf_in)

    return temp_nodes, restore_links


def _rewire_emissive_normalized(
    obj: bpy.types.Object,
    max_emission_strength: float,
) -> tuple[list[tuple[bpy.types.NodeTree, bpy.types.Node]], list[tuple[bpy.types.NodeTree, bpy.types.NodeSocket, bpy.types.NodeSocket | None]]]:
    """Bake HDR emissive normalized into [0, 1] (`Emission Color * (mat_strength / max_strength)`)."""
    temp_nodes: list[tuple[bpy.types.NodeTree, bpy.types.Node]] = []
    restore_links: list[tuple[bpy.types.NodeTree, bpy.types.NodeSocket, bpy.types.NodeSocket | None]] = []
    seen_mats: set[bpy.types.Material] = set()
    inv_max = 1.0 / max(1e-4, max_emission_strength)

    for slot in obj.material_slots:
        mat = slot.material
        if mat is None or mat in seen_mats or mat.node_tree is None:
            continue
        seen_mats.add(mat)
        nt = mat.node_tree
        out, bsdf = _find_output_and_bsdf(nt)
        if out is None:
            continue

        surf_in = out.inputs["Surface"]
        orig_from = surf_in.links[0].from_socket if surf_in.is_linked else None
        restore_links.append((nt, surf_in, orig_from))

        em = nt.nodes.new("ShaderNodeEmission")
        em.name = "__museum_temp_emit_hdr__"
        temp_nodes.append((nt, em))

        if bsdf is not None:
            em_col_in = bsdf.inputs.get("Emission Color")
            em_str_in = bsdf.inputs.get("Emission Strength")
            strength_val = float(em_str_in.default_value) if (em_str_in and not em_str_in.is_linked) else 0.0
            if em_str_in and em_str_in.is_linked:
                mul = nt.nodes.new("ShaderNodeMath")
                mul.operation = "MULTIPLY"
                mul.inputs[1].default_value = inv_max
                nt.links.new(em_str_in.links[0].from_socket, mul.inputs[0])
                nt.links.new(mul.outputs["Value"], em.inputs["Strength"])
                temp_nodes.append((nt, mul))
            else:
                em.inputs["Strength"].default_value = max(0.0, strength_val * inv_max)

            if em_col_in and em_col_in.is_linked:
                nt.links.new(em_col_in.links[0].from_socket, em.inputs["Color"])
            elif em_col_in:
                c = em_col_in.default_value
                em.inputs["Color"].default_value = (float(c[0]), float(c[1]), float(c[2]), 1.0)
            else:
                em.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        else:
            em.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
            em.inputs["Strength"].default_value = 0.0

        for link in list(surf_in.links):
            nt.links.remove(link)
        nt.links.new(em.outputs["Emission"], surf_in)

    return temp_nodes, restore_links


def _restore_surface_links(
    temp_nodes: list[tuple[bpy.types.NodeTree, bpy.types.Node]],
    restore_links: list[tuple[bpy.types.NodeTree, bpy.types.NodeSocket, bpy.types.NodeSocket | None]],
) -> None:
    for nt, surf_in, orig_from in restore_links:
        for link in list(surf_in.links):
            nt.links.remove(link)
        if orig_from is not None:
            nt.links.new(orig_from, surf_in)
    _remove_temp_nodes(temp_nodes)


def _save_image_png(img: bpy.types.Image, out_path: str) -> None:
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img.filepath_raw = out_path
    img.file_format = "PNG"
    # Direct `img.save()` writes clean linear/sRGB pixels without AgX view-transform contamination!
    img.save()


def _select_bake_object(obj: bpy.types.Object) -> None:
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass
    bpy.ops.object.select_all(action="DESELECT")
    obj.hide_viewport = False
    obj.hide_render = False
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def _isolate_object_for_bake(obj: bpy.types.Object, include_scene_ao: bool = False) -> dict[str, bool]:
    """Hide unrelated objects during bake so distant props don't cast wrong shadows or slow BVH."""
    prev_hide: dict[str, bool] = {}
    for other in bpy.context.scene.objects:
        if other.type != "MESH":
            continue
        prev_hide[other.name] = other.hide_render
        if other == obj:
            other.hide_render = False
        elif not include_scene_ao:
            other.hide_render = True
    return prev_hide


def _restore_render_visibility(prev_hide: dict[str, bool]) -> None:
    for name, hidden in prev_hide.items():
        o = bpy.data.objects.get(name)
        if o is not None:
            o.hide_render = hidden


def _pack_orm_numpy(
    ao_img: bpy.types.Image,
    rough_img: bpy.types.Image,
    metal_img: bpy.types.Image,
    out_path: str,
) -> None:
    """Pack R=AO, G=Roughness, B=Metallic into a single linear PNG via Blender's built-in NumPy."""
    w, h = ao_img.size
    ao_arr = np.empty(w * h * 4, dtype=np.float32)
    rough_arr = np.empty(w * h * 4, dtype=np.float32)
    metal_arr = np.empty(w * h * 4, dtype=np.float32)

    ao_img.pixels.foreach_get(ao_arr)
    rough_img.pixels.foreach_get(rough_arr)
    metal_img.pixels.foreach_get(metal_arr)

    ao_arr = ao_arr.reshape((h, w, 4))
    rough_arr = rough_arr.reshape((h, w, 4))
    metal_arr = metal_arr.reshape((h, w, 4))

    orm = np.empty((h, w, 4), dtype=np.float32)
    # R = Ambient Occlusion (lifted slightly above pure 0 to avoid dead-black pitch crevices)
    orm[:, :, 0] = np.clip(ao_arr[:, :, 0], 0.08, 1.0)
    # G = Roughness
    orm[:, :, 1] = np.clip(rough_arr[:, :, 0], 0.04, 1.0)
    # B = Metallic
    orm[:, :, 2] = np.clip(metal_arr[:, :, 0], 0.0, 1.0)
    # A = 1.0
    orm[:, :, 3] = 1.0

    orm_img = _create_bake_image("__museum_orm_packed__", w, colorspace="Non-Color", is_float=False)
    orm_img.pixels.foreach_set(orm.ravel())
    _save_image_png(orm_img, out_path)
    bpy.data.images.remove(orm_img)


def get_or_create_gltf_material_output_group() -> bpy.types.NodeTree:
    """Create the official Blender 5.3 `glTF Material Output` node group (all 5 sockets)."""
    group_name = "glTF Material Output"
    existing = bpy.data.node_groups.get(group_name)
    if existing is not None:
        return existing
    ng = bpy.data.node_groups.new(name=group_name, type="ShaderNodeTree")
    for socket_name in (
        "Occlusion",
        "Thickness",
        "Dispersion",
        "Iridescence Factor",
        "Iridescence Thickness Minimum",
    ):
        ng.interface.new_socket(name=socket_name, in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def build_clean_gltf_material(
    name: str,
    albedo_path: str,
    normal_path: str,
    orm_path: str,
    emissive_path: str | None = None,
    emissive_strength: float = 0.0,
    normal_strength: float = 1.0,
) -> bpy.types.Material:
    """Build a pure glTF 2.0 metallic-roughness + ORM + Normal (+ optional HDR Emissive) material.

    Uses zero procedural nodes and zero non-allowlisted glTF extensions (`IOR=1.5`, `Coat=0`,
    `Sheen=0`), emitting only standard PBR + `KHR_materials_emissive_strength` when emissive > 1.0.
    """
    mat = bpy.data.materials.new(name=name)
    if mat.node_tree is None:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (620, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (280, 0)
    # Keep defaults strict to avoid emitting KHR_materials_ior / clearcoat / sheen / specular
    bsdf.inputs["IOR"].default_value = 1.5
    bsdf.inputs["Specular IOR Level"].default_value = 0.5
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.0
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # 1. Albedo (sRGB) -> Base Color
    img_albedo = bpy.data.images.load(albedo_path, check_existing=True)
    img_albedo.colorspace_settings.name = "sRGB"
    tex_albedo = nt.nodes.new("ShaderNodeTexImage")
    tex_albedo.location = (-320, 260)
    tex_albedo.image = img_albedo
    nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

    # 2. ORM (Non-Color) -> Separate Color -> R: Occlusion, G: Roughness, B: Metallic
    img_orm = bpy.data.images.load(orm_path, check_existing=True)
    img_orm.colorspace_settings.name = "Non-Color"
    tex_orm = nt.nodes.new("ShaderNodeTexImage")
    tex_orm.location = (-420, -20)
    tex_orm.image = img_orm

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.mode = "RGB"
    sep.location = (-100, -20)
    nt.links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_out = nt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = get_or_create_gltf_material_output_group()
    gltf_out.location = (280, -320)
    nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    # 3. Normal (Non-Color) -> Normal Map (Tangent) -> Normal
    img_normal = bpy.data.images.load(normal_path, check_existing=True)
    img_normal.colorspace_settings.name = "Non-Color"
    tex_normal = nt.nodes.new("ShaderNodeTexImage")
    tex_normal.location = (-420, -320)
    tex_normal.image = img_normal

    norm_map = nt.nodes.new("ShaderNodeNormalMap")
    norm_map.space = "TANGENT"
    norm_map.uv_map = "UVMap"
    norm_map.inputs["Strength"].default_value = normal_strength
    norm_map.location = (-100, -320)
    nt.links.new(tex_normal.outputs["Color"], norm_map.inputs["Color"])
    nt.links.new(norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # 4. Optional HDR Emissive (sRGB) -> Emission Color + Emission Strength
    if emissive_path and os.path.isfile(emissive_path) and emissive_strength > 0.0:
        img_em = bpy.data.images.load(emissive_path, check_existing=True)
        img_em.colorspace_settings.name = "sRGB"
        tex_em = nt.nodes.new("ShaderNodeTexImage")
        tex_em.location = (-320, -580)
        tex_em.image = img_em
        nt.links.new(tex_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    else:
        bsdf.inputs["Emission Strength"].default_value = 0.0

    return mat


def bake_object_to_pbr_maps(
    stage_id: str,
    obj: bpy.types.Object,
    asset_key: str | None = None,
    resolution: int = 1024,
    samples: int = 28,
    margin: int = 8,
    preserve_existing_uv: bool = True,
    has_emissive: bool = False,
    emissive_strength: float = 2.6,
    include_scene_ao: bool = False,
    force_rebake: bool = False,
    cache_salt: str = "",
) -> BakedPbrMaps:
    """Cycles CPU bake `obj` into cached `albedo.png`, `normal.png`, `orm.png` (+ optional `emissive.png`)."""
    t0 = time.time()
    key = asset_key or obj.name
    out_dir = os.path.join(BAKED_DIR, stage_id, key)
    os.makedirs(out_dir, exist_ok=True)

    albedo_path = os.path.join(out_dir, "albedo.png")
    normal_path = os.path.join(out_dir, "normal.png")
    orm_path = os.path.join(out_dir, "orm.png")
    emissive_path = os.path.join(out_dir, "emissive.png") if has_emissive else None
    meta_path = os.path.join(out_dir, "bake_meta.json")

    ensure_uv_map(obj, island_margin=0.025, preserve_existing=preserve_existing_uv)
    fingerprint = _compute_asset_bake_hash(
        obj,
        resolution=resolution,
        samples=samples,
        has_emissive=has_emissive,
        emissive_strength=emissive_strength,
        extra_salt=cache_salt,
    )

    # Cache hit check
    required_files = [albedo_path, normal_path, orm_path] + ([emissive_path] if emissive_path else [])
    if not force_rebake and os.path.isfile(meta_path) and all(os.path.isfile(p) for p in required_files):
        try:
            with open(meta_path, "r", encoding="utf-8") as fh:
                meta: dict[str, Any] = json.load(fh)
            if meta.get("hash") == fingerprint:
                print(f"[MUSEUM BAKE] CACHE HIT {stage_id}/{key} ({resolution}px)", flush=True)
                return BakedPbrMaps(
                    albedo_path=albedo_path,
                    normal_path=normal_path,
                    orm_path=orm_path,
                    emissive_path=emissive_path,
                    emissive_strength=emissive_strength if has_emissive else 0.0,
                    resolution=resolution,
                    from_cache=True,
                    seconds=round(time.time() - t0, 2),
                )
        except Exception:
            pass

    print(
        f"[MUSEUM BAKE] BAKING {stage_id}/{key} ({resolution}px, samples={samples}, emissive={has_emissive})...",
        flush=True,
    )
    scene = bpy.context.scene
    configure_cycles_cpu_bake(samples=samples, margin=margin)

    # Ensure deterministic white world for AO pass (AO rays sample world background)
    prev_world = scene.world
    bake_world = bpy.data.worlds.new("__museum_bake_world__")
    if bake_world.node_tree is None:
        bake_world.use_nodes = True
    bg = bake_world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 1.0
    scene.world = bake_world

    prev_hide = _isolate_object_for_bake(obj, include_scene_ao=include_scene_ao)
    _select_bake_object(obj)

    img_albedo = _create_bake_image(f"_bake_{key}_albedo", resolution, "sRGB", is_float=False)
    img_normal = _create_bake_image(f"_bake_{key}_normal", resolution, "Non-Color", is_float=False)
    img_ao = _create_bake_image(f"_bake_{key}_ao", resolution, "Non-Color", is_float=True)
    img_rough = _create_bake_image(f"_bake_{key}_rough", resolution, "Non-Color", is_float=True)
    img_metal = _create_bake_image(f"_bake_{key}_metal", resolution, "Non-Color", is_float=True)
    img_emissive = (
        _create_bake_image(f"_bake_{key}_emissive", resolution, "sRGB", is_float=False)
        if has_emissive
        else None
    )

    try:
        # 1. Albedo (Pure unlit Base Color via temporary Emission — works for metals, skin SSS & dielectrics!)
        scene.cycles.samples = max(12, min(24, samples))
        targets = _set_active_bake_target_on_all_materials(obj, img_albedo)
        t_nodes, r_links = _rewire_socket_to_emission(obj, "Base Color", fallback_scalar=0.5, scale_strength=1.0)
        try:
            bpy.ops.object.bake(type="EMIT")
        finally:
            _restore_surface_links(t_nodes, r_links)
            _remove_temp_nodes(targets)
        _save_image_png(img_albedo, albedo_path)

        # 2. Normal (Tangent Space OpenGL +Y: POS_X, POS_Y, POS_Z)
        scene.cycles.samples = max(8, min(16, samples))
        targets = _set_active_bake_target_on_all_materials(obj, img_normal)
        try:
            bpy.ops.object.bake(
                type="NORMAL",
                normal_space="TANGENT",
                normal_r="POS_X",
                normal_g="POS_Y",
                normal_b="POS_Z",
            )
        finally:
            _remove_temp_nodes(targets)
        _save_image_png(img_normal, normal_path)

        # 3. Ambient Occlusion (raytraced + OIDN denoised)
        scene.cycles.samples = samples
        targets = _set_active_bake_target_on_all_materials(obj, img_ao)
        try:
            bpy.ops.object.bake(type="AO")
        finally:
            _remove_temp_nodes(targets)

        # 4. Roughness (noise-free deterministic pass)
        scene.cycles.samples = 4
        targets = _set_active_bake_target_on_all_materials(obj, img_rough)
        t_nodes, r_links = _rewire_socket_to_emission(obj, "Roughness", fallback_scalar=0.72, scale_strength=1.0)
        try:
            bpy.ops.object.bake(type="EMIT")
        finally:
            _restore_surface_links(t_nodes, r_links)
            _remove_temp_nodes(targets)

        # 5. Metallic (noise-free deterministic pass via Emission — Cycles has no native METALLIC bake type)
        scene.cycles.samples = 4
        targets = _set_active_bake_target_on_all_materials(obj, img_metal)
        t_nodes, r_links = _rewire_socket_to_emission(obj, "Metallic", fallback_scalar=0.0, scale_strength=1.0)
        try:
            bpy.ops.object.bake(type="EMIT")
        finally:
            _restore_surface_links(t_nodes, r_links)
            _remove_temp_nodes(targets)

        # Pack R=AO, G=Roughness, B=Metallic via Blender built-in NumPy
        _pack_orm_numpy(img_ao, img_rough, img_metal, orm_path)

        # 6. Optional HDR Emissive map
        if has_emissive and img_emissive is not None and emissive_path is not None:
            scene.cycles.samples = 8
            targets = _set_active_bake_target_on_all_materials(obj, img_emissive)
            t_nodes, r_links = _rewire_emissive_normalized(obj, max_emission_strength=emissive_strength)
            try:
                bpy.ops.object.bake(type="EMIT")
            finally:
                _restore_surface_links(t_nodes, r_links)
                _remove_temp_nodes(targets)
            _save_image_png(img_emissive, emissive_path)

    finally:
        _restore_render_visibility(prev_hide)
        scene.world = prev_world
        try:
            bpy.data.worlds.remove(bake_world)
        except Exception:
            pass
        for tmp_img in (img_albedo, img_normal, img_ao, img_rough, img_metal, img_emissive):
            if tmp_img is not None:
                try:
                    bpy.data.images.remove(tmp_img)
                except Exception:
                    pass

    elapsed = round(time.time() - t0, 2)
    with open(meta_path, "w", encoding="utf-8") as fh:
        json.dump(
            {
                "version": BAKE_PIPELINE_VERSION,
                "stageId": stage_id,
                "asset": key,
                "resolution": resolution,
                "samples": samples,
                "hasEmissive": has_emissive,
                "emissiveStrength": emissive_strength if has_emissive else 0.0,
                "hash": fingerprint,
                "seconds": elapsed,
            },
            fh,
            indent=2,
        )

    print(f"[MUSEUM BAKE] DONE {stage_id}/{key} in {elapsed}s", flush=True)
    return BakedPbrMaps(
        albedo_path=albedo_path,
        normal_path=normal_path,
        orm_path=orm_path,
        emissive_path=emissive_path,
        emissive_strength=emissive_strength if has_emissive else 0.0,
        resolution=resolution,
        from_cache=False,
        seconds=elapsed,
    )


def bake_and_replace_material(
    stage_id: str,
    obj: bpy.types.Object,
    asset_key: str | None = None,
    resolution: int = 1024,
    samples: int = 28,
    preserve_existing_uv: bool = True,
    has_emissive: bool = False,
    emissive_strength: float = 2.6,
    include_scene_ao: bool = False,
    force_rebake: bool = False,
    normal_strength: float = 1.0,
    cache_salt: str = "",
) -> BakedPbrMaps:
    """Bake `obj` and swap all material slots to a single pristine glTF 2.0 baked PBR material."""
    maps = bake_object_to_pbr_maps(
        stage_id=stage_id,
        obj=obj,
        asset_key=asset_key,
        resolution=resolution,
        samples=samples,
        preserve_existing_uv=preserve_existing_uv,
        has_emissive=has_emissive,
        emissive_strength=emissive_strength,
        include_scene_ao=include_scene_ao,
        force_rebake=force_rebake,
        cache_salt=cache_salt,
    )
    clean_mat = build_clean_gltf_material(
        name=f"PBR_{asset_key or obj.name}",
        albedo_path=maps.albedo_path,
        normal_path=maps.normal_path,
        orm_path=maps.orm_path,
        emissive_path=maps.emissive_path,
        emissive_strength=maps.emissive_strength,
        normal_strength=normal_strength,
    )
    obj.data.materials.clear()
    obj.data.materials.append(clean_mat)
    return maps
