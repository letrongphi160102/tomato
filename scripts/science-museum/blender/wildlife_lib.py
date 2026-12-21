"""Chapter II Prehistoric Wildlife Sub-D Builders & Multi-Layer PBR Shader Library (v4.1).

Built for Tomato Science Museum `V4-MS-07C` (`stage-04-lucy`, `stage-05-habilis`, `stage-07-neanderthal`):
- ZERO metaballs (100% manifold anatomical quad lofting + Catmull-Clark Sub-D + sculpted 3D fur tufts).
- ZERO legacy Blender APIs (`ShaderNodeTexMusgrave`, `use_auto_smooth`, Blender 3.x BSDF sockets).
- Covers 3 iconic prehistoric mammals:
  1. *Dinofelis* (Pliocene sabre-toothed stalking feline with sandy rosette-spotted fur & ivory fangs)
  2. *Pachycrocuta* (Oldowan giant bone-crushing hyena with steep sloping back, bull-neck & 3D dorsal mane)
  3. *Mammuthus primigenius* (Living Ice Age Woolly Mammoth at true megafauna scale: domed skull,
     hunched shoulders, sculpted 3D shaggy flank fur mantle, snow-dusted back, lifted muscular trunk
     & sweeping double-curved ivory tusks — permanently retiring the legacy Smithsonian skeleton!)
- Plus Chapter II specialist PBR shaders (Arctic sparkle snow, crystal glacier ice wall, knapped
  flint/quartz, marrow bone, savanna acacia canopy, and wolf pelt).
"""

from __future__ import annotations

import math
from typing import Sequence

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from creature_lib import (
    loft_anatomical_tube,
    make_eyeball,
    make_pbr_fur_material,
    make_pbr_glossy_eye_material,
)
from pbr_lib import (
    _add_ao_and_pointiness_mix,
    _new_material_tree,
    _wire_bump,
    _wire_mapped_roughness,
    hex_to_linear_rgba,
    make_bmesh_obj,
    make_faceted_rock,
)


def sample_bezier(ctrl: Sequence[Sequence[float]], steps: int = 16) -> list[Vector]:
    """Evaluate a smooth De Casteljau Bezier curve for tusks, trunks, tails, limbs, and boughs."""
    pts = [Vector(p) for p in ctrl]
    out: list[Vector] = []
    for k in range(steps):
        t = k / float(max(1, steps - 1))
        work = list(pts)
        while len(work) > 1:
            work = [work[i].lerp(work[i + 1], t) for i in range(len(work) - 1)]
        out.append(work[0])
    return out


# ---------------------------------------------------------------------------
# Chapter II Specialist Multi-Layer PBR Shaders (Blender 5.3.1 Native)
# ---------------------------------------------------------------------------


