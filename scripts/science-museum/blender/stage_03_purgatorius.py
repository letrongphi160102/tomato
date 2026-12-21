"""Stage 03 (`stage-03-purgatorius`) — Paleocene Post-Impact Forest Recovery (Blender 5.3 PBR — Rev 2 Museum Realism).

Upgraded to museum-grade biological & dramatic fidelity:
- `habitat_ground`: Charred Paleocene volcanic ash + regenerating moss island with deepened
  scorched Chicxulub impact crater pit (`CRATER_XY = (-0.46, 0.24)`) beneath the plunging fireball
  (`1024x1024` PBR).
- `specimen_main` (*Purgatorius* — Tier 3): Supple alert proto-primate perched on a gnarled
  twisting mossy root (`raycast_ground_object`); torso, haunches, shoulders, neck, cranium,
  snout & upper limbs organically fused via **Voxel Remesh** (`voxel_fuse_and_sculpt`) with
  **Boolean-carved eye orbits**, bright glossy forward-facing dark eyes, cupped ears, nimble
  gripping paws, and an expressive S-curved squirrel-plume bushy tail (`1024x1024` PBR).
- `hotspot_meteor`: Superheated **plunging Chicxulub asteroid** suspended mid-descent at
  `(-0.96, 0.46, 0.86)` angled ~48 deg diagonally down-right toward the scorched crater pit,
  complete with blinding white-gold/molten leading bow-shock hemisphere (`Emission Strength = 3.4`),
  cracked dark basalt trailing crust, and trailing incandescent ablation rock fragments (`1024px`
  PBR + Emissive). Paired with diagonal supersonic GLSL fire tail in `biome-shaders.ts` AND
  Cycles render-only plasma wake in `assemble_stage.py`.
- `hotspot_dinosaur`: Real laser-scanned **Smithsonian Institution CC0 *Tyrannosaurus rex*
  (`USNM PAL 555000`)** full articulated skeleton (skull, jaw, cervicals, ribcage, pelvis,
  hind limbs & curving tail) lying half-buried on its side in Paleocene volcanic ash, with
  vibrant emerald recovery fern shoots sprouting directly through the ribcage & jaw (`1024px`
  PBR; includes automatic proportional Voxel-Remesh fallback if local CC0 files are absent).
- `hotspot_burrow`: Voxel-fused gnarled mossy ancient tree roots arching organically over a dark
  earthy den hollow with curled autumn leaves and cached Paleocene seeds (`512x512` PBR).
- `habitat_props`: Upturned shattered basalt crater ejecta slabs ringing `CRATER_XY` plus charred
  Paleocene timber & volcanic stones (`512x512` PBR).
"""

from __future__ import annotations

import math
import os
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from creature_lib import (
    boolean_carve_cavities,
    loft_anatomical_tube,
    make_eyeball,
    make_fern_frond_spray,
    make_pbr_fern_foliage_material,
    make_pbr_fossil_bone_material,
    make_pbr_fur_material,
    make_pbr_glossy_eye_material,
    make_pbr_meteor_bowshock_material,
    make_pbr_mossy_bark_material,
    voxel_fuse_and_sculpt,
)
from pbr_lib import (
    CC0_DIR,
    _add_ao_and_pointiness_mix,
    _new_material_tree,
    _wire_bump,
    _wire_mapped_roughness,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    decimate_preserve_uv,
    get_object_triangle_count,
    get_world_bbox,
    hex_to_linear_rgba,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_organic_log,
    make_pbr_rock_material,
    make_pbr_wood_material,
    place_object_xy,
    raycast_ground_object,
    recalculate_normals_outside,
    sculpt_terrain_island,
    set_smooth_shading,
)

STAGE_ID = "stage-03-purgatorius"
EXPECTED_HOTSPOTS = ["meteor", "dinosaur", "burrow"]

SPECIMEN_XY = (0.04, -0.04)
CRATER_XY = (-0.46, 0.24)
# Plunging Chicxulub asteroid suspended mid-air heading down-right toward CRATER_XY (~48 deg plunge!)
METEOR_AIR_POS = (-0.96, 0.46, 0.86)
# Tail direction streaming UP-LEFT-BACK opposite plunge vector (matches `biome-shaders.ts` 1:1!)
METEOR_TAIL_DIR = (-0.50, 0.22, 0.72)
DINOSAUR_XY = (0.58, 0.22)
BURROW_XY = (-0.64, -0.62)

TREX_CC0_DIR = os.path.join(CC0_DIR, "trex")
TREX_PARTS = [
    ("t-rex-p1.glb", 4500),  # Ribs & thoracic spine
    ("t-rex-p2.glb", 3500),  # Caudal tail vertebrae
    ("t-rex-p3.glb", 4500),  # Pelvis, sacrum & hind limbs
    ("t-rex-p4.glb", 8500),  # Skull, jaws, teeth, cervicals & forelimbs
]

STAGE_03_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#120912",
    "skyHorizon": "#4E221D",
    "skyNadir": "#120A0C",
    "keyLightColor": "#FFA674",
    "keyLightEnergy": 430.0,
    "keyLightPos": (-4.4, -2.6, 5.4),
    "rimLightColor": "#FF764C",
    "rimLightEnergy": 295.0,
    "rimLightPos": (4.2, 3.6, 3.8),
    "fillLightColor": "#9C7A72",
    "fillLightEnergy": 145.0,
    "fillLightPos": (3.0, -3.4, 2.2),
    "firePointColor": "#FF6418",
    "firePointEnergy": 195.0,
    "firePointPos": (-0.72, 0.34, 0.62),
    "worldStrength": 0.88,
    "cameraPos": (0.10, -4.08, 1.66),
    "cameraTarget": (-0.02, 0.04, 0.58),
    "cameraLensMm": 39.0,
    "addPosterFlame": False,
    "meteorTail": {
        "origin": METEOR_AIR_POS,
        "tailDir": METEOR_TAIL_DIR,
        "length": 1.38,
        "radius": 0.175,
    },
}