def make_pbr_spotted_cat_fur_material(
    name: str = "Dinofelis_SpottedFur",
    base_hex: str = "#C79248",
    highlight_hex: str = "#E2B572",
    belly_hex: str = "#EDD8B0",
    spot_hex: str = "#2A1A0E",
    scale: float = 28.0,
) -> bpy.types.Material:
    """Sandy-golden savanna feline fur with dark rosette leopard spots & combed strand bump."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.35

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])

    # Domain-warped Voronoi rosettes so leopard spots look organic and biological
    warp = nt.nodes.new("ShaderNodeTexNoise")
    warp.noise_type = "FBM"
    warp.inputs["Scale"].default_value = 6.5
    warp.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], warp.inputs["Vector"])

    warp_mix = nt.nodes.new("ShaderNodeMix")
    warp_mix.data_type = "VECTOR"
    warp_mix.inputs["Factor"].default_value = 0.18
    nt.links.new(tc.outputs["Object"], warp_mix.inputs["A"])
    nt.links.new(warp.outputs["Color"], warp_mix.inputs["B"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 17.5
    vor.inputs["Randomness"].default_value = 0.88
    nt.links.new(warp_mix.outputs["Result"], vor.inputs["Vector"])

    # Combed fur strands along body length (+Y)
    mp_hair = nt.nodes.new("ShaderNodeMapping")
    mp_hair.inputs["Scale"].default_value = (4.2, 0.75, 4.2)
    nt.links.new(tc.outputs["Object"], mp_hair.inputs["Vector"])

    strands = nt.nodes.new("ShaderNodeTexNoise")
    strands.noise_type = "FBM"
    strands.inputs["Scale"].default_value = scale
    strands.inputs["Detail"].default_value = 10.0
    strands.inputs["Roughness"].default_value = 0.68
    nt.links.new(mp_hair.outputs["Vector"], strands.inputs["Vector"])

    # Golden coat variation
    coat_ramp = nt.nodes.new("ShaderNodeValToRGB")
    coat_ramp.color_ramp.elements[0].position = 0.25
    coat_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#9D6C30")
    e_mid = coat_ramp.color_ramp.elements.new(0.55)
    e_mid.color = hex_to_linear_rgba(base_hex)
    coat_ramp.color_ramp.elements[2].position = 0.86
    coat_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(highlight_hex)
    nt.links.new(strands.outputs["Fac"], coat_ramp.inputs["Fac"])

    # Lighter cream belly underneath
    belly_mask = nt.nodes.new("ShaderNodeMapRange")
    belly_mask.clamp = True
    belly_mask.inputs["From Min"].default_value = 0.18
    belly_mask.inputs["From Max"].default_value = 0.44
    belly_mask.inputs["To Min"].default_value = 0.0
    belly_mask.inputs["To Max"].default_value = 1.0
    nt.links.new(sep.outputs["Z"], belly_mask.inputs["Value"])

    mix_belly = nt.nodes.new("ShaderNodeMix")
    mix_belly.data_type = "RGBA"
    mix_belly.inputs["A"].default_value = hex_to_linear_rgba(belly_hex)
    nt.links.new(coat_ramp.outputs["Color"], mix_belly.inputs["B"])
    nt.links.new(belly_mask.outputs["Result"], mix_belly.inputs["Factor"])

    # Dark rosette spots stronger on flanks/back, softer near belly
    spot_ramp = nt.nodes.new("ShaderNodeValToRGB")
    spot_ramp.color_ramp.elements[0].position = 0.18
    spot_ramp.color_ramp.elements[0].color = (0.88, 0.88, 0.88, 1.0)
    spot_ramp.color_ramp.elements[1].position = 0.34
    spot_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(vor.outputs["Distance"], spot_ramp.inputs["Fac"])

    spot_fac = nt.nodes.new("ShaderNodeMath")
    spot_fac.operation = "MULTIPLY"
    spot_fac.use_clamp = True
    nt.links.new(spot_ramp.outputs["Color"], spot_fac.inputs[0])
    nt.links.new(belly_mask.outputs["Result"], spot_fac.inputs[1])

    mix_spots = nt.nodes.new("ShaderNodeMix")
    mix_spots.data_type = "RGBA"
    mix_spots.inputs["B"].default_value = hex_to_linear_rgba(spot_hex)
    nt.links.new(mix_belly.outputs["Result"], mix_spots.inputs["A"])
    nt.links.new(spot_fac.outputs["Value"], mix_spots.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_spots.outputs["Result"],
        cavity_hex="#301E10",
        edge_hex=highlight_hex,
        ao_distance=0.14,
        ao_strength=0.45,
        edge_strength=0.18,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, strands.outputs["Fac"], 0.60, 0.86)
    _wire_bump(nt, bsdf, strands.outputs["Fac"], strength=0.38, distance=0.006)
    return mat


def make_pbr_hyena_fur_material(
    name: str = "Hyena_CoarseSpottedFur",
    base_hex: str = "#8B7152",
    tip_hex: str = "#B49B78",
    spot_hex: str = "#33251B",
    dark_hex: str = "#221812",
    scale: float = 26.0,
) -> bpy.types.Material:
    """Coarse shaggy spotted brownish-grey fur for prehistoric *Pachycrocuta* giant hyena."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.35

    tc = nt.nodes.new("ShaderNodeTexCoord")

    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.2, 0.85, 3.6)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    strands = nt.nodes.new("ShaderNodeTexNoise")
    strands.noise_type = "FBM"
    strands.inputs["Scale"].default_value = scale
    strands.inputs["Detail"].default_value = 11.0
    strands.inputs["Roughness"].default_value = 0.72
    nt.links.new(mp.outputs["Vector"], strands.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 13.0
    vor.inputs["Randomness"].default_value = 0.92
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    coat_ramp = nt.nodes.new("ShaderNodeValToRGB")
    coat_ramp.color_ramp.elements[0].position = 0.24
    coat_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#594633")
    e_m = coat_ramp.color_ramp.elements.new(0.56)
    e_m.color = hex_to_linear_rgba(base_hex)
    coat_ramp.color_ramp.elements[2].position = 0.86
    coat_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(tip_hex)
    nt.links.new(strands.outputs["Fac"], coat_ramp.inputs["Fac"])

    spot_ramp = nt.nodes.new("ShaderNodeValToRGB")
    spot_ramp.color_ramp.elements[0].position = 0.16
    spot_ramp.color_ramp.elements[0].color = (0.76, 0.76, 0.76, 1.0)
    spot_ramp.color_ramp.elements[1].position = 0.38
    spot_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(vor.outputs["Distance"], spot_ramp.inputs["Fac"])

    mix_spots = nt.nodes.new("ShaderNodeMix")
    mix_spots.data_type = "RGBA"
    mix_spots.inputs["B"].default_value = hex_to_linear_rgba(spot_hex)
    nt.links.new(coat_ramp.outputs["Color"], mix_spots.inputs["A"])
    nt.links.new(spot_ramp.outputs["Color"], mix_spots.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_spots.outputs["Result"],
        cavity_hex=dark_hex,
        edge_hex=tip_hex,
        ao_distance=0.16,
        ao_strength=0.48,
        edge_strength=0.20,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, strands.outputs["Fac"], 0.68, 0.92)
    _wire_bump(nt, bsdf, strands.outputs["Fac"], strength=0.48, distance=0.009)
    return mat


def make_pbr_mammoth_shaggy_fur_material(
    name: str = "Mammoth_ShaggyRedBrownFur",
    base_hex: str = "#5A2C19",
    tip_hex: str = "#8C4A2B",
    dark_hex: str = "#26120A",
    snow_hex: str = "#E2EFF8",
    snow_amount: float = 0.72,
    scale: float = 18.0,
) -> bpy.types.Material:
    """Thick reddish-brown Woolly Mammoth shaggy coat with wind-blown snow patches on dorsal ridges."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Sheen Weight"].default_value = 0.40

    tc = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    # Heavy vertical hanging shaggy fur locks (stretched strongly along Z!)
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (3.4, 3.4, 0.42)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    shag = nt.nodes.new("ShaderNodeTexNoise")
    shag.noise_type = "FBM"
    shag.inputs["Scale"].default_value = scale
    shag.inputs["Detail"].default_value = 12.0
    shag.inputs["Roughness"].default_value = 0.76
    shag.inputs["Distortion"].default_value = 0.62
    nt.links.new(mp.outputs["Vector"], shag.inputs["Vector"])

    n_patch = nt.nodes.new("ShaderNodeTexNoise")
    n_patch.noise_type = "MULTIFRACTAL"
    n_patch.inputs["Scale"].default_value = 4.6
    n_patch.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], n_patch.inputs["Vector"])

    fur_ramp = nt.nodes.new("ShaderNodeValToRGB")
    fur_ramp.color_ramp.elements[0].position = 0.22
    fur_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = fur_ramp.color_ramp.elements.new(0.54)
    e_m.color = hex_to_linear_rgba(base_hex)
    fur_ramp.color_ramp.elements[2].position = 0.85
    fur_ramp.color_ramp.elements[2].color = hex_to_linear_rgba(tip_hex)
    nt.links.new(shag.outputs["Fac"], fur_ramp.inputs["Fac"])

    fur_ao = _add_ao_and_pointiness_mix(
        nt,
        fur_ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=tip_hex,
        ao_distance=0.28,
        ao_strength=0.52,
        edge_strength=0.20,
    )

    # Dorsal snow accumulation where Normal.Z points skyward (> 0.56) modulated by organic wind patches!
    if snow_amount > 0.01:
        sep_g = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Generated"], sep_g.inputs["Vector"])

        up_mask = nt.nodes.new("ShaderNodeMapRange")
        up_mask.clamp = True
        up_mask.inputs["From Min"].default_value = 0.54
        up_mask.inputs["From Max"].default_value = 0.86
        up_mask.inputs["To Min"].default_value = 0.0
        up_mask.inputs["To Max"].default_value = 1.0
        nt.links.new(sep_n.outputs["Z"], up_mask.inputs["Value"])

        # Keep snow strictly on upper back/shoulder/head dome (Generated Z > 0.52), not on feet!
        hi_mask = nt.nodes.new("ShaderNodeMapRange")
        hi_mask.clamp = True
        hi_mask.inputs["From Min"].default_value = 0.52
        hi_mask.inputs["From Max"].default_value = 0.72
        hi_mask.inputs["To Min"].default_value = 0.0
        hi_mask.inputs["To Max"].default_value = 1.0
        nt.links.new(sep_g.outputs["Z"], hi_mask.inputs["Value"])

        snow_noise = nt.nodes.new("ShaderNodeMapRange")
        snow_noise.clamp = True
        snow_noise.inputs["From Min"].default_value = 0.34
        snow_noise.inputs["From Max"].default_value = 0.68
        snow_noise.inputs["To Min"].default_value = 0.0
        snow_noise.inputs["To Max"].default_value = snow_amount
        nt.links.new(n_patch.outputs["Fac"], snow_noise.inputs["Value"])

        m1 = nt.nodes.new("ShaderNodeMath")
        m1.operation = "MULTIPLY"
        m1.use_clamp = True
        nt.links.new(up_mask.outputs["Result"], m1.inputs[0])
        nt.links.new(hi_mask.outputs["Result"], m1.inputs[1])

        snow_fac = nt.nodes.new("ShaderNodeMath")
        snow_fac.operation = "MULTIPLY"
        snow_fac.use_clamp = True
        nt.links.new(m1.outputs["Value"], snow_fac.inputs[0])
        nt.links.new(snow_noise.outputs["Result"], snow_fac.inputs[1])

        mix_snow = nt.nodes.new("ShaderNodeMix")
        mix_snow.data_type = "RGBA"
        mix_snow.inputs["B"].default_value = hex_to_linear_rgba(snow_hex)
        nt.links.new(fur_ao, mix_snow.inputs["A"])
        nt.links.new(snow_fac.outputs["Value"], mix_snow.inputs["Factor"])
        nt.links.new(mix_snow.outputs["Result"], bsdf.inputs["Base Color"])

        # Roughness: snow slightly crisper/sparklier than coarse wool
        fur_r = nt.nodes.new("ShaderNodeMapRange")
        fur_r.clamp = True
        fur_r.inputs["To Min"].default_value = 0.70
        fur_r.inputs["To Max"].default_value = 0.94
        nt.links.new(shag.outputs["Fac"], fur_r.inputs["Value"])

        mix_r = nt.nodes.new("ShaderNodeMix")
        mix_r.data_type = "FLOAT"
        mix_r.inputs["B"].default_value = 0.42
        nt.links.new(fur_r.outputs["Result"], mix_r.inputs["A"])
        nt.links.new(snow_fac.outputs["Value"], mix_r.inputs["Factor"])
        nt.links.new(mix_r.outputs["Result"], bsdf.inputs["Roughness"])
    else:
        nt.links.new(fur_ao, bsdf.inputs["Base Color"])
        _wire_mapped_roughness(nt, bsdf, shag.outputs["Fac"], 0.70, 0.94)

    _wire_bump(nt, bsdf, shag.outputs["Fac"], strength=0.58, distance=0.014)
    return mat


def make_pbr_ivory_material(
    name: str = "Mammoth_IvoryTusks",
    tip_hex: str = "#EAE0C9",
    mid_hex: str = "#CBB891",
    root_hex: str = "#7A6242",
) -> bpy.types.Material:
    """Weathered prehistoric ivory shader for Woolly Mammoth tusks & Dinofelis sabre canines."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = 0.35
    bsdf.inputs["Coat Roughness"].default_value = 0.22

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.5, 6.0, 1.5)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.noise_type = "FBM"
    grain.inputs["Scale"].default_value = 18.0
    grain.inputs["Detail"].default_value = 8.0
    nt.links.new(mp.outputs["Vector"], grain.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(root_hex)
    e_m = ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(mid_hex)
    ramp.color_ramp.elements[2].position = 0.85
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(tip_hex)
    nt.links.new(grain.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex="#5A462C",
        edge_hex="#F4EDE0",
        ao_distance=0.14,
        ao_strength=0.34,
        edge_strength=0.22,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, grain.outputs["Fac"], 0.24, 0.46)
    _wire_bump(nt, bsdf, grain.outputs["Fac"], strength=0.18, distance=0.005)
    return mat


def make_pbr_snow_sparkle_material(
    name: str = "Tundra_SparkleSnow",
    snow_hex: str = "#E6F1FA",
    shadow_hex: str = "#93B7D4",
    slate_hex: str = "#2F3944",
    ice_edge_hex: str = "#63B0D4",
    radius_ice_start: float = 1.24,
) -> bpy.types.Material:
    """Glacial tundra ground: shimmering sparkle snowdrifts, cold blue ice rim & exposed dark slate."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.04
    bsdf.inputs["Coat Weight"].default_value = 0.72
    bsdf.inputs["Coat Roughness"].default_value = 0.14

    tc = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    n_drift = nt.nodes.new("ShaderNodeTexNoise")
    n_drift.noise_type = "FBM"
    n_drift.inputs["Scale"].default_value = 4.2
    n_drift.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], n_drift.inputs["Vector"])

    # High-frequency ice-crystal sparkle Voronoi for snow micro-glint in roughness!
    vor_sparkle = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_sparkle.feature = "F1"
    vor_sparkle.inputs["Scale"].default_value = 82.0
    nt.links.new(tc.outputs["Object"], vor_sparkle.inputs["Vector"])

    # Snow drift tonal blend (bright crisp white -> cool glacial blue hollows)
    snow_ramp = nt.nodes.new("ShaderNodeValToRGB")
    snow_ramp.color_ramp.elements[0].position = 0.24
    snow_ramp.color_ramp.elements[0].color = hex_to_linear_rgba(shadow_hex)
    snow_ramp.color_ramp.elements[1].position = 0.72
    snow_ramp.color_ramp.elements[1].color = hex_to_linear_rgba(snow_hex)
    nt.links.new(n_drift.outputs["Fac"], snow_ramp.inputs["Fac"])

    # Radial rim ice transition (glacial blue ice edge along outer skirt)
    sep_o = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep_o.inputs["Vector"])
    x2 = nt.nodes.new("ShaderNodeMath")
    x2.operation = "MULTIPLY"
    nt.links.new(sep_o.outputs["X"], x2.inputs[0])
    nt.links.new(sep_o.outputs["X"], x2.inputs[1])
    y2 = nt.nodes.new("ShaderNodeMath")
    y2.operation = "MULTIPLY"
    nt.links.new(sep_o.outputs["Y"], y2.inputs[0])
    nt.links.new(sep_o.outputs["Y"], y2.inputs[1])
    r2 = nt.nodes.new("ShaderNodeMath")
    r2.operation = "ADD"
    nt.links.new(x2.outputs["Value"], r2.inputs[0])
    nt.links.new(y2.outputs["Value"], r2.inputs[1])
    rad = nt.nodes.new("ShaderNodeMath")
    rad.operation = "SQRT"
    nt.links.new(r2.outputs["Value"], rad.inputs[0])

    rim_ice = nt.nodes.new("ShaderNodeMapRange")
    rim_ice.clamp = True
    rim_ice.inputs["From Min"].default_value = radius_ice_start
    rim_ice.inputs["From Max"].default_value = radius_ice_start + 0.24
    rim_ice.inputs["To Min"].default_value = 0.0
    rim_ice.inputs["To Max"].default_value = 0.85
    nt.links.new(rad.outputs["Value"], rim_ice.inputs["Value"])

    mix_ice = nt.nodes.new("ShaderNodeMix")
    mix_ice.data_type = "RGBA"
    mix_ice.inputs["B"].default_value = hex_to_linear_rgba(ice_edge_hex)
    nt.links.new(snow_ramp.outputs["Color"], mix_ice.inputs["A"])
    nt.links.new(rim_ice.outputs["Result"], mix_ice.inputs["Factor"])

    # Steep cliff sides expose dark Arctic slate rock underneath snow cap!
    steep = nt.nodes.new("ShaderNodeMapRange")
    steep.clamp = True
    steep.inputs["From Min"].default_value = 0.42
    steep.inputs["From Max"].default_value = 0.72
    steep.inputs["To Min"].default_value = 0.0
    steep.inputs["To Max"].default_value = 1.0
    nt.links.new(sep_n.outputs["Z"], steep.inputs["Value"])

    mix_slate = nt.nodes.new("ShaderNodeMix")
    mix_slate.data_type = "RGBA"
    mix_slate.inputs["A"].default_value = hex_to_linear_rgba(slate_hex)
    nt.links.new(mix_ice.outputs["Result"], mix_slate.inputs["B"])
    nt.links.new(steep.outputs["Result"], mix_slate.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_slate.outputs["Result"],
        cavity_hex="#476A87",
        edge_hex="#F4FAFF",
        ao_distance=0.26,
        ao_strength=0.38,
        edge_strength=0.20,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    # Sparkle roughness: crisp icy glints (0.16) scattered inside velvety snow (0.64)
    sparkle_r = nt.nodes.new("ShaderNodeMapRange")
    sparkle_r.clamp = True
    sparkle_r.inputs["From Min"].default_value = 0.05
    sparkle_r.inputs["From Max"].default_value = 0.32
    sparkle_r.inputs["To Min"].default_value = 0.15
    sparkle_r.inputs["To Max"].default_value = 0.62
    nt.links.new(vor_sparkle.outputs["Distance"], sparkle_r.inputs["Value"])
    nt.links.new(sparkle_r.outputs["Result"], bsdf.inputs["Roughness"])

    _wire_bump(nt, bsdf, n_drift.outputs["Fac"], strength=0.34, distance=0.012)
    return mat


def make_pbr_glacial_ice_wall_material(
    name: str = "Glacier_CrystalIceWall",
    deep_ice_hex: str = "#1C6A8F",
    mid_ice_hex: str = "#5AC2E4",
    crest_snow_hex: str = "#ECF8FF",
) -> bpy.types.Material:
    """Faceted crystalline glacier wall: turquoise compressed base -> crystal cyan -> snow-capped crest."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.06
    bsdf.inputs["Coat Weight"].default_value = 0.92
    bsdf.inputs["Coat Roughness"].default_value = 0.06

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep_g = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep_g.inputs["Vector"])

    # Organic domain-warped glacier internal crystal fractures (natural ice depth, zero tile-grid!)
    mp_crk = nt.nodes.new("ShaderNodeMapping")
    mp_crk.inputs["Scale"].default_value = (1.3, 1.3, 0.45)
    nt.links.new(tc.outputs["Object"], mp_crk.inputs["Vector"])

    warp_ice = nt.nodes.new("ShaderNodeTexNoise")
    warp_ice.noise_type = "FBM"
    warp_ice.inputs["Scale"].default_value = 3.8
    warp_ice.inputs["Detail"].default_value = 5.0
    nt.links.new(mp_crk.outputs["Vector"], warp_ice.inputs["Vector"])

    warp_v = nt.nodes.new("ShaderNodeMix")
    warp_v.data_type = "VECTOR"
    warp_v.inputs["Factor"].default_value = 0.34
    nt.links.new(mp_crk.outputs["Vector"], warp_v.inputs["A"])
    nt.links.new(warp_ice.outputs["Color"], warp_v.inputs["B"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 5.2
    nt.links.new(warp_v.outputs["Result"], vor.inputs["Vector"])

    n_ice = nt.nodes.new("ShaderNodeTexNoise")
    n_ice.noise_type = "MULTIFRACTAL"
    n_ice.inputs["Scale"].default_value = 8.0
    n_ice.inputs["Detail"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], n_ice.inputs["Vector"])

    # Height gradient (base turquoise ice -> crystal mid -> snow-white peak) modulated by noise
    h_jitter = nt.nodes.new("ShaderNodeMath")
    h_jitter.operation = "MULTIPLY"
    h_jitter.inputs[1].default_value = 0.24
    nt.links.new(n_ice.outputs["Fac"], h_jitter.inputs[0])

    h_val = nt.nodes.new("ShaderNodeMath")
    h_val.operation = "ADD"
    h_val.use_clamp = True
    nt.links.new(sep_g.outputs["Z"], h_val.inputs[0])
    nt.links.new(h_jitter.outputs["Value"], h_val.inputs[1])

    grad = nt.nodes.new("ShaderNodeValToRGB")
    grad.color_ramp.elements[0].position = 0.12
    grad.color_ramp.elements[0].color = hex_to_linear_rgba(deep_ice_hex)
    e_m = grad.color_ramp.elements.new(0.54)
    e_m.color = hex_to_linear_rgba(mid_ice_hex)
    grad.color_ramp.elements[2].position = 0.88
    grad.color_ramp.elements[2].color = hex_to_linear_rgba(crest_snow_hex)
    nt.links.new(h_val.outputs["Value"], grad.inputs["Fac"])

    # Subtle translucent glacial crevasse veins (0.68..1.0 instead of harsh dark lines!)
    crev = nt.nodes.new("ShaderNodeValToRGB")
    crev.color_ramp.elements[0].position = 0.0
    crev.color_ramp.elements[0].color = (0.66, 0.66, 0.66, 1.0)
    crev.color_ramp.elements[1].position = 0.08
    crev.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor.outputs["Distance"], crev.inputs["Fac"])

    mix_cr = nt.nodes.new("ShaderNodeMix")
    mix_cr.data_type = "RGBA"
    mix_cr.inputs["A"].default_value = hex_to_linear_rgba("#1C698F")
    nt.links.new(grad.outputs["Color"], mix_cr.inputs["B"])
    nt.links.new(crev.outputs["Color"], mix_cr.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_cr.outputs["Result"],
        cavity_hex="#185C80",
        edge_hex="#F6FDFF",
        ao_distance=0.28,
        ao_strength=0.40,
        edge_strength=0.44,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, vor.outputs["Distance"], 0.07, 0.24)
    _wire_bump(nt, bsdf, n_ice.outputs["Fac"], strength=0.34, distance=0.012)
    return mat