def _sample_bezier_curve(ctrl: list[tuple[float, float, float]], steps: int = 16) -> list[Vector]:
    """Evaluate a smooth De Casteljau Bezier curve for organic roots, spines & tails."""
    pts = [Vector(p) for p in ctrl]
    out: list[Vector] = []
    for k in range(steps):
        t = k / float(max(1, steps - 1))
        work = list(pts)
        while len(work) > 1:
            work = [work[i].lerp(work[i + 1], t) for i in range(len(work) - 1)]
        out.append(work[0])
    return out


def _make_paleocene_ash_moss_ground_material() -> bpy.types.Material:
    """Charred volcanic ash terrain with scorched impact zone under CRATER_XY & regenerating moss."""
    mat, nt, bsdf, _out = _new_material_tree("Paleocene_AshAndMoss")
    bsdf.inputs["Metallic"].default_value = 0.0

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    n_ash = nt.nodes.new("ShaderNodeTexNoise")
    n_ash.noise_type = "MULTIFRACTAL"
    n_ash.inputs["Scale"].default_value = 6.0
    n_ash.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Object"], n_ash.inputs["Vector"])

    n_moss = nt.nodes.new("ShaderNodeTexNoise")
    n_moss.noise_type = "FBM"
    n_moss.inputs["Scale"].default_value = 7.5
    n_moss.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], n_moss.inputs["Vector"])

    dx = nt.nodes.new("ShaderNodeMath")
    dx.operation = "SUBTRACT"
    dx.inputs[1].default_value = CRATER_XY[0]
    nt.links.new(sep.outputs["X"], dx.inputs[0])

    dy = nt.nodes.new("ShaderNodeMath")
    dy.operation = "SUBTRACT"
    dy.inputs[1].default_value = CRATER_XY[1]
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

    ash_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ash_ramp.color_ramp.elements[0].position = 0.22
    ash_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#141111")
    e1 = ash_ramp.color_ramp.elements.new(0.56)
    e1.color = hex_to_linear_rgba("#2F2724")
    ash_ramp.color_ramp.elements[2].position = 0.86
    ash_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#4E423B")
    nt.links.new(n_ash.outputs["Fac"], ash_ramp.inputs["Fac"])

    moss_ramp = nt.nodes.new("ShaderNodeValToRGB")
    moss_ramp.color_ramp.elements[0].position = 0.28
    moss_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#284222")
    moss_ramp.color_ramp.elements[1].position = 0.78
    moss_ramp.color_ramp.elements[1].color = hex_to_linear_rgba("#557D3B")
    nt.links.new(n_moss.outputs["Fac"], moss_ramp.inputs["Fac"])

    safe_zone = nt.nodes.new("ShaderNodeMapRange")
    safe_zone.clamp = True
    safe_zone.inputs["From Min"].default_value = 0.54
    safe_zone.inputs["From Max"].default_value = 1.18
    safe_zone.inputs["To Min"].default_value = 0.0
    safe_zone.inputs["To Max"].default_value = 0.78
    nt.links.new(dist.outputs["Value"], safe_zone.inputs["Value"])

    moss_patch = nt.nodes.new("ShaderNodeMapRange")
    moss_patch.clamp = True
    moss_patch.inputs["From Min"].default_value = 0.42
    moss_patch.inputs["From Max"].default_value = 0.72
    moss_patch.inputs["To Min"].default_value = 0.0
    moss_patch.inputs["To Max"].default_value = 1.0
    nt.links.new(n_moss.outputs["Fac"], moss_patch.inputs["Value"])

    moss_fac = nt.nodes.new("ShaderNodeMath")
    moss_fac.operation = "MULTIPLY"
    moss_fac.use_clamp = True
    nt.links.new(safe_zone.outputs["Result"], moss_fac.inputs[0])
    nt.links.new(moss_patch.outputs["Result"], moss_fac.inputs[1])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    nt.links.new(ash_ramp.outputs["Color"], mix_col.inputs["A"])
    nt.links.new(moss_ramp.outputs["Color"], mix_col.inputs["B"])
    nt.links.new(moss_fac.outputs["Value"], mix_col.inputs["Factor"])

    crater_scorch = nt.nodes.new("ShaderNodeMapRange")
    crater_scorch.clamp = True
    crater_scorch.inputs["From Min"].default_value = 0.16
    crater_scorch.inputs["From Max"].default_value = 0.52
    crater_scorch.inputs["To Min"].default_value = 0.0
    crater_scorch.inputs["To Max"].default_value = 1.0
    nt.links.new(dist.outputs["Value"], crater_scorch.inputs["Value"])

    mix_scorch = nt.nodes.new("ShaderNodeMix")
    mix_scorch.data_type = "RGBA"
    mix_scorch.inputs["A"].default_value = hex_to_linear_rgba("#0D0909")
    nt.links.new(mix_col.outputs["Result"], mix_scorch.inputs["B"])
    nt.links.new(crater_scorch.outputs["Result"], mix_scorch.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_scorch.outputs["Result"],
        cavity_hex="#0C0A0A",
        edge_hex="#685A4D",
        ao_distance=0.30,
        ao_strength=0.46,
        edge_strength=0.18,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])
    _wire_mapped_roughness(nt, bsdf, n_ash.outputs["Fac"], 0.78, 0.96)
    _wire_bump(nt, bsdf, n_ash.outputs["Fac"], strength=0.52, distance=0.015)
    return mat


def _build_purgatorius(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build museum-realistic *Purgatorius* (`specimen_main`) with Voxel-Remesh fused anatomy."""
    mat_root = make_pbr_mossy_bark_material(
        "Purg_MossyBranch",
        bark_hex="#3B291C",
        bark_hi_hex="#644A34",
        moss_hex="#355C2B",
        moss_hi_hex="#6B9447",
        moss_amount=0.60,
        scale=12.0,
    )
    mat_fur = make_pbr_fur_material(
        "Purg_WarmGreyBrownFur",
        base_hex="#6B5342",
        tip_hex="#AE9379",
        dark_hex="#2A1F17",
        belly_hex="#CEB89E",
        scale=32.0,
        roughness_range=(0.58, 0.86),
        bump_strength=0.48,
    )
    mat_paws = make_pbr_fur_material(
        "Purg_PawsAndEars",
        base_hex="#7D5D50",
        tip_hex="#A88675",
        dark_hex="#3B2820",
        belly_hex="#BC9C8A",
        scale=38.0,
        roughness_range=(0.52, 0.78),
        bump_strength=0.24,
    )
    mat_eye = make_pbr_glossy_eye_material(
        "Purg_BrightBlackEye",
        iris_hex="#070606",
        rim_hex="#3E2B1E",
        roughness=0.04,
    )

    parts: list[bpy.types.Object] = []

    # 1. Voxel-fused gnarled ancient mossy branch perch with natural organic buttress roots!
    root_fuse_parts: list[bpy.types.Object] = []
    main_curve = _sample_bezier_curve(
        [(-0.34, 0.14, 0.00), (-0.22, 0.09, 0.24), (0.04, -0.02, 0.48), (0.28, -0.07, 0.56), (0.46, -0.09, 0.62)],
        steps=18,
    )
    root_fuse_parts.append(
        loft_anatomical_tube(
            "purg_main_branch",
            points=main_curve,
            radii_x=[0.094 * (1.0 - 0.78 * (k / 17.0) ** 0.85) for k in range(18)],
            radii_z_top=[0.090 * (1.0 - 0.78 * (k / 17.0) ** 0.85) for k in range(18)],
            segs=14,
            profile_fn=lambda t, th: (
                1.0 + 0.12 * math.sin(th * 5.0 + t * 6.0),
                1.0 + 0.12 * math.cos(th * 5.0 - t * 5.0),
            ),
            mat=mat_root,
        )
    )
    for ri, ctrl in enumerate(
        [
            [(-0.28, 0.12, 0.17), (-0.22, -0.02, 0.09), (-0.12, -0.16, 0.02), (-0.02, -0.24, -0.01)],
            [(-0.32, 0.13, 0.15), (-0.42, 0.04, 0.07), (-0.48, -0.08, 0.01), (-0.52, -0.16, -0.01)],
            [(-0.30, 0.16, 0.16), (-0.24, 0.28, 0.07), (-0.16, 0.36, 0.01), (-0.08, 0.40, -0.01)],
            [(-0.14, 0.05, 0.34), (-0.06, 0.15, 0.41), (0.02, 0.24, 0.46)],
        ]
    ):
        r_pts = _sample_bezier_curve(ctrl, steps=12)
        r0 = 0.046 if ri < 3 else 0.024
        root_fuse_parts.append(
            loft_anatomical_tube(
                f"purg_branch_root_{ri}",
                points=r_pts,
                radii_x=[r0 * (1.0 - 0.76 * (k / 11.0)) for k in range(12)],
                radii_z_top=[r0 * 0.92 * (1.0 - 0.76 * (k / 11.0)) for k in range(12)],
                segs=10,
                mat=mat_root,
            )
        )
    parts.append(
        voxel_fuse_and_sculpt(
            root_fuse_parts,
            name="purg_fused_root_perch",
            voxel_size=0.0060,
            smooth_iters=2,
            smooth_factor=0.45,
            displace_strength=0.0040,
            displace_scale=0.050,
            target_tris=6500,
            mat=mat_root,
        )
    )

    # 2. VOXEL-FUSED *Purgatorius* body: seamless haunches, torso, shoulders, neck, cranium, snout & upper limbs!
    mammal_fuse: list[bpy.types.Object] = []
    mammal_spine = [
        (-0.075, 0.022, 0.462),  # curved rump
        (-0.015, 0.005, 0.518),  # muscular haunches
        (0.055, -0.018, 0.558),  # arched back
        (0.135, -0.046, 0.594),  # chest/shoulders
        (0.195, -0.068, 0.630),  # neck
        (0.245, -0.088, 0.658),  # rounded cranium
        (0.295, -0.108, 0.652),  # tapered snout
        (0.334, -0.124, 0.642),  # nose tip
    ]
    mammal_fuse.append(
        loft_anatomical_tube(
            "purg_body_head",
            points=mammal_spine,
            radii_x=[0.044, 0.064, 0.058, 0.052, 0.036, 0.047, 0.025, 0.011],
            radii_z_top=[0.048, 0.066, 0.058, 0.049, 0.037, 0.049, 0.023, 0.010],
            radii_z_bot=[0.038, 0.052, 0.050, 0.046, 0.033, 0.037, 0.020, 0.009],
            segs=20,
            subsurf_levels=1,
            mat=mat_fur,
        )
    )

    # Upper arms & muscular thighs fused seamlessly into shoulders & haunches!
    limb_configs = [
        ("fl", [(0.145, -0.012, 0.580), (0.168, 0.008, 0.535), (0.188, -0.018, 0.510)]),
        ("fr", [(0.138, -0.088, 0.580), (0.162, -0.106, 0.532), (0.182, -0.078, 0.506)]),
        ("hl", [(-0.028, 0.048, 0.498), (-0.056, 0.062, 0.438), (-0.006, 0.036, 0.422)]),
        ("hr", [(-0.038, -0.032, 0.498), (-0.066, -0.048, 0.436), (-0.016, -0.022, 0.420)]),
    ]
    for tag, lpts in limb_configs:
        mammal_fuse.append(
            loft_anatomical_tube(
                f"purg_limb_{tag}",
                points=lpts,
                radii_x=[0.032, 0.021, 0.016],
                radii_z_top=[0.032, 0.021, 0.015],
                segs=12,
                mat=mat_fur,
            )
        )

    # Graceful S-curved bushy plume tail fused smoothly at the rump!
    tail_pts = _sample_bezier_curve(
        [
            (-0.072, 0.022, 0.464),
            (-0.205, 0.072, 0.425),
            (-0.345, 0.112, 0.560),
            (-0.265, 0.095, 0.745),
            (-0.155, 0.065, 0.785),
        ],
        steps=22,
    )
    tail_r = [0.024 + 0.032 * (math.sin(max(0.06, k / 21.0) * math.pi) ** 0.58) for k in range(22)]
    mammal_fuse.append(
        loft_anatomical_tube(
            "purg_bushy_tail",
            points=tail_pts,
            radii_x=tail_r,
            radii_z_top=tail_r,
            segs=16,
            profile_fn=lambda t, th: (
                1.0 + 0.18 * math.sin(th * 7.0 + t * 18.0) + 0.10 * math.cos(th * 11.0 - t * 22.0),
                1.12 * (1.0 + 0.18 * math.sin(th * 7.0 + t * 18.0) + 0.10 * math.cos(th * 11.0 - t * 22.0)),
            ),
            mat=mat_fur,
        )
    )

    mammal_fused = voxel_fuse_and_sculpt(
        mammal_fuse,
        name="purg_fused_mammal",
        voxel_size=0.0038,
        smooth_iters=3,
        smooth_factor=0.48,
        displace_strength=0.0014,
        displace_scale=0.032,
        target_tris=9500,
        mat=mat_fur,
    )

    # Carve subtle forward-facing eye sockets before inserting bright glossy dark eyes!
    head_c = Vector((0.258, -0.094, 0.664))
    eye_cutters = [
        make_eyeball(
            f"purg_orbit_{'r' if side > 0 else 'l'}",
            center=head_c + Vector((0.020 - side * 0.008, -0.014 + side * 0.026, 0.010)),
            radius=0.0175,
        )
        for side in (-1.0, 1.0)
    ]
    boolean_carve_cavities(mammal_fused, eye_cutters, smooth_iters=1)
    parts.append(mammal_fused)

    # Wet button nose, bright glossy forward-facing eyes, cupped alert ears & nimble gripping digits
    parts.append(
        make_eyeball(
            "purg_nose",
            center=(0.338, -0.126, 0.642),
            radius=0.010,
            scale_xyz=(1.0, 1.1, 0.88),
            mat=mat_eye,
        )
    )
    for side in (-1.0, 1.0):
        eye_pos = head_c + Vector((0.020 - side * 0.008, -0.014 + side * 0.026, 0.010))
        parts.append(make_eyeball(f"purg_eye_{'r' if side > 0 else 'l'}", center=eye_pos, radius=0.0155, mat=mat_eye))

        ear_base = Vector((0.222 - side * 0.012, -0.078 + side * 0.028, 0.690))
        ear_pts = [
            ear_base,
            ear_base + Vector((-0.008, side * 0.016, 0.024)),
            ear_base + Vector((-0.014, side * 0.020, 0.042)),
        ]
        parts.append(
            loft_anatomical_tube(
                f"purg_ear_{'r' if side > 0 else 'l'}",
                points=ear_pts,
                radii_x=[0.015, 0.018, 0.010],
                radii_z_top=[0.007, 0.006, 0.003],
                segs=12,
                subsurf_levels=1,
                mat=mat_paws,
            )
        )

    for tag, lpts in limb_configs:
        paw = Vector(lpts[-1])
        for di in range(4):
            ang = math.radians(-36.0 + di * 24.0)
            d_pts = [
                paw,
                paw + Vector((0.024 * math.cos(ang), 0.024 * math.sin(ang), -0.010)),
                paw + Vector((0.036 * math.cos(ang), 0.036 * math.sin(ang), -0.026)),
            ]
            parts.append(
                loft_anatomical_tube(
                    f"purg_digit_{tag}_{di}",
                    points=d_pts,
                    radii_x=[0.0048, 0.0036, 0.0020],
                    radii_z_top=[0.0048, 0.0036, 0.0020],
                    segs=6,
                    mat=mat_paws,
                )
            )

    purg = join_mesh_objects(parts, name="specimen_main", mat=None)
    place_object_xy(
        purg,
        target_height=0.88,
        max_width=1.08,
        position=(SPECIMEN_XY[0], SPECIMEN_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -16.0),
    )
    raycast_ground_object(purg, ground_obj, sink=0.016, foot_band_height=0.05)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=purg,
            asset_key="specimen_main_purgatorius",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="purgatorius-v4-voxel-smooth",
        )
    return purg


def _build_meteor(bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build superheated **plunging** Chicxulub fireball asteroid suspended mid-descent (`hotspot_meteor`).

    Oriented cleanly along the diagonal plunge trajectory heading toward `CRATER_XY`, with
    white-gold/molten leading bow-shock face, cracked charred basalt wake, and 5 trailing
    blazing ablation rock shards so `hotspot_meteor`'s bounding box centers right on the aerial fireball.
    """
    mat_meteor = make_pbr_meteor_bowshock_material(
        "Paleocene_PlungingMeteorHDR",
        emission_strength=2.5,
        scale=9.5,
    )

    parts: list[bpy.types.Object] = []

    # 1. Craggy angular fractured iron-basalt asteroid core (local -Z = leading bow-shock nose, +Z = wake!)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    pit_dirs = [
        Vector((0.62, -0.68, 0.38)).normalized(),
        Vector((-0.58, -0.72, 0.36)).normalized(),
        Vector((0.15, -0.55, 0.82)).normalized(),
        Vector((0.82, 0.12, -0.55)).normalized(),
        Vector((-0.45, 0.65, 0.60)).normalized(),
        Vector((0.20, 0.85, -0.46)).normalized(),
        Vector((-0.78, -0.20, -0.58)).normalized(),
        Vector((0.05, -0.92, -0.35)).normalized(),
    ]
    # Crisp planar fracture cleavage planes carving authentic jagged meteorite facets!
    cleave_planes = [
        (Vector((0.76, -0.38, 0.52)).normalized(), 0.72),
        (Vector((-0.72, -0.36, 0.58)).normalized(), 0.70),
        (Vector((0.12, 0.82, 0.56)).normalized(), 0.68),
        (Vector((-0.42, -0.76, -0.48)).normalized(), 0.74),
        (Vector((0.64, 0.58, -0.50)).normalized(), 0.72),
        (Vector((-0.68, 0.45, -0.56)).normalized(), 0.72),
    ]
    for v in bm.verts:
        p = v.co.normalized()
        # Sharp ridged meteorite fractures (NOT puffy bubbles!)
        ridge = 1.0 - abs(math.sin(p.x * 4.2 + 0.7) * math.cos(p.y * 4.5 - 0.6))
        macro = 0.94 + 0.22 * ridge + 0.12 * math.cos(p.z * 5.8 + p.x * 4.0)
        for pn, clip_d in cleave_planes:
            proj = p.dot(pn)
            if proj > clip_d:
                macro -= (proj - clip_d) * 0.85
        pit_cut = 0.0
        for pd in pit_dirs:
            d = p.dot(pd)
            if d > 0.78:
                u = (d - 0.78) / 0.22
                pit_cut -= 0.18 * (u * u * (3.0 - 2.0 * u))
        # Subtle aerodynamic streamlining: compact blunt superheated nose (-Z), jagged tapered rear (+Z)
        taper = 1.04 if p.z < 0.0 else (1.04 - 0.26 * p.z)
        r = max(0.50, (macro + pit_cut) * taper)
        v.co = Vector((p.x * 0.175 * r, p.y * 0.165 * r, p.z * 0.215 * r))

    meteor_core = make_bmesh_obj("meteor_plunge_core", bm, mat=mat_meteor, smooth_angle_deg=24.0)
    add_bevel_and_weighted_normals(meteor_core, width=0.004, segments=2, angle_deg=26.0)
    parts.append(meteor_core)

    # 2. Five small incandescent ablation rock fragments shearing off into the immediate wake (+Z)!
    shard_specs = [
        ((0.095, -0.055, 0.24), (0.036, 0.026, 0.044), 141.0),
        ((-0.105, 0.048, 0.27), (0.032, 0.024, 0.038), 142.0),
        ((0.032, 0.102, 0.33), (0.026, 0.020, 0.032), 143.0),
        ((-0.052, -0.092, 0.36), (0.022, 0.018, 0.028), 144.0),
        ((0.014, 0.018, 0.44), (0.018, 0.015, 0.024), 145.0),
    ]
    for si, (pos, rads, sd) in enumerate(shard_specs):
        sh = make_faceted_rock(
            f"meteor_ablation_shard_{si}",
            radii=rads,
            center=pos,
            rot_deg=(18.0 * si, -24.0 * si, 35.0 * si),
            seed=sd,
            cragginess=0.34,
            subdiv=1,
            flatten_bottom=False,
            mat=mat_meteor,
        )
        parts.append(sh)

    meteor = join_mesh_objects(parts, name="hotspot_meteor", mat=None)

    # Bake BEFORE world rotation so `Generated Z` aligns 100% cleanly with the leading bow-shock nose (-Z)!
    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=meteor,
            asset_key="hotspot_meteor",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            has_emissive=True,
            emissive_strength=2.5,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="chicxulub-plunging-craggy-v5",
        )

    # Orient local +Z wake strictly along `METEOR_TAIL_DIR` (so nose plunges straight at CRATER_XY!)
    tail_dir = Vector(METEOR_TAIL_DIR).normalized()
    align_q = tail_dir.to_track_quat("Z", "Y")
    meteor.matrix_world = Matrix.Translation(Vector(METEOR_AIR_POS)) @ align_q.to_matrix().to_4x4()
    apply_all_transforms(meteor)
    return meteor