def make_pbr_knapped_flint_material(
    name: str = "Knapped_FlintStone",
    base_hex: str = "#525B63",
    dark_hex: str = "#21262B",
    edge_hex: str = "#9BA5AD",
    roughness_range: tuple[float, float] = (0.24, 0.56),
) -> bpy.types.Material:
    """Conchoidal knapped flint / basalt / quartz blade shader with glossy fracture ripples."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.04
    bsdf.inputs["Coat Weight"].default_value = 0.32
    bsdf.inputs["Coat Roughness"].default_value = 0.18

    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 18.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = 26.0
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.24
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_to_linear_rgba(base_hex)
    ramp.color_ramp.elements[2].position = 0.85
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(edge_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex=dark_hex,
        edge_hex=edge_hex,
        ao_distance=0.10,
        ao_strength=0.45,
        edge_strength=0.38,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, vor.outputs["Distance"], roughness_range[0], roughness_range[1])

    b_mix = nt.nodes.new("ShaderNodeMix")
    b_mix.data_type = "FLOAT"
    b_mix.inputs["Factor"].default_value = 0.45
    nt.links.new(vor.outputs["Distance"], b_mix.inputs["A"])
    nt.links.new(noise.outputs["Fac"], b_mix.inputs["B"])
    _wire_bump(nt, bsdf, b_mix.outputs["Result"], strength=0.42, distance=0.008)
    return mat


def make_pbr_acacia_foliage_material(
    name: str = "Savanna_AcaciaCanopy",
    dark_hex: str = "#2A3B1C",
    olive_hex: str = "#5A6D30",
    sun_hex: str = "#9CA44D",
) -> bpy.types.Material:
    """East African *Acacia tortilis* olive-green foliage clusters with golden sunlit upper twigs."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    n_leaf = nt.nodes.new("ShaderNodeTexNoise")
    n_leaf.noise_type = "FBM"
    n_leaf.inputs["Scale"].default_value = 28.0
    n_leaf.inputs["Detail"].default_value = 10.0
    n_leaf.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], n_leaf.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "F1"
    vor.inputs["Scale"].default_value = 44.0
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])

    blend = nt.nodes.new("ShaderNodeMix")
    blend.data_type = "FLOAT"
    blend.inputs["Factor"].default_value = 0.40
    nt.links.new(n_leaf.outputs["Fac"], blend.inputs["A"])
    nt.links.new(sep_n.outputs["Z"], blend.inputs["B"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(dark_hex)
    e_m = ramp.color_ramp.elements.new(0.56)
    e_m.color = hex_to_linear_rgba(olive_hex)
    ramp.color_ramp.elements[2].position = 0.86
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(sun_hex)
    nt.links.new(blend.outputs["Result"], ramp.inputs["Fac"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        ramp.outputs["Color"],
        cavity_hex="#18230F",
        edge_hex=sun_hex,
        ao_distance=0.22,
        ao_strength=0.52,
        edge_strength=0.24,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_leaf.outputs["Fac"], 0.62, 0.88)
    _wire_bump(nt, bsdf, vor.outputs["Distance"], strength=0.46, distance=0.010)
    return mat


def make_pbr_bone_marrow_material(
    name: str = "Oldowan_MarrowCore",
    deep_hex: str = "#4D1712",
    rich_hex: str = "#8C2C1E",
    fat_hex: str = "#C97E4A",
) -> bpy.types.Material:
    """Rich fatty crimson-umber bone marrow interior exposed inside fractured antelope femur."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = 0.45
    bsdf.inputs["Coat Roughness"].default_value = 0.22

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_type = "FBM"
    noise.inputs["Scale"].default_value = 34.0
    noise.inputs["Detail"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = hex_to_linear_rgba(deep_hex)
    e_m = ramp.color_ramp.elements.new(0.60)
    e_m.color = hex_to_linear_rgba(rich_hex)
    ramp.color_ramp.elements[2].position = 0.86
    ramp.color_ramp.elements[2].color = hex_to_linear_rgba(fat_hex)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])

    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, noise.outputs["Fac"], 0.28, 0.54)
    _wire_bump(nt, bsdf, noise.outputs["Fac"], strength=0.32, distance=0.006)
    return mat


def make_pbr_wolf_pelt_material(
    name: str = "IceAge_WolfPeltFur",
    base_hex: str = "#6B6762",
    tip_hex: str = "#A8A298",
    dark_hex: str = "#2A2826",
    belly_hex: str = "#C9C2B6",
    scale: float = 30.0,
) -> bpy.types.Material:
    """Soft combed grey-brown Ice Age wolf/reindeer fur pelt for Neanderthal clothing & display hide."""
    return make_pbr_fur_material(
        name=name,
        base_hex=base_hex,
        tip_hex=tip_hex,
        dark_hex=dark_hex,
        belly_hex=belly_hex,
        scale=scale,
        roughness_range=(0.66, 0.90),
        bump_strength=0.48,
    )


# ---------------------------------------------------------------------------
# Tier 3 Anatomical Sub-D Wildlife Builders (0 Metaballs!)
# ---------------------------------------------------------------------------


def build_dinofelis_parts(
    mat_fur: bpy.types.Material,
    mat_ivory: bpy.types.Material,
    mat_eye: bpy.types.Material,
    mat_dark: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build crouching stalking *Dinofelis* sabre-toothed cat (facing -Y, paws seated near z=0.0)."""
    parts: list[bpy.types.Object] = []

    # 1. Lithe muscular stalking feline torso + thick shoulders + cranium + muzzle (facing -Y)
    spine_pts = [
        (0.0, 0.42, 0.24),   # rump
        (0.0, 0.26, 0.275),  # muscular haunches
        (0.0, 0.08, 0.265),  # tucked athletic waist
        (0.0, -0.10, 0.295), # deep chest
        (0.0, -0.24, 0.335), # crouched heavy shoulder blades (withers peak!)
        (0.0, -0.36, 0.340), # thick muscular predator neck
        (0.0, -0.46, 0.345), # broad feline cranium
        (0.0, -0.55, 0.320), # bridge of snout
        (0.0, -0.61, 0.305), # nose pad
    ]
    rx_l = [0.072, 0.098, 0.084, 0.104, 0.116, 0.084, 0.092, 0.058, 0.032]
    rzt_l = [0.068, 0.092, 0.078, 0.092, 0.106, 0.080, 0.082, 0.048, 0.024]
    rzb_l = [0.062, 0.080, 0.066, 0.098, 0.092, 0.074, 0.056, 0.036, 0.018]

    def feline_profile(t: float, theta: float) -> tuple[float, float]:
        st = math.sin(theta)
        ct = math.cos(theta)
        mx, mz = 1.0, 1.0
        # Prominent shoulder blade ridges around t ~ 0.45..0.56
        if 0.42 <= t <= 0.58 and st > 0.35 and 0.25 < abs(ct) < 0.85:
            mz += 0.14 * math.sin(((t - 0.42) / 0.16) * math.pi)
        # Cheekbone flare & feline brow ridge around cranium t ~ 0.72..0.82
        if 0.70 <= t <= 0.84 and abs(ct) > 0.65:
            mx += 0.10 * math.sin(((t - 0.70) / 0.14) * math.pi)
        return (mx, mz)

    parts.append(
        loft_anatomical_tube(
            "dinofelis_body",
            points=spine_pts,
            radii_x=rx_l,
            radii_z_top=rzt_l,
            radii_z_bot=rzb_l,
            segs=24,
            profile_fn=feline_profile,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # Lower jaw parted slightly in stalking snarl so the twin sabre fangs read unmistakably!
    parts.append(
        loft_anatomical_tube(
            "dinofelis_lower_jaw",
            points=[
                (0.0, -0.45, 0.278),
                (0.0, -0.53, 0.256),
                (0.0, -0.59, 0.246),
            ],
            radii_x=[0.052, 0.042, 0.028],
            radii_z_top=[0.024, 0.020, 0.014],
            segs=14,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # Dark feline nose leather
    parts.append(
        make_eyeball(
            "dinofelis_nose",
            center=(0.0, -0.625, 0.308),
            radius=0.020,
            scale_xyz=(1.2, 0.75, 0.85),
            mat=mat_dark,
        )
    )

    # Twin flattened ivory sabre canines curving down past the parted jaw!
    for side in (-1.0, 1.0):
        fang_pts = sample_bezier(
            [
                (side * 0.030, -0.565, 0.298),
                (side * 0.032, -0.578, 0.256),
                (side * 0.030, -0.568, 0.206),
            ],
            steps=8,
        )
        parts.append(
            loft_anatomical_tube(
                f"dinofelis_sabre_{'r' if side > 0 else 'l'}",
                points=fang_pts,
                radii_x=[0.0085, 0.0075, 0.0068, 0.0060, 0.0050, 0.0038, 0.0024, 0.0012],
                radii_z_top=[0.0155, 0.0140, 0.0125, 0.0110, 0.0090, 0.0068, 0.0040, 0.0015],
                segs=10,
                mat=mat_ivory,
            )
        )
        # Alert amber predator eyes
        parts.append(
            make_eyeball(
                f"dinofelis_eye_{'r' if side > 0 else 'l'}",
                center=(side * 0.048, -0.515, 0.354),
                radius=0.017,
                mat=mat_eye,
            )
        )
        # Rounded alert feline ears laid slightly back in stalk posture
        ear_pts = [
            (side * 0.062, -0.440, 0.398),
            (side * 0.082, -0.422, 0.436),
            (side * 0.090, -0.408, 0.456),
        ]
        parts.append(
            loft_anatomical_tube(
                f"dinofelis_ear_{'r' if side > 0 else 'l'}",
                points=ear_pts,
                radii_x=[0.026, 0.022, 0.010],
                radii_z_top=[0.012, 0.009, 0.004],
                segs=10,
                subsurf_levels=1,
                mat=mat_fur,
            )
        )

    # 2. Four muscular crouched stalking limbs (front left advancing slightly, front right planted)
    leg_specs = [
        # Front-left (advancing step)
        (
            "fl",
            [(-0.085, -0.22, 0.285), (-0.098, -0.17, 0.165), (-0.094, -0.26, 0.062), (-0.092, -0.34, 0.024)],
            [0.056, 0.042, 0.032, 0.038],
        ),
        # Front-right (planted crouch)
        (
            "fr",
            [(0.085, -0.22, 0.285), (0.098, -0.14, 0.160), (0.095, -0.20, 0.060), (0.094, -0.27, 0.024)],
            [0.056, 0.042, 0.032, 0.038],
        ),
        # Hind-left (coiled to spring)
        (
            "hl",
            [(-0.080, 0.27, 0.255), (-0.096, 0.19, 0.155), (-0.096, 0.31, 0.078), (-0.094, 0.23, 0.024)],
            [0.062, 0.045, 0.032, 0.036],
        ),
        # Hind-right (braced rear)
        (
            "hr",
            [(0.080, 0.29, 0.255), (0.096, 0.22, 0.155), (0.098, 0.35, 0.078), (0.095, 0.28, 0.024)],
            [0.062, 0.045, 0.032, 0.036],
        ),
    ]
    for tag, pts, rads in leg_specs:
        parts.append(
            loft_anatomical_tube(
                f"dinofelis_leg_{tag}",
                points=pts,
                radii_x=rads,
                radii_z_top=[r * 1.12 for r in rads],
                segs=14,
                subsurf_levels=1,
                mat=mat_fur,
            )
        )
        # Sculpted broad feline paw cushion
        paw_c = Vector(pts[-1]) + Vector((0.0, -0.022, -0.004))
        parts.append(
            make_eyeball(
                f"dinofelis_paw_{tag}",
                center=paw_c,
                radius=0.038,
                scale_xyz=(1.0, 1.32, 0.56),
                mat=mat_fur,
            )
        )

    # 3. Long sinuous stalking feline tail sweeping back and curling up at tip
    tail_pts = sample_bezier(
        [
            (0.0, 0.42, 0.245),
            (0.04, 0.58, 0.175),
            (0.14, 0.72, 0.145),
            (0.20, 0.80, 0.225),
        ],
        steps=14,
    )
    parts.append(
        loft_anatomical_tube(
            "dinofelis_tail",
            points=tail_pts,
            radii_x=[0.032 * (1.0 - 0.48 * (k / 13.0)) for k in range(14)],
            radii_z_top=[0.032 * (1.0 - 0.48 * (k / 13.0)) for k in range(14)],
            segs=12,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )
    return parts


def build_giant_hyena_parts(
    mat_fur: bpy.types.Material,
    mat_mane: bpy.types.Material,
    mat_eye: bpy.types.Material,
    mat_dark: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build alert prehistoric *Pachycrocuta* giant hyena (dramatic sloping back, bull-neck, 3D mane)."""
    parts: list[bpy.types.Object] = []

    # 1. Iconic sloping hyena spine: low rump -> massive high shoulders -> heavy blunt bone-crushing skull!
    spine_pts = [
        (0.0, 0.40, 0.320),   # compact low rump
        (0.0, 0.24, 0.365),   # sloping lower back
        (0.0, 0.06, 0.418),   # deep mid-ribcage
        (0.0, -0.14, 0.482),  # massive high shoulder hump (withers!)
        (0.0, -0.28, 0.525),  # ultra-thick bull neck
        (0.0, -0.40, 0.548),  # heavy broad cranium
        (0.0, -0.49, 0.524),  # blunt bone-crushing broad bridge of muzzle
        (0.0, -0.55, 0.506),  # wide square hyena snout tip
    ]
    rx_l = [0.088, 0.106, 0.118, 0.132, 0.112, 0.108, 0.084, 0.060]
    rzt_l = [0.082, 0.098, 0.112, 0.128, 0.110, 0.102, 0.074, 0.050]
    rzb_l = [0.072, 0.088, 0.110, 0.118, 0.098, 0.078, 0.060, 0.040]

    parts.append(
        loft_anatomical_tube(
            "hyena_body",
            points=spine_pts,
            radii_x=rx_l,
            radii_z_top=rzt_l,
            radii_z_bot=rzb_l,
            segs=24,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # Heavy blunt bone-crushing mandible (dark mask)
    parts.append(
        loft_anatomical_tube(
            "hyena_mandible",
            points=[(0.0, -0.40, 0.466), (0.0, -0.48, 0.456), (0.0, -0.54, 0.462)],
            radii_x=[0.068, 0.058, 0.044],
            radii_z_top=[0.036, 0.032, 0.024],
            segs=14,
            subsurf_levels=1,
            mat=mat_dark,
        )
    )

    # Broad dark hyena nose pad
    parts.append(
        make_eyeball(
            "hyena_nose",
            center=(0.0, -0.578, 0.508),
            radius=0.030,
            scale_xyz=(1.25, 0.72, 0.88),
            mat=mat_dark,
        )
    )

    # Alert dark-amber eyes & prominent rounded upright hyena ears
    for side in (-1.0, 1.0):
        parts.append(
            make_eyeball(
                f"hyena_eye_{'r' if side > 0 else 'l'}",
                center=(side * 0.056, -0.470, 0.556),
                radius=0.017,
                mat=mat_eye,
            )
        )
        ear_pts = [
            (side * 0.064, -0.375, 0.606),
            (side * 0.078, -0.370, 0.668),
            (side * 0.074, -0.365, 0.706),
        ]
        parts.append(
            loft_anatomical_tube(
                f"hyena_ear_{'r' if side > 0 else 'l'}",
                points=ear_pts,
                radii_x=[0.030, 0.036, 0.022],
                radii_z_top=[0.014, 0.012, 0.006],
                segs=12,
                subsurf_levels=1,
                mat=mat_dark,
            )
        )

    # 2. Continuous sculpted 3D shaggy dorsal mane crest flowing organically from crown to withers!
    mane_pts = sample_bezier(
        [
            (0.0, -0.37, 0.608),
            (0.0, -0.26, 0.652),
            (0.0, -0.14, 0.625),
            (0.0, -0.02, 0.570),
            (0.0, 0.10, 0.505),
            (0.0, 0.22, 0.440),
        ],
        steps=14,
    )
    mane_rx = [0.026 + 0.020 * math.sin((k / 13.0) * math.pi) for k in range(14)]
    mane_rz = [0.036 + 0.034 * math.sin((k / 13.0) * math.pi) for k in range(14)]
    parts.append(
        loft_anatomical_tube(
            "hyena_shaggy_mane",
            points=mane_pts,
            radii_x=mane_rx,
            radii_z_top=mane_rz,
            radii_z_bot=[r * 0.45 for r in mane_rz],
            segs=12,
            profile_fn=lambda t, th: (
                1.0 + 0.14 * math.sin(th * 5.0 + t * 18.0),
                1.0 + (0.28 * abs(math.sin(t * 22.0)) if math.sin(th) > 0.35 else 0.0),
            ),
            subsurf_levels=1,
            mat=mat_mane,
        )
    )

    # 3. Four powerful articulated legs (thick muscular shoulders/thighs tapering cleanly to ankles!)
    legs = [
        ("fl", [(-0.088, -0.15, 0.465), (-0.102, -0.13, 0.285), (-0.098, -0.17, 0.120), (-0.098, -0.20, 0.024)], [0.078, 0.052, 0.034, 0.036]),
        ("fr", [(0.088, -0.17, 0.465), (0.102, -0.16, 0.285), (0.098, -0.21, 0.120), (0.098, -0.24, 0.024)], [0.078, 0.052, 0.034, 0.036]),
        ("hl", [(-0.082, 0.28, 0.335), (-0.096, 0.22, 0.195), (-0.098, 0.34, 0.095), (-0.096, 0.29, 0.024)], [0.074, 0.048, 0.032, 0.034]),
        ("hr", [(0.082, 0.30, 0.335), (0.096, 0.25, 0.195), (0.098, 0.37, 0.095), (0.096, 0.32, 0.024)], [0.074, 0.048, 0.032, 0.034]),
    ]
    for tag, pts, rads in legs:
        parts.append(
            loft_anatomical_tube(
                f"hyena_leg_{tag}",
                points=pts,
                radii_x=rads,
                radii_z_top=[r * 1.12 for r in rads],
                segs=14,
                subsurf_levels=1,
                mat=mat_fur if tag.startswith("h") else mat_fur,
            )
        )
        parts.append(
            make_eyeball(
                f"hyena_paw_{tag}",
                center=Vector(pts[-1]) + Vector((0.0, -0.02, -0.004)),
                radius=0.036,
                scale_xyz=(0.95, 1.25, 0.60),
                mat=mat_dark,
            )
        )

    # 4. Short shaggy bushy hyena tail
    tail_pts = sample_bezier([(0.0, 0.41, 0.318), (0.02, 0.50, 0.265), (0.04, 0.55, 0.185)], steps=8)
    parts.append(
        loft_anatomical_tube(
            "hyena_tail",
            points=tail_pts,
            radii_x=[0.034, 0.040, 0.044, 0.046, 0.044, 0.038, 0.026, 0.014],
            radii_z_top=[0.034, 0.040, 0.044, 0.046, 0.044, 0.038, 0.026, 0.014],
            segs=10,
            subsurf_levels=1,
            mat=mat_mane,
        )
    )
    return parts


def build_woolly_mammoth_parts(
    mat_fur: bpy.types.Material,
    mat_fur_dark: bpy.types.Material,
    mat_ivory: bpy.types.Material,
    mat_eye: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build towering living shaggy Woolly Mammoth (*Mammuthus primigenius*, facing -Y, feet at z=0).

    Canonical height ~1.72m pre-scale (scaled to ~1.92m in Stage 07):
    - Iconic tall domed cranium topknot + steep sloping shoulder hump to low rump
    - Massive barrel chest with sculpted 3D shaggy flank-fur mantle locks
    - Four stout columnar pillar legs with rounded ivory toenails
    - Lifted curving muscular trunk with twin prehensile tip fingers
    - Dramatic double-curved sweeping ivory tusks (~1.05m arc)
    """
    parts: list[bpy.types.Object] = []

    # 1. Iconic sloping mammoth torso: low sloped rump -> deep barrel -> HUGE high shoulder hump -> short neck
    body_pts = [
        (0.0, 0.72, 0.88),   # rounded sloped rump
        (0.0, 0.52, 1.00),   # sloping hind back
        (0.0, 0.24, 1.12),   # broad deep barrel midsection
        (0.0, -0.06, 1.24),  # massive rising ribs
        (0.0, -0.34, 1.34),  # HIGH SHOULDER HUMP (iconic Woolly Mammoth peak!)
        (0.0, -0.56, 1.29),  # thick short muscular neck dip
        (0.0, -0.74, 1.34),  # towering head & face core
        (0.0, -0.88, 1.20),  # tusk-sheath brow face
    ]
    rx_l = [0.24, 0.35, 0.43, 0.45, 0.43, 0.34, 0.32, 0.22]
    rzt_l = [0.24, 0.34, 0.40, 0.45, 0.48, 0.36, 0.44, 0.24]
    rzb_l = [0.26, 0.38, 0.46, 0.48, 0.44, 0.34, 0.30, 0.20]

    def mammoth_body_profile(t: float, theta: float) -> tuple[float, float]:
        st = math.sin(theta)
        ct = math.cos(theta)
        mx, mz = 1.0, 1.0
        # Shaggy irregular wool tufts along outer silhouette
        shag = 1.0 + 0.045 * math.sin(theta * 9.0 + t * 14.0) + 0.025 * math.cos(theta * 15.0 - t * 10.0)
        mx *= shag
        mz *= shag
        # Pronounced dorsal hump ridge around shoulder (t ~ 0.50..0.64)
        if 0.44 <= t <= 0.66 and st > 0.45:
            mz += 0.14 * math.sin(((t - 0.44) / 0.22) * math.pi)
        # Broad shaggy lower belly curtain flare
        if 0.18 <= t <= 0.68 and st < -0.35:
            mz += 0.08 * math.sin(((t - 0.18) / 0.50) * math.pi)
        return (mx, mz)

    parts.append(
        loft_anatomical_tube(
            "mammoth_torso_head",
            points=body_pts,
            radii_x=rx_l,
            radii_z_top=rzt_l,
            radii_z_bot=rzb_l,
            segs=28,
            profile_fn=mammoth_body_profile,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # 2. Iconic towering domed cranium topknot (distinguishes Mammuthus primigenius immediately!)
    dome_pts = [
        (0.0, -0.68, 1.56),
        (0.0, -0.74, 1.74),
        (0.0, -0.77, 1.86),
    ]
    parts.append(
        loft_anatomical_tube(
            "mammoth_skull_dome",
            points=dome_pts,
            radii_x=[0.28, 0.23, 0.13],
            radii_z_top=[0.24, 0.19, 0.11],
            segs=20,
            profile_fn=lambda t, th: (1.0 + 0.05 * math.sin(th * 8.0 + t * 5.0), 1.0),
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # Lower jaw + shaggy chin beard tucked beneath trunk base
    parts.append(
        loft_anatomical_tube(
            "mammoth_lower_jaw",
            points=[(0.0, -0.68, 1.04), (0.0, -0.82, 0.96), (0.0, -0.88, 0.88)],
            radii_x=[0.18, 0.13, 0.075],
            radii_z_top=[0.14, 0.11, 0.06],
            segs=14,
            subsurf_levels=1,
            mat=mat_fur_dark,
        )
    )

    # 3. Continuous sculpted 3D shaggy wool-skirt mantle draping organically down both flanks & chest!
    bm_skirt = bmesh.new()
    s_rings = 9
    s_segs = 44
    sk_grid: list[list[bmesh.types.BMVert]] = []
    for ri in range(s_rings + 1):
        v = ri / float(s_rings)  # 0=blended seamlessly into upper ribcage, 1=jagged shaggy wool hem
        row_v: list[bmesh.types.BMVert] = []
        for si in range(s_segs):
            ang = (2.0 * math.pi * si) / s_segs
            ca = math.cos(ang)
            sa = math.sin(ang)
            # Elliptical barrel hull centered along mammoth midsection (y in [-0.54, +0.62])
            y_base = 0.04 + sa * 0.60
            # Match natural dorsal-to-ventral mammoth slope (higher at shoulders y<0, lower at rump y>0)
            slope_z = -0.14 * sa
            z_top = 1.06 + slope_z
            z_bot = 0.56 + slope_z * 0.45
            # Irregular natural shaggy wool fringe locks along the lower hem (NEVER discrete balls!)
            fringe = (
                0.055 * math.sin(ang * 14.0 + 0.5)
                + 0.032 * math.cos(ang * 23.0 - 0.8)
            ) * (v ** 1.65)
            wave_r = 0.024 * math.sin(ang * 12.0 + v * 3.5) * v
            rx = (0.415 + 0.035 * math.sin(v * math.pi) + wave_r) * (1.0 - 0.12 * abs(sa))
            px = ca * rx
            py = y_base * (1.0 + 0.04 * v)
            pz = z_top * (1.0 - v) + z_bot * v - fringe
            row_v.append(bm_skirt.verts.new(Vector((px, py, pz))))
        sk_grid.append(row_v)
    for ri in range(s_rings):
        for si in range(s_segs):
            sn = (si + 1) % s_segs
            bm_skirt.faces.new((sk_grid[ri][si], sk_grid[ri + 1][si], sk_grid[ri + 1][sn], sk_grid[ri][sn]))
    skirt_obj = make_bmesh_obj("mammoth_wool_skirt", bm_skirt, mat=mat_fur_dark, smooth_angle_deg=55.0)
    sol_sk = skirt_obj.modifiers.new(name="SkirtThick", type="SOLIDIFY")
    sol_sk.thickness = 0.032
    sol_sk.offset = -1.0
    bpy.ops.object.select_all(action="DESELECT")
    skirt_obj.select_set(True)
    bpy.context.view_layer.objects.active = skirt_obj
    bpy.ops.object.modifier_apply(modifier=sol_sk.name)
    parts.append(skirt_obj)

    for side in (-1.0, 1.0):
        # Small rounded Ice Age furry ears (much smaller than African elephant!)
        ear_pts = [
            (side * 0.29, -0.62, 1.44),
            (side * 0.36, -0.58, 1.36),
            (side * 0.35, -0.55, 1.24),
        ]
        parts.append(
            loft_anatomical_tube(
                f"mammoth_ear_{'r' if side > 0 else 'l'}",
                points=ear_pts,
                radii_x=[0.045, 0.052, 0.028],
                radii_z_top=[0.105, 0.115, 0.055],
                segs=12,
                subsurf_levels=1,
                mat=mat_fur_dark,
            )
        )

        # Alert dark glossy eyes under heavy furry brow ridges
        parts.append(
            make_eyeball(
                f"mammoth_eye_{'r' if side > 0 else 'l'}",
                center=(side * 0.245, -0.835, 1.375),
                radius=0.028,
                mat=mat_eye,
            )
        )
        # Furry brow ridge arch over eye
        parts.append(
            loft_anatomical_tube(
                f"mammoth_brow_{'r' if side > 0 else 'l'}",
                points=[
                    (side * 0.21, -0.88, 1.43),
                    (side * 0.26, -0.82, 1.44),
                    (side * 0.27, -0.76, 1.40),
                ],
                radii_x=[0.042, 0.046, 0.036],
                radii_z_top=[0.032, 0.036, 0.028],
                segs=10,
                mat=mat_fur_dark,
            )
        )

        # Fleshy tusk socket sheaths on cheeks
        parts.append(
            loft_anatomical_tube(
                f"mammoth_tusk_sheath_{'r' if side > 0 else 'l'}",
                points=[
                    (side * 0.145, -0.80, 1.22),
                    (side * 0.175, -0.92, 1.07),
                    (side * 0.205, -1.00, 0.96),
                ],
                radii_x=[0.095, 0.088, 0.076],
                radii_z_top=[0.098, 0.090, 0.076],
                segs=14,
                subsurf_levels=1,
                mat=mat_fur_dark,
            )
        )

        # 4. DRAMATIC SWEEPING DOUBLE-CURVED IVORY TUSKS (signature iconic Ice Age silhouette!)
        tusk_ctrl = [
            (side * 0.190, -0.96, 1.00),    # emerging from cheek sheath
            (side * 0.340, -1.26, 0.62),    # sweeping down & wide outward
            (side * 0.490, -1.68, 0.68),    # flaring forward & curling upward
            (side * 0.420, -1.86, 1.16),    # rising high
            (side * 0.220, -1.78, 1.44),    # curving inward & skyward at sharp ivory tip!
        ]
        tusk_pts = sample_bezier(tusk_ctrl, steps=24)
        tusk_r = [0.068 * ((1.0 - (k / 23.0)) ** 0.72) + 0.006 for k in range(24)]
        tusk_r[-1] = 0.005
        parts.append(
            loft_anatomical_tube(
                f"mammoth_tusk_{'r' if side > 0 else 'l'}",
                points=tusk_pts,
                radii_x=tusk_r,
                radii_z_top=tusk_r,
                segs=16,
                subsurf_levels=1,
                mat=mat_ivory,
            )
        )

    # 5. Expressive living muscular trunk sweeping down then lifting forward & curling up!
    trunk_ctrl = [
        (0.0, -0.86, 1.24),
        (0.0, -1.06, 1.04),
        (0.0, -1.18, 0.78),
        (0.02, -1.32, 0.64),
        (0.04, -1.48, 0.74),
        (0.05, -1.42, 0.92),  # lifted curling J-tip full of life!
    ]
    trunk_pts = sample_bezier(trunk_ctrl, steps=22)
    trunk_r = [0.145 * (1.0 - 0.70 * (k / 21.0) ** 0.85) for k in range(22)]

    def trunk_ring_profile(t: float, _theta: float) -> tuple[float, float]:
        # Subtle muscular transverse elephant-trunk creases
        ring = 1.0 + 0.045 * math.sin(t * 24.0 * math.pi)
        return (ring, ring)

    parts.append(
        loft_anatomical_tube(
            "mammoth_trunk",
            points=trunk_pts,
            radii_x=trunk_r,
            radii_z_top=trunk_r,
            segs=16,
            profile_fn=trunk_ring_profile,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # 6. Four massive columnar pillar legs blended smoothly into broad muscular shoulders & haunches!
    leg_configs = [
        # Front-left (advancing slightly forward)
        ("fl", [(-0.24, -0.32, 1.16), (-0.27, -0.36, 0.72), (-0.28, -0.42, 0.28), (-0.28, -0.44, 0.03)], [0.235, 0.175, 0.142, 0.158]),
        # Front-right (planted sturdy)
        ("fr", [(0.24, -0.28, 1.16), (0.27, -0.27, 0.72), (0.28, -0.26, 0.28), (0.28, -0.26, 0.03)], [0.235, 0.175, 0.142, 0.158]),
        # Hind-left (braced)
        ("hl", [(-0.22, 0.44, 0.96), (-0.25, 0.47, 0.56), (-0.26, 0.51, 0.24), (-0.26, 0.50, 0.03)], [0.220, 0.158, 0.130, 0.145]),
        # Hind-right (trailing step)
        ("hr", [(0.22, 0.40, 0.96), (0.25, 0.39, 0.56), (0.26, 0.36, 0.24), (0.26, 0.35, 0.03)], [0.220, 0.158, 0.130, 0.145]),
    ]
    for tag, pts, rads in leg_configs:
        parts.append(
            loft_anatomical_tube(
                f"mammoth_leg_{tag}",
                points=pts,
                radii_x=rads,
                radii_z_top=[r * 1.06 for r in rads],
                segs=16,
                profile_fn=lambda t, th: (1.0 + 0.05 * math.sin(th * 7.0 + t * 8.0), 1.0),
                subsurf_levels=1,
                mat=mat_fur_dark,
            )
        )
        foot_c = Vector(pts[-1])
        # 3 rounded toenails around front edge of each pillar foot
        for ni, ang_deg in enumerate((-34.0, 0.0, 34.0)):
            ang = math.radians(ang_deg)
            nail_pos = foot_c + Vector((math.sin(ang) * 0.135, -math.cos(ang) * 0.138, 0.025))
            parts.append(
                make_eyeball(
                    f"mammoth_nail_{tag}_{ni}",
                    center=nail_pos,
                    radius=0.032,
                    scale_xyz=(0.95, 0.72, 0.85),
                    mat=mat_ivory,
                )
            )

    # 7. Short shaggy mammoth tail with coarse dark tuft
    tail_pts = sample_bezier([(0.0, 0.76, 0.86), (0.02, 0.86, 0.72), (0.04, 0.90, 0.52)], steps=10)
    parts.append(
        loft_anatomical_tube(
            "mammoth_tail",
            points=tail_pts,
            radii_x=[0.048, 0.042, 0.036, 0.032, 0.030, 0.032, 0.040, 0.046, 0.036, 0.016],
            radii_z_top=[0.048, 0.042, 0.036, 0.032, 0.030, 0.032, 0.040, 0.046, 0.036, 0.016],
            segs=10,
            mat=mat_fur_dark,
        )
    )
    return parts