def _prepare_smithsonian_trex_material(mat: bpy.types.Material) -> None:
    """Lift Smithsonian dark mineralized fossil scan into crisp museum-ivory weathered bone contrast."""
    if not mat.use_nodes or mat.node_tree is None:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = 0.0
    if "Roughness" in bsdf.inputs and not bsdf.inputs["Roughness"].is_linked:
        bsdf.inputs["Roughness"].default_value = 0.72
    bc_inp = bsdf.inputs.get("Base Color")
    if bc_inp is not None and bc_inp.is_linked:
        src_sock = bc_inp.links[0].from_socket
        hsv = nt.nodes.new("ShaderNodeHueSaturation")
        hsv.inputs["Saturation"].default_value = 0.36
        hsv.inputs["Value"].default_value = 2.80
        nt.links.new(src_sock, hsv.inputs["Color"])

        # Blend lifted photogrammetry bone grain with sun-bleached pale ivory so every rib & tooth pops!
        mix_ivory = nt.nodes.new("ShaderNodeMix")
        mix_ivory.data_type = "RGBA"
        mix_ivory.inputs["Factor"].default_value = 0.42
        nt.links.new(hsv.outputs["Color"], mix_ivory.inputs["A"])
        mix_ivory.inputs["B"].default_value = hex_to_linear_rgba("#D6C3A0")
        nt.links.new(mix_ivory.outputs["Result"], bc_inp)


def _import_smithsonian_trex_skeleton(ground_obj: bpy.types.Object) -> list[bpy.types.Object] | None:
    """Import & orient Smithsonian CC0 Nation's *Tyrannosaurus rex* (`USNM PAL 555000`) half-buried on its side."""
    if not os.path.isdir(TREX_CC0_DIR):
        return None
    for fn, _cap in TREX_PARTS:
        if not os.path.isfile(os.path.join(TREX_CC0_DIR, fn)):
            return None

    imported_parts: list[bpy.types.Object] = []
    for fn, max_tris in TREX_PARTS:
        path = os.path.join(TREX_CC0_DIR, fn)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new_meshes = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        if not new_meshes:
            continue
        part_obj = (
            new_meshes[0]
            if len(new_meshes) == 1
            else join_mesh_objects(new_meshes, name=f"trex_{fn}", mat=None)
        )
        apply_all_transforms(part_obj)
        for mat in part_obj.data.materials:
            if mat is not None:
                _prepare_smithsonian_trex_material(mat)
        if get_object_triangle_count(part_obj) > max_tris:
            decimate_preserve_uv(part_obj, max_tris=max_tris)
        imported_parts.append(part_obj)

    if len(imported_parts) < 4:
        return None

    # Orient full articulated skeleton lying naturally on its side:
    # Original glTF coords: -Z skull, +Z tail, -Y back/spine, +Y feet, -X left/tail-curve.
    # Euler((6 deg, -86 deg, 146 deg)):
    #   - Massive skull & toothed jaws sit proudly front-left facing camera & Purgatorius!
    #   - Curved articulated ribcage, tiny arms, pelvis & raptorial hind legs sprawl cleanly inside the island!
    #   - Sweeping caudal tail curves gracefully inward along the back-right arc (never overhanging the rim!)
    side_rot = Euler((math.radians(6.0), math.radians(-86.0), math.radians(146.0)), "XYZ").to_matrix().to_4x4()
    for o in imported_parts:
        o.matrix_world = side_rot @ o.matrix_world
        apply_all_transforms(o)

    # Scale real-life 9.4m skeleton to balanced ~1.04m diorama fossil footprint fitting comfortably on the island!
    all_min, all_max = get_world_bbox(imported_parts)
    span_xy = max(all_max.x - all_min.x, all_max.y - all_min.y, 1e-4)
    scale_f = 1.04 / span_xy

    # Anchor using skull + ribs + pelvis centroid (p1, p3, p4) so main skeleton sits right on DINOSAUR_XY!
    core_objs = [imported_parts[0], imported_parts[2], imported_parts[3]]
    c_min, c_max = get_world_bbox(core_objs)
    cx = (c_min.x + c_max.x) * 0.5
    cy = (c_min.y + c_max.y) * 0.5
    core_bot_z = c_min.z

    probe_z = 0.18
    hit, loc, _nrm, _idx = ground_obj.ray_cast(
        ground_obj.matrix_world.inverted() @ Vector((DINOSAUR_XY[0], DINOSAUR_XY[1], 3.0)),
        Vector((0.0, 0.0, -1.0)),
    )
    if hit:
        probe_z = (ground_obj.matrix_world @ loc).z

    offset = Vector((
        DINOSAUR_XY[0] - cx * scale_f,
        DINOSAUR_XY[1] - cy * scale_f,
        probe_z - core_bot_z * scale_f - 0.020,  # nestled half-buried in ash with crisp skull & rib relief!
    ))
    for o in imported_parts:
        o.scale = (scale_f, scale_f, scale_f)
        o.location = offset
        apply_all_transforms(o)

    # Clamp any distal tail vertices that curl deep underground so NOTHING ever pokes out the bottom (z < 0.045m)!
    for o in imported_parts:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        clamped = False
        for v in bm.verts:
            if v.co.z < 0.055:
                v.co.z = 0.055
                clamped = True
        if clamped:
            bm.to_mesh(o.data)
            o.data.update()
        bm.free()
        recalculate_normals_outside(o)
        set_smooth_shading(o, True)

    print(
        f"[V4 STAGE 03] Loaded real Smithsonian CC0 T. rex skeleton "
        f"({sum(get_object_triangle_count(o) for o in imported_parts):,} tris)",
        flush=True,
    )
    return imported_parts


def _build_procedural_trex_fallback(ground_obj: bpy.types.Object) -> list[bpy.types.Object]:
    """Proportional offline Voxel-Remesh *T. rex* fallback (ribcage ~2.4x skull) if CC0 GLBs absent."""
    mat_bone = make_pbr_fossil_bone_material("TRex_FallbackBone")
    parts: list[bpy.types.Object] = []
    # Articulated spine + skull + 9 proportionally scaled thoracic ribs + pelvis + femur
    spine_pts = [(0.52 + 0.06 * k, -0.18 + 0.075 * k, 0.21 + 0.015 * math.sin(k * 0.5)) for k in range(11)]
    parts.append(
        loft_anatomical_tube(
            "trex_fb_spine",
            points=spine_pts,
            radii_x=[0.018] * 11,
            radii_z_top=[0.022] * 11,
            segs=10,
            mat=mat_bone,
        )
    )
    for ri in range(8):
        p = Vector(spine_pts[2 + ri])
        span = 0.14 * math.sin(((ri + 1) / 9.0) * math.pi)
        rib_pts = [
            p,
            p + Vector((0.05, -0.02, span * 0.8)),
            p + Vector((0.12, -0.03, span * 0.4)),
            p + Vector((0.15, -0.01, -0.02)),
        ]
        parts.append(
            loft_anatomical_tube(
                f"trex_fb_rib_{ri}",
                points=rib_pts,
                radii_x=[0.011, 0.010, 0.009, 0.007],
                radii_z_top=[0.009, 0.008, 0.007, 0.006],
                segs=8,
                mat=mat_bone,
            )
        )
    fb = join_mesh_objects(parts, name="trex_fallback", mat=mat_bone)
    raycast_ground_object(fb, ground_obj, sink=0.015)
    return [fb]


def _build_dinosaur_fossil(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build Smithsonian CC0 *T. rex* skeleton half-buried in ash + vibrant Paleocene recovery ferns."""
    mat_fern = make_pbr_fern_foliage_material(
        "Paleocene_SproutFerns",
        dark_hex="#1E5222",
        base_hex="#468F3C",
        tip_hex="#92D65E",
    )

    trex_parts = _import_smithsonian_trex_skeleton(ground_obj)
    used_smithsonian = trex_parts is not None
    if trex_parts is None:
        trex_parts = _build_procedural_trex_fallback(ground_obj)

    # Locate ribcage & jaw regions dynamically so emerald Paleocene ferns sprout RIGHT BETWEEN THE RIBS!
    all_min, all_max = get_world_bbox(trex_parts)
    mid_x = (all_min.x + all_max.x) * 0.5
    mid_y = (all_min.y + all_max.y) * 0.5

    def _ground_z(x: float, y: float) -> float:
        hit, loc, _nrm, _idx = ground_obj.ray_cast(
            ground_obj.matrix_world.inverted() @ Vector((x, y, 3.0)),
            Vector((0.0, 0.0, -1.0)),
        )
        return (ground_obj.matrix_world @ loc).z if hit else 0.17

    fern_parts: list[bpy.types.Object] = []
    sprout_offsets = [
        (-0.10, -0.06, 215.0, 62.0, 0.28),
        (-0.02, 0.04, 155.0, 56.0, 0.30),
        (0.08, 0.10, 260.0, 60.0, 0.27),
        (-0.18, -0.14, 115.0, 58.0, 0.25),
        (0.16, 0.02, 35.0, 54.0, 0.24),
        (0.04, -0.10, -45.0, 58.0, 0.26),
        (-0.24, -0.02, 190.0, 52.0, 0.22),
    ]
    for si, (dx, dy, yaw, pitch, flen) in enumerate(sprout_offsets):
        fx = mid_x + dx
        fy = mid_y + dy
        fz = _ground_z(fx, fy) - 0.008
        fern_parts.append(
            make_fern_frond_spray(
                f"trex_recovery_fern_{si}",
                origin=(fx, fy, fz),
                direction_yaw_deg=yaw,
                pitch_deg=pitch,
                length=flen,
                max_width=0.072,
                pinnae_pairs=7,
                arch_drop=0.050,
                mat=mat_fern,
            )
        )

    dino = join_mesh_objects(trex_parts + fern_parts, name="hotspot_dinosaur", mat=None)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=dino,
            asset_key="hotspot_dinosaur",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="trex-smithsonian-cc0-v5-ivory" if used_smithsonian else "trex-fallback-v5",
        )
    return dino


def _build_burrow(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build Voxel-fused gnarled mossy ancient tree-root den hollow with dry leaves & cached seeds."""
    mat_root = make_pbr_mossy_bark_material(
        "Burrow_AncientRoots",
        bark_hex="#342216",
        bark_hi_hex="#5E4430",
        moss_hex="#2B5224",
        moss_hi_hex="#628C40",
        moss_amount=0.66,
        scale=12.0,
    )
    mat_interior = make_pbr_rock_material(
        "Burrow_DarkEarthHollow",
        base_hex="#18120E",
        dark_hex="#080605",
        highlight_hex="#2E231C",
        scale=10.0,
        roughness_range=(0.86, 0.98),
        bump_strength=0.48,
    )
    mat_leaf = make_pbr_wood_material(
        "Burrow_DryLeaves",
        bark_hex="#6C4522",
        core_hex="#A4743B",
        charred_ratio=0.04,
        scale=18.0,
        roughness_range=(0.64, 0.88),
        bump_strength=0.22,
    )
    mat_seed = make_pbr_wood_material(
        "Burrow_CachedSeeds",
        bark_hex="#5C361A",
        core_hex="#B5844A",
        charred_ratio=0.0,
        scale=24.0,
        roughness_range=(0.34, 0.56),
        bump_strength=0.18,
    )

    parts: list[bpy.types.Object] = []

    back_mound = make_faceted_rock(
        "burrow_dark_mound",
        radii=(0.24, 0.16, 0.18),
        center=(0.0, 0.10, 0.12),
        seed=81.0,
        cragginess=0.22,
        subdiv=3,
        flatten_bottom=True,
        mat=mat_interior,
    )
    parts.append(back_mound)

    # Voxel-fused gnarled ancient tree roots growing seamlessly together over the den!
    root_fuse_parts: list[bpy.types.Object] = []
    root_ctrls = [
        ([(-0.29, -0.10, 0.00), (-0.24, -0.06, 0.22), (-0.02, -0.02, 0.34), (0.20, -0.05, 0.23), (0.30, -0.12, 0.00)], 0.050),
        ([(-0.22, -0.19, 0.00), (-0.17, -0.14, 0.17), (0.00, -0.09, 0.27), (0.16, -0.13, 0.18), (0.23, -0.20, 0.00)], 0.040),
        ([(0.00, 0.10, 0.37), (-0.10, 0.03, 0.30), (-0.22, -0.03, 0.16), (-0.32, -0.07, 0.00)], 0.048),
        ([(0.04, 0.08, 0.36), (0.14, 0.01, 0.28), (0.24, -0.02, 0.14), (0.33, -0.05, 0.00)], 0.046),
        ([(-0.05, 0.12, 0.35), (-0.14, 0.20, 0.19), (-0.23, 0.27, 0.00)], 0.040),
        ([(0.06, 0.11, 0.35), (0.16, 0.20, 0.19), (0.25, 0.26, 0.00)], 0.040),
        ([(0.02, 0.05, 0.34), (0.05, -0.06, 0.28), (0.11, -0.15, 0.22)], 0.030),
    ]
    for ri, (ctrl, r0) in enumerate(root_ctrls):
        pts = _sample_bezier_curve(ctrl, steps=16)
        r_prof = [r0 * (0.66 + 0.40 * math.sin((k / 15.0) * math.pi)) for k in range(16)]
        root_fuse_parts.append(
            loft_anatomical_tube(
                f"burrow_root_{ri}",
                points=pts,
                radii_x=r_prof,
                radii_z_top=[r * 0.90 for r in r_prof],
                segs=12,
                profile_fn=lambda t, th, rv=ri: (
                    1.0 + 0.14 * math.sin(th * 4.0 + t * 6.0 + rv),
                    1.0 + 0.14 * math.cos(th * 4.0 - t * 5.0 + rv),
                ),
                mat=mat_root,
            )
        )
    parts.append(
        voxel_fuse_and_sculpt(
            root_fuse_parts,
            name="burrow_gnarled_roots",
            voxel_size=0.0065,
            smooth_iters=2,
            smooth_factor=0.45,
            displace_strength=0.0055,
            displace_scale=0.055,
            target_tris=5500,
            mat=mat_root,
        )
    )

    seed_coords = [
        (-0.06, -0.12, 0.024, 15.0),
        (0.01, -0.14, 0.026, -32.0),
        (0.07, -0.11, 0.023, 48.0),
        (-0.02, -0.08, 0.025, 76.0),
        (0.04, -0.07, 0.022, -60.0),
        (-0.09, -0.16, 0.020, 22.0),
        (0.09, -0.16, 0.021, -18.0),
        (0.00, -0.18, 0.019, 105.0),
    ]
    for si, (sx, sy, sz, yaw) in enumerate(seed_coords):
        parts.append(
            make_eyeball(
                f"burrow_seed_{si}",
                center=(sx, sy, sz),
                radius=0.024,
                scale_xyz=(1.35, 0.85, 0.78),
                rot_deg=(12.0, -8.0, yaw),
                mat=mat_seed,
            )
        )

    for li, (lx, ly, lz, yaw) in enumerate(
        [
            (-0.16, -0.22, 0.018, 25.0),
            (0.14, -0.23, 0.018, -44.0),
            (-0.04, -0.25, 0.016, 78.0),
            (0.18, -0.14, 0.024, 112.0),
            (-0.19, -0.10, 0.026, -72.0),
            (0.05, -0.24, 0.016, 15.0),
        ]
    ):
        bm_l = bmesh.new()
        verts = [
            bm_l.verts.new(Vector((-0.036, 0.0, 0.004))),
            bm_l.verts.new(Vector((0.0, -0.022, 0.009))),
            bm_l.verts.new(Vector((0.038, 0.0, 0.007))),
            bm_l.verts.new(Vector((0.0, 0.022, 0.009))),
            bm_l.verts.new(Vector((0.0, 0.0, 0.0))),
        ]
        bm_l.faces.new((verts[0], verts[1], verts[4]))
        bm_l.faces.new((verts[1], verts[2], verts[4]))
        bm_l.faces.new((verts[2], verts[3], verts[4]))
        bm_l.faces.new((verts[3], verts[0], verts[4]))
        rot_m = Euler((math.radians(8.0), math.radians(-6.0), math.radians(yaw)), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(bm_l, matrix=Matrix.Translation(Vector((lx, ly, lz))) @ rot_m, verts=bm_l.verts)
        parts.append(make_bmesh_obj(f"burrow_leaf_{li}", bm_l, mat=mat_leaf, smooth_angle_deg=55.0))

    burrow = join_mesh_objects(parts, name="hotspot_burrow", mat=None)
    place_object_xy(
        burrow,
        target_height=0.44,
        max_width=0.66,
        position=(BURROW_XY[0], BURROW_XY[1], 0.17),
        rot_deg=(0.0, 0.0, -24.0),
    )
    raycast_ground_object(burrow, ground_obj, sink=0.020)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=burrow,
            asset_key="hotspot_burrow",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="paleocene-burrow-v3-voxel-gnarled",
        )
    return burrow


def _build_paleocene_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Shattered scorched basalt crater ejecta slabs ringing CRATER_XY + charred timber & stones (`habitat_props`)."""
    mat_rock = make_pbr_rock_material(
        "Paleocene_ScorchedStones",
        base_hex="#28201E",
        dark_hex="#0E0B0A",
        highlight_hex="#56453E",
        scale=11.0,
        roughness_range=(0.74, 0.94),
        bump_strength=0.54,
    )
    mat_charwood = make_pbr_wood_material(
        "Paleocene_CharredBranch",
        bark_hex="#221813",
        core_hex="#422E22",
        charred_ratio=0.72,
        scale=14.0,
    )
    parts: list[bpy.types.Object] = []

    # 1. Ring of 8 jagged upturned shattered basalt slabs around the scorched impact crater pit!
    for i in range(8):
        ang = (2.0 * math.pi * i) / 8.0 + 0.18 * math.sin(i * 2.1)
        rad = 0.24 + 0.03 * math.cos(i * 3.1)
        ex = CRATER_XY[0] + math.cos(ang) * rad
        ey = CRATER_XY[1] + math.sin(ang) * rad
        shard = make_faceted_rock(
            f"crater_ejecta_{i}",
            radii=(0.088 + 0.020 * (i % 3), 0.062, 0.064 + 0.018 * (i % 2)),
            center=(ex, ey, 0.20),
            rot_deg=(32.0 * math.sin(ang), -32.0 * math.cos(ang), math.degrees(ang) + 90.0),
            seed=120.0 + i * 2.7,
            cragginess=0.30,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_rock,
        )
        add_bevel_and_weighted_normals(shard, width=0.004, segments=2, angle_deg=35.0)
        raycast_ground_object(shard, ground_obj, sink=0.018)
        parts.append(shard)

    # 2. Scattered scorched volcanic stones & charred log away from fossil & burrow
    for i, (xy, rads, rz, sd) in enumerate(
        [
            ((0.42, -0.68), (0.11, 0.085, 0.052), 32.0, 91.0),
            ((0.24, -0.78), (0.075, 0.060, 0.038), -22.0, 92.0),
            ((-0.14, 0.84), (0.12, 0.095, 0.056), 18.0, 93.0),
            ((0.18, 0.86), (0.09, 0.07, 0.046), -44.0, 94.0),
        ]
    ):
        rk = make_faceted_rock(
            f"pal_stone_{i}",
            radii=rads,
            center=(xy[0], xy[1], 0.18),
            rot_deg=(4.0, -3.0, rz),
            seed=sd,
            cragginess=0.26,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_rock,
        )
        add_bevel_and_weighted_normals(rk, width=0.004, segments=2, angle_deg=38.0)
        raycast_ground_object(rk, ground_obj, sink=0.012)
        parts.append(rk)

    char_log = make_organic_log(
        "pal_charred_log",
        length=0.38,
        radius_a=0.030,
        radius_b=0.020,
        center=(0.56, -0.58, 0.20),
        rot_deg=(88.0, -5.0, 48.0),
        seed=98.0,
        segs=12,
        rings=8,
        mat=mat_charwood,
    )
    raycast_ground_object(char_log, ground_obj, sink=0.010)
    parts.append(char_log)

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
            cache_salt="paleocene-props-v3-crater-ring",
        )
    return props


def build_stage_03_purgatorius(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble Stage 03 (`stage-03-purgatorius`) — Paleocene Post-Impact Forest Recovery."""
    mat_ground = _make_paleocene_ash_moss_ground_material()
    ground = sculpt_terrain_island(
        name="habitat_ground",
        mat=mat_ground,
        radius=1.42,
        base_height=0.175,
        seed=3.3,
        hearth_xy=CRATER_XY,
        hearth_radius=0.40,
        hearth_depth=0.062,
        ridge_xy=(0.76, 0.52),
        ridge_height=0.065,
    )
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
            cache_salt="paleocene-ground-v3-impact-pit",
        )

    _build_purgatorius(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_meteor(bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_dinosaur_fossil(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_burrow(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_paleocene_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_03_LIGHTING_THEME,
    }
