"""Stage 02 (`stage-02-tiktaalik`) — Devonian Sunlit Marsh Shore Diorama (Blender 5.3 PBR — Rev 2 Museum Realism).

Upgraded to museum-grade biological & paleontological fidelity:
- `habitat_ground`: Expressive sculpted Devonian mossy mudbank embankment (`z ~ 0.21-0.27m`)
  stepping naturally down into a wet sloping tidal mud ramp & submerged back-right bay
  (`z ~ 0.10-0.12m`) so `BiomeEnvironment`'s GLSL marsh water ring laps smoothly ashore (`1024px`).
- `specimen_main` (*Tiktaalik roseae* — Tier 3): Low-slung crocodilian/alligator-gar Devonian
  river predator hugging the wet mudbank; broad parabolic flat skull + brow ridges + cheeks +
  muscular torso + stout fleshy pectoral lobe-fin bases organically fused via **Voxel Remesh**
  (`voxel_fuse_and_sculpt`), **Boolean-carved recessed orbital sockets & nostrils** housing
  deep-set amber predator eyes, crisp subtle jaw teeth, broad splayed 10-ray webbed pectoral
  fin fans pressing cleanly onto mud (`raycast_ground_object`), fleshy pelvic lobe-fins, broad
  diphycercal caudal fin, and mottled muddy-olive/charcoal wet rhombic scales (`1024x1024` PBR).
- `hotspot_archaeopteris_forest`: Organic swaying trio of *Archaeopteris* ancient trees with
  buttress roots & multi-tier sculpted botanical fern-frond canopies (`1024x1024` PBR).
- `hotspot_arthropods`: 16-segment beveled *Arthropleura* giant millipede with articulated legs
  crawling along a moss-covered rotting log (`512x512` PBR).
- `hotspot_dunkleosteus` (Tier 3): Free-gliding 6m Devonian apex armored placoderm lunging
  forward-left out of the deep marsh bay (`rot_z = -46 deg`, ZERO pedestal stick!): heavy
  muscular shark-like dark slate trunk (`voxel_fuse_and_sculpt`) transitioning smoothly beneath
  a **multi-plate beveled dermal bone armor mosaic** (`make_angular_armor_plate`) — vaulted
  cranial shield, supraorbital brows, recessed sclerotic eye rings, flaring cheek plates,
  swept dorsal thoracic keel collar, hinged lower jaw with dark inner mouth cavity, and razor-
  sharp interlocking **serrated bony gnathal shear blades** (`make_serrated_gnathal_blade`,
  `1024x1024` PBR).
"""

from __future__ import annotations

import math
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from bake_lib import bake_and_replace_material
from creature_lib import (
    boolean_carve_cavities,
    loft_anatomical_tube,
    make_angular_armor_plate,
    make_eyeball,
    make_fern_frond_spray,
    make_pbr_chitin_material,
    make_pbr_fern_foliage_material,
    make_pbr_fossil_bone_material,
    make_pbr_glossy_eye_material,
    make_pbr_mossy_bark_material,
    make_pbr_placoderm_armor_material,
    make_pbr_river_predator_scale_material,
    make_pbr_wet_marine_material,
    make_sculpted_fin_blade,
    make_serrated_gnathal_blade,
    voxel_fuse_and_sculpt,
)
from pbr_lib import (
    _add_ao_and_pointiness_mix,
    _new_material_tree,
    _wire_bump,
    add_bevel_and_weighted_normals,
    apply_all_transforms,
    hex_to_linear_rgba,
    join_mesh_objects,
    make_bmesh_obj,
    make_faceted_rock,
    make_organic_log,
    make_pbr_rock_material,
    place_object_xy,
    raycast_ground_object,
)

STAGE_ID = "stage-02-tiktaalik"
EXPECTED_HOTSPOTS = ["archaeopteris_forest", "arthropods", "dunkleosteus"]

TIKTAALIK_XY = (-0.06, -0.10)
FOREST_XY = (-0.78, 0.44)
ARTHROPODS_XY = (0.68, -0.44)
DUNKLEOSTEUS_POS = (0.74, 0.42, 0.42)

STAGE_02_LIGHTING_THEME: dict[str, Any] = {
    "skyZenith": "#10241A",
    "skyHorizon": "#2F563B",
    "skyNadir": "#0C1A12",
    "keyLightColor": "#FFE4AD",
    "keyLightEnergy": 470.0,
    "keyLightPos": (4.6, -3.4, 5.8),
    "rimLightColor": "#72E49E",
    "rimLightEnergy": 235.0,
    "rimLightPos": (-4.2, 3.6, 3.6),
    "fillLightColor": "#8BC28B",
    "fillLightEnergy": 120.0,
    "fillLightPos": (-2.8, -3.6, 2.2),
    "worldStrength": 0.86,
    "cameraPos": (0.14, -3.92, 1.56),
    "cameraTarget": (0.02, 0.04, 0.42),
    "cameraLensMm": 40.0,
    "addPosterFlame": False,
}


def _make_devonian_mudbank_material() -> bpy.types.Material:
    """Wet brown mudbank transitioning into damp emerald-olive moss on higher ground."""
    mat, nt, bsdf, _out = _new_material_tree("Devonian_Mudbank")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = 0.58
    bsdf.inputs["Coat Roughness"].default_value = 0.20

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    n_mud = nt.nodes.new("ShaderNodeTexNoise")
    n_mud.noise_type = "MULTIFRACTAL"
    n_mud.inputs["Scale"].default_value = 5.4
    n_mud.inputs["Detail"].default_value = 10.0
    nt.links.new(tc.outputs["Object"], n_mud.inputs["Vector"])

    n_moss = nt.nodes.new("ShaderNodeTexNoise")
    n_moss.noise_type = "FBM"
    n_moss.inputs["Scale"].default_value = 8.8
    n_moss.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], n_moss.inputs["Vector"])

    mud_ramp = nt.nodes.new("ShaderNodeValToRGB")
    mud_ramp.color_ramp.elements[0].position = 0.24
    mud_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#211B13")
    e1 = mud_ramp.color_ramp.elements.new(0.56)
    e1.color = hex_to_linear_rgba("#463928")
    mud_ramp.color_ramp.elements[2].position = 0.86
    mud_ramp.color_ramp.elements[2].color = hex_to_linear_rgba("#6A593E")
    nt.links.new(n_mud.outputs["Fac"], mud_ramp.inputs["Fac"])

    moss_ramp = nt.nodes.new("ShaderNodeValToRGB")
    moss_ramp.color_ramp.elements[0].position = 0.25
    moss_ramp.color_ramp.elements[0].color = hex_to_linear_rgba("#223D1E")
    moss_ramp.color_ramp.elements[1].position = 0.78
    moss_ramp.color_ramp.elements[1].color = hex_to_linear_rgba("#52763A")
    nt.links.new(n_moss.outputs["Fac"], moss_ramp.inputs["Fac"])

    h_mask = nt.nodes.new("ShaderNodeMapRange")
    h_mask.clamp = True
    h_mask.inputs["From Min"].default_value = 0.165
    h_mask.inputs["From Max"].default_value = 0.245
    h_mask.inputs["To Min"].default_value = 0.0
    h_mask.inputs["To Max"].default_value = 0.85
    nt.links.new(sep.outputs["Z"], h_mask.inputs["Value"])

    moss_fac = nt.nodes.new("ShaderNodeMath")
    moss_fac.operation = "MULTIPLY"
    moss_fac.use_clamp = True
    nt.links.new(h_mask.outputs["Result"], moss_fac.inputs[0])
    nt.links.new(n_moss.outputs["Fac"], moss_fac.inputs[1])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    nt.links.new(mud_ramp.outputs["Color"], mix_col.inputs["A"])
    nt.links.new(moss_ramp.outputs["Color"], mix_col.inputs["B"])
    nt.links.new(moss_fac.outputs["Value"], mix_col.inputs["Factor"])

    final_col = _add_ao_and_pointiness_mix(
        nt,
        mix_col.outputs["Result"],
        cavity_hex="#15120D",
        edge_hex="#7A704E",
        ao_distance=0.28,
        ao_strength=0.46,
        edge_strength=0.16,
    )
    nt.links.new(final_col, bsdf.inputs["Base Color"])

    wet_rough = nt.nodes.new("ShaderNodeMapRange")
    wet_rough.clamp = True
    wet_rough.inputs["From Min"].default_value = 0.115
    wet_rough.inputs["From Max"].default_value = 0.235
    wet_rough.inputs["To Min"].default_value = 0.20
    wet_rough.inputs["To Max"].default_value = 0.80
    nt.links.new(sep.outputs["Z"], wet_rough.inputs["Value"])
    nt.links.new(wet_rough.outputs["Result"], bsdf.inputs["Roughness"])

    _wire_bump(nt, bsdf, n_mud.outputs["Fac"], strength=0.45, distance=0.015)
    return mat


def _sculpt_devonian_shoreline(mat: bpy.types.Material) -> bpy.types.Object:
    """Sculpt dramatic Devonian mudbank embankment sloping smoothly into shallow marsh bay."""
    rings = 30
    segs = 80
    radius = 1.44
    bm = bmesh.new()

    def shore_z(x: float, y: float, rn: float) -> float:
        forest_bank = 0.125 * math.exp(-((x + 0.56) ** 2 + (y - 0.24) ** 2) / 0.72)
        center_ramp = 0.068 * math.exp(-((x + 0.08) ** 2 + (y + 0.16) ** 2) / 0.52)
        arthropod_knoll = 0.056 * math.exp(-((x - 0.64) ** 2 + (y + 0.44) ** 2) / 0.26)
        bay_dip = -0.075 * math.exp(-((x - 0.70) ** 2 + (y - 0.48) ** 2) / 0.44)
        mud_var = 0.018 * math.sin(x * 4.2 + y * 3.1) + 0.010 * math.cos((x - y) * 7.2)
        shore_slope = -0.095 * (max(0.0, rn - 0.52) / 0.48) ** 1.4
        z = 0.155 + (1.0 - 0.50 * rn ** 2.4) * (forest_bank + center_ramp + arthropod_knoll + mud_var) + bay_dip + shore_slope
        return max(0.075, z)

    center_top = bm.verts.new(Vector((0.0, 0.0, shore_z(0.0, 0.0, 0.0))))
    top_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(1, rings + 1):
        rn = ri / float(rings)
        row = []
        for s in range(segs):
            ang = (2.0 * math.pi * s) / segs
            rim_mod = (
                1.0
                + 0.052 * math.sin(ang * 3.0 - 0.6)
                + 0.034 * math.cos(ang * 5.0 + 1.1)
                + 0.018 * math.sin(ang * 8.0 + 0.3)
            )
            r = radius * rn * rim_mod
            x = math.cos(ang) * r
            y = math.sin(ang) * r
            row.append(bm.verts.new(Vector((x, y, shore_z(x, y, rn)))))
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
    ledge_m, bottom_ring = [], []
    for v in outer_top:
        ledge_m.append(bm.verts.new(Vector((v.co.x * 1.01, v.co.y * 1.01, max(0.03, v.co.z * 0.52)))))
        bottom_ring.append(bm.verts.new(Vector((v.co.x * 0.94, v.co.y * 0.94, 0.0))))

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((outer_top[s], ledge_m[s], ledge_m[sn], outer_top[sn]))
        bm.faces.new((ledge_m[s], bottom_ring[s], bottom_ring[sn], ledge_m[sn]))

    center_bot = bm.verts.new(Vector((0.0, 0.0, 0.0)))
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_bot, bottom_ring[sn], bottom_ring[s]))

    obj = make_bmesh_obj("habitat_ground", bm, mat=mat, smooth_angle_deg=44.0)
    apply_all_transforms(obj)
    return obj


def _make_dark_mouth_material(name: str) -> bpy.types.Material:
    """Wet deep fleshy burgundy-charcoal oral cavity material for predator jaws."""
    mat, nt, bsdf, _out = _new_material_tree(name)
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#1E0E0E")
    bsdf.inputs["Roughness"].default_value = 0.24
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Coat Weight"].default_value = 0.80
    bsdf.inputs["Coat Roughness"].default_value = 0.14
    return mat


def _build_tiktaalik(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build museum-realistic *Tiktaalik roseae* (`specimen_main`): low-slung crocodilian river predator.

    Uses Voxel Remesh muscle fusion across broad flat skull, brow crests, operculum gill plates,
    heavy torso, and stout muscular pectoral lobe-fin arms; Boolean-carves recessed eye sockets
    & nostrils; attaches wide 10-ray splayed pectoral fin fans, pelvic lobe-fins, and diphycercal tail.
    """
    mat_scales = make_pbr_river_predator_scale_material("Tiktaalik_RiverCamoScales", scale=38.0)
    mat_fin = make_pbr_river_predator_scale_material("Tiktaalik_WebFinScales", scale=48.0)
    mat_eye = make_pbr_glossy_eye_material(
        "Tiktaalik_PredatorAmberEye",
        iris_hex="#141108",
        rim_hex="#B48C2C",
        roughness=0.05,
    )
    mat_teeth = make_pbr_fossil_bone_material(
        "Tiktaalik_ConicalTeeth",
        ivory_hex="#C4B696",
        weathered_hex="#86785C",
        crevice_hex="#2B241A",
    )

    # ------------------------------------------------------------------
    # PHASE A: Organic muscular core parts to be Voxel-Fused into 1 seamless living body!
    # Low-slung crocodile/alligator-gar stance (~13 deg rise toward propped broad chest, belly hugging mud)
    # ------------------------------------------------------------------
    fuse_parts: list[bpy.types.Object] = []

    # 1. Heavy, dorsoventrally flattened tetrapodomorph trunk & sinuous resting tail (+Y tail -> -Y snout)
    body_pts = [
        (0.16, 0.72, 0.036),   # tail tip curving naturally in shallow water
        (0.11, 0.56, 0.044),   # caudal peduncle
        (0.05, 0.39, 0.058),   # posterior trunk
        (0.01, 0.22, 0.072),   # pelvic hip region
        (-0.01, 0.05, 0.090),  # broad mid-belly hugging mud
        (0.00, -0.11, 0.110),  # heavy muscular pectoral shoulder girdle
        (0.00, -0.24, 0.122),  # distinct flexible tetrapodomorph neck constriction
        (0.00, -0.35, 0.132),  # rear cranial table & cheek flare
        (0.00, -0.47, 0.126),  # broad flat crocodile-like interorbital skull
        (0.00, -0.59, 0.112),  # wide parabolic snout
        (0.00, -0.69, 0.098),  # tapered rounded rostrum
        (0.00, -0.75, 0.090),  # snout tip
    ]
    rx_l = [0.018, 0.044, 0.078, 0.114, 0.142, 0.156, 0.112, 0.146, 0.138, 0.112, 0.076, 0.036]
    rzt_l = [0.036, 0.050, 0.064, 0.078, 0.090, 0.096, 0.068, 0.068, 0.056, 0.038, 0.024, 0.014]
    rzb_l = [0.028, 0.036, 0.046, 0.054, 0.058, 0.064, 0.050, 0.048, 0.038, 0.028, 0.018, 0.011]

    def tiktaalik_anatomical_profile(t: float, theta: float) -> tuple[float, float]:
        st = math.sin(theta)
        ct = math.cos(theta)
        # Flat mud-hugging ventral belly
        mz = 0.68 if st < -0.20 else 1.0
        mx = 1.0
        # Broad flat dorsal table with subtle vertebral ridge along trunk
        if 0.16 < t < 0.65 and st > 0.78:
            mz += 0.10 * ((st - 0.78) / 0.22)
        # Flaring bony gill-operculum cheeks behind skull
        if 0.62 <= t <= 0.76 and abs(ct) > 0.42:
            mx += 0.12 * math.sin(((t - 0.62) / 0.14) * math.pi)
        # Crocodilian raised cranial brow table & deep lateral jawline groove
        if t > 0.72:
            if st > 0.55 and abs(ct) < 0.35:
                mz -= 0.12  # concave interorbital skull valley between eyes!
            if abs(st + 0.14) < 0.16 and abs(ct) > 0.68:
                mx -= 0.10  # recessed jawline seam!
        return (mx, mz)

    fuse_parts.append(
        loft_anatomical_tube(
            "tik_core_body",
            points=body_pts,
            radii_x=rx_l,
            radii_z_top=rzt_l,
            radii_z_bot=rzb_l,
            segs=32,
            profile_fn=tiktaalik_anatomical_profile,
            subsurf_levels=1,
            mat=mat_scales,
        )
    )

    # 2. Sculpted supraorbital bony brow ridges, flaring cheek-jaw ridges & operculum gill flaps (fused!)
    for side in (-1.0, 1.0):
        # Prominent crocodilian bony brow ridge arching around recessed eye socket
        brow_pts = [
            (side * 0.050, -0.37, 0.180),
            (side * 0.064, -0.43, 0.194),
            (side * 0.062, -0.49, 0.190),
            (side * 0.048, -0.54, 0.168),
        ]
        fuse_parts.append(
            loft_anatomical_tube(
                f"tik_brow_{'r' if side > 0 else 'l'}",
                points=brow_pts,
                radii_x=[0.024, 0.028, 0.025, 0.018],
                radii_z_top=[0.018, 0.024, 0.020, 0.013],
                segs=12,
                mat=mat_scales,
            )
        )
        # Muscular cheek / jaw adductor bulge & beveled operculum ridge behind skull
        cheek_pts = [
            (side * 0.108, -0.26, 0.130),
            (side * 0.136, -0.34, 0.126),
            (side * 0.130, -0.44, 0.118),
            (side * 0.104, -0.56, 0.106),
        ]
        fuse_parts.append(
            loft_anatomical_tube(
                f"tik_cheek_{'r' if side > 0 else 'l'}",
                points=cheek_pts,
                radii_x=[0.026, 0.034, 0.028, 0.018],
                radii_z_top=[0.038, 0.036, 0.026, 0.016],
                segs=12,
                mat=mat_scales,
            )
        )
        # Distinct lower mandible rim framing the recessed jaw groove
        mand_pts = [
            (side * 0.116, -0.35, 0.094),
            (side * 0.106, -0.48, 0.090),
            (side * 0.074, -0.62, 0.084),
            (side * 0.026, -0.72, 0.080),
        ]
        fuse_parts.append(
            loft_anatomical_tube(
                f"tik_mandible_{'r' if side > 0 else 'l'}",
                points=mand_pts,
                radii_x=[0.022, 0.020, 0.018, 0.014],
                radii_z_top=[0.016, 0.014, 0.012, 0.010],
                segs=10,
                mat=mat_scales,
            )
        )

        # 3. STOUT, MUSCULAR, LOW-SLUNG FLESHY PECTORAL FIN-LOBES (NO skinny toy stilts!)
        # Broad muscular shoulder -> thick angled humerus/forearm lobe -> wide flat wrist pressing mud!
        lobe_pts = [
            (side * 0.118, -0.10, 0.116),  # massive fleshy shoulder socket fused into torso
            (side * 0.195, -0.13, 0.086),  # thick scaly muscular humerus lobe
            (side * 0.258, -0.18, 0.052),  # bent muscular elbow-wrist hinge
            (side * 0.296, -0.25, 0.026),  # broad flattened wrist base pressing mudbank!
            (side * 0.312, -0.32, 0.018),  # fleshy fin palm rooting the ray fan
        ]
        fuse_parts.append(
            loft_anatomical_tube(
                f"tik_pec_lobe_{'r' if side > 0 else 'l'}",
                points=lobe_pts,
                radii_x=[0.076, 0.068, 0.062, 0.066, 0.056],
                radii_z_top=[0.060, 0.050, 0.040, 0.024, 0.014],
                radii_z_bot=[0.052, 0.044, 0.036, 0.020, 0.012],
                segs=16,
                mat=mat_scales,
            )
        )

        # Fleshy rear pelvic lobe-fin bases fused smoothly into hips
        pelv_pts = [
            (side * 0.095, 0.20, 0.068),
            (side * 0.168, 0.24, 0.048),
            (side * 0.228, 0.30, 0.026),
        ]
        fuse_parts.append(
            loft_anatomical_tube(
                f"tik_pelvic_lobe_{'r' if side > 0 else 'l'}",
                points=pelv_pts,
                radii_x=[0.044, 0.038, 0.030],
                radii_z_top=[0.030, 0.022, 0.013],
                segs=12,
                mat=mat_scales,
            )
        )

    # Subtle sculpted dorsal osteoderm scale ridge running down the spine
    dorsal_scutes = [
        (0.06, 0.42, 0.118),
        (0.02, 0.24, 0.146),
        (-0.005, 0.06, 0.178),
        (0.0, -0.10, 0.202),
        (0.0, -0.22, 0.188),
    ]
    fuse_parts.append(
        loft_anatomical_tube(
            "tik_dorsal_crest",
            points=dorsal_scutes,
            radii_x=[0.018, 0.024, 0.028, 0.026, 0.018],
            radii_z_top=[0.014, 0.018, 0.020, 0.018, 0.012],
            segs=10,
            mat=mat_scales,
        )
    )

    # VOXEL REMESH FUSION -> Single seamless biological musculature + organic skin micro-relief!
    body_fused = voxel_fuse_and_sculpt(
        fuse_parts,
        name="tiktaalik_fused_body",
        voxel_size=0.0050,
        smooth_iters=3,
        smooth_factor=0.52,
        displace_strength=0.0022,
        displace_scale=0.042,
        target_tris=12500,
        mat=mat_scales,
    )

    # BOOLEAN-CARVE REAL RECESSED EYE ORBITS & NOSTRIL PITS INTO THE BONY SKULL!
    cutters: list[bpy.types.Object] = []
    for side in (-1.0, 1.0):
        # Deep oval orbital cavity recessed under the brow ridge
        cutters.append(
            make_eyeball(
                f"tik_cut_orbit_{'r' if side > 0 else 'l'}",
                center=(side * 0.064, -0.452, 0.175),
                radius=0.024,
                scale_xyz=(0.95, 1.25, 0.88),
                rot_deg=(6.0, side * -18.0, side * 12.0),
            )
        )
        # Recessed anterior naris (nostril pit) near front snout edge
        cutters.append(
            make_eyeball(
                f"tik_cut_nostril_{'r' if side > 0 else 'l'}",
                center=(side * 0.036, -0.665, 0.118),
                radius=0.0095,
                scale_xyz=(0.9, 1.4, 0.75),
            )
        )
    boolean_carve_cavities(body_fused, cutters, smooth_iters=1)

    # ------------------------------------------------------------------
    # PHASE B: Crisp Non-Fused Anatomical Fin Fans, Deep-Set Eyes & Subtle Teeth
    # ------------------------------------------------------------------
    detail_parts: list[bpy.types.Object] = [body_fused]

    for side in (-1.0, 1.0):
        # Glossy dark-amber predator eye nestled DEEP inside the carved bony orbit (ZERO googly-eye look!)
        detail_parts.append(
            make_eyeball(
                f"tik_eye_{'r' if side > 0 else 'l'}",
                center=(side * 0.063, -0.456, 0.175),
                radius=0.0175,
                scale_xyz=(0.94, 1.08, 0.90),
                mat=mat_eye,
            )
        )

        # Broad flat 10-ray webbed pectoral fin fan splaying outward & forward from the fleshy wrist!
        w_base = Vector((side * 0.296, -0.26, 0.022))
        r_pts = [
            w_base + Vector((-side * 0.044, 0.055, 0.008)),
            w_base + Vector((-side * 0.014, 0.012, 0.010)),
            w_base + Vector((side * 0.020, -0.026, 0.008)),
            w_base + Vector((side * 0.046, -0.055, 0.006)),
        ]
        t_pts = [
            w_base + Vector((-side * 0.042, 0.010, -0.007)),
            w_base + Vector((side * 0.030, -0.142, -0.009)),
            w_base + Vector((side * 0.118, -0.138, -0.008)),
            w_base + Vector((side * 0.155, -0.062, -0.006)),
        ]
        detail_parts.append(
            make_sculpted_fin_blade(
                f"tik_pec_fan_{'r' if side > 0 else 'l'}",
                root_pts=r_pts,
                tip_pts=t_pts,
                thickness_root=0.022,
                thickness_tip=0.0055,
                span_steps=5,
                ray_ridges=10,
                ray_amp=0.0042,
                mat=mat_fin,
            )
        )

        # Sculpted rear pelvic fin web trailing behind fleshy pelvic lobe
        p_base = Vector((side * 0.215, 0.29, 0.026))
        detail_parts.append(
            make_sculpted_fin_blade(
                f"tik_pelvic_fan_{'r' if side > 0 else 'l'}",
                root_pts=[
                    p_base + Vector((-side * 0.025, -0.032, 0.005)),
                    p_base + Vector((0.0, 0.0, 0.006)),
                    p_base + Vector((side * 0.024, 0.034, 0.004)),
                ],
                tip_pts=[
                    p_base + Vector((side * 0.035, 0.015, -0.005)),
                    p_base + Vector((side * 0.088, 0.078, -0.006)),
                    p_base + Vector((side * 0.052, 0.118, -0.005)),
                ],
                thickness_root=0.014,
                thickness_tip=0.004,
                span_steps=4,
                ray_ridges=6,
                ray_amp=0.003,
                mat=mat_fin,
            )
        )

        # Subtle small sharp conical labyrinthodont jaw teeth peeking along the carved mouth seam
        for ti, (tx, ty, tz) in enumerate(
            [
                (0.056, -0.66, 0.086),
                (0.080, -0.60, 0.089),
                (0.098, -0.53, 0.093),
                (0.110, -0.46, 0.096),
                (0.116, -0.39, 0.098),
            ]
        ):
            detail_parts.append(
                loft_anatomical_tube(
                    f"tik_tooth_{'r' if side > 0 else 'l'}_{ti}",
                    points=[
                        (side * tx, ty, tz + 0.006),
                        (side * (tx + 0.002), ty, tz - 0.006),
                    ],
                    radii_x=[0.0042, 0.0012],
                    radii_z_top=[0.0042, 0.0012],
                    segs=6,
                    mat=mat_teeth,
                )
            )

    # Broad diphycercal sarcopterygian tail fin (BOTH upper dorsal & lower ventral rayed lobes!)
    t_root_u = [
        (0.055, 0.42, 0.086),
        (0.095, 0.54, 0.072),
        (0.140, 0.66, 0.054),
        (0.185, 0.77, 0.044),
    ]
    t_tip_u = [
        (0.062, 0.44, 0.155),
        (0.118, 0.58, 0.178),
        (0.180, 0.72, 0.162),
        (0.245, 0.85, 0.094),
    ]
    detail_parts.append(
        make_sculpted_fin_blade(
            "tik_tail_dorsal_lobe",
            root_pts=t_root_u,
            tip_pts=t_tip_u,
            thickness_root=0.016,
            thickness_tip=0.0045,
            span_steps=5,
            ray_ridges=12,
            ray_amp=0.0038,
            mat=mat_fin,
        )
    )
    t_root_l = [
        (0.085, 0.50, 0.032),
        (0.130, 0.62, 0.026),
        (0.178, 0.74, 0.026),
    ]
    t_tip_l = [
        (0.100, 0.54, -0.012),
        (0.158, 0.68, -0.016),
        (0.232, 0.83, 0.014),
    ]
    detail_parts.append(
        make_sculpted_fin_blade(
            "tik_tail_ventral_lobe",
            root_pts=t_root_l,
            tip_pts=t_tip_l,
            thickness_root=0.012,
            thickness_tip=0.004,
            span_steps=4,
            ray_ridges=8,
            ray_amp=0.003,
            mat=mat_fin,
        )
    )

    tik = join_mesh_objects(detail_parts, name="specimen_main", mat=None)
    # Low-slung realistic length (~1.30m) & grounded height (~0.34m) hugging the Devonian mudbank!
    place_object_xy(
        tik,
        max_width=1.30,
        position=(TIKTAALIK_XY[0], TIKTAALIK_XY[1], 0.20),
        rot_deg=(0.0, 0.0, -20.0),
    )
    raycast_ground_object(tik, ground_obj, sink=0.010, foot_band_height=0.038)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=tik,
            asset_key="specimen_main_tiktaalik",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="tiktaalik-v3-voxel-realism",
        )
    return tik


def _build_archaeopteris_forest(
    ground_obj: bpy.types.Object,
    bake_pbr: bool,
    force_rebake: bool,
) -> bpy.types.Object:
    """Build organic *Archaeopteris* ancient forest cluster with gently leaning curved trunks."""
    mat_bark = make_pbr_mossy_bark_material(
        "Devonian_ArchaeopterisBark",
        bark_hex="#3D2B1D",
        bark_hi_hex="#694E36",
        moss_hex="#34562B",
        moss_hi_hex="#5E8544",
        moss_amount=0.46,
        scale=10.0,
    )
    mat_frond = make_pbr_fern_foliage_material(
        "Devonian_ArchaeopterisFronds",
        dark_hex="#183A1E",
        base_hex="#2F6632",
        tip_hex="#6EA84B",
    )

    parts: list[bpy.types.Object] = []

    def add_tree(
        base_xy: tuple[float, float],
        lean_xy: tuple[float, float],
        height: float,
        base_r: float,
        seed: float,
        is_main: bool,
    ) -> None:
        bx, by = base_xy
        lx, ly = lean_xy
        t_pts = [
            (bx, by, 0.0),
            (bx + lx * 0.22 + 0.025 * math.sin(seed), by + ly * 0.22, height * 0.28),
            (bx + lx * 0.56 - 0.020 * math.cos(seed), by + ly * 0.56, height * 0.62),
            (bx + lx * 0.88, by + ly * 0.88, height * 0.90),
            (bx + lx, by + ly, height),
        ]
        parts.append(
            loft_anatomical_tube(
                f"arch_trunk_{int(seed * 10)}",
                points=t_pts,
                radii_x=[base_r * 1.25, base_r * 0.80, base_r * 0.58, base_r * 0.34, base_r * 0.14],
                radii_z_top=[base_r * 1.22, base_r * 0.78, base_r * 0.56, base_r * 0.32, base_r * 0.13],
                segs=14,
                profile_fn=lambda t, th, sv=seed: (
                    1.0 + 0.11 * math.sin(th * 6.0 + t * 4.0 + sv),
                    1.0 + 0.11 * math.cos(th * 6.0 - t * 3.0 + sv),
                ),
                mat=mat_bark,
                smooth_angle_deg=42.0,
            )
        )

        n_roots = 6 if is_main else 4
        for ri in range(n_roots):
            ang = (2.0 * math.pi * ri) / n_roots + seed * 0.5
            ca, sa = math.cos(ang), math.sin(ang)
            r_pts = [
                (bx + ca * base_r * 0.55, by + sa * base_r * 0.55, height * 0.19),
                (bx + ca * base_r * 1.55, by + sa * base_r * 1.55, height * 0.075),
                (bx + ca * base_r * 2.45, by + sa * base_r * 2.45, 0.015),
                (bx + ca * base_r * 2.95, by + sa * base_r * 2.95, -0.025),
            ]
            parts.append(
                loft_anatomical_tube(
                    f"arch_root_{int(seed * 10)}_{ri}",
                    points=r_pts,
                    radii_x=[base_r * 0.36, base_r * 0.28, base_r * 0.18, base_r * 0.09],
                    radii_z_top=[base_r * 0.44, base_r * 0.32, base_r * 0.18, base_r * 0.08],
                    segs=8,
                    mat=mat_bark,
                )
            )

        tiers = [0.56, 0.72, 0.86, 0.97] if is_main else [0.64, 0.82, 0.96]
        for ti, tz_norm in enumerate(tiers):
            z_lvl = height * tz_norm
            cx = bx + lx * tz_norm
            cy = by + ly * tz_norm
            n_boughs = 6 if (is_main and ti < 3) else 5
            for bi in range(n_boughs):
                yaw = (360.0 * bi) / n_boughs + ti * 33.0 + seed * 19.0
                yr = math.radians(yaw)
                b_len = height * (0.28 - 0.045 * ti) * (0.90 + 0.18 * math.sin(bi * 2.1 + seed))
                limb_start = Vector((cx, cy, z_lvl))
                limb_mid = limb_start + Vector((math.cos(yr) * b_len * 0.55, math.sin(yr) * b_len * 0.55, 0.04))
                limb_end = limb_start + Vector((math.cos(yr) * b_len, math.sin(yr) * b_len, 0.055))
                if b_len > 0.12:
                    parts.append(
                        loft_anatomical_tube(
                            f"arch_bough_{int(seed * 10)}_{ti}_{bi}",
                            points=[limb_start, limb_mid, limb_end],
                            radii_x=[base_r * 0.25, base_r * 0.15, base_r * 0.07],
                            radii_z_top=[base_r * 0.25, base_r * 0.15, base_r * 0.07],
                            segs=7,
                            mat=mat_bark,
                        )
                    )
                for sub_ang, f_scale in ((-18.0, 0.92), (16.0, 1.0)):
                    parts.append(
                        make_fern_frond_spray(
                            f"arch_frond_{int(seed * 10)}_{ti}_{bi}_{int(sub_ang)}",
                            origin=limb_mid.lerp(limb_end, 0.55),
                            direction_yaw_deg=yaw + sub_ang,
                            pitch_deg=18.0 + 10.0 * (ti / float(len(tiers))),
                            length=0.26 * f_scale * (1.0 - 0.12 * ti),
                            max_width=0.095 * (1.0 - 0.10 * ti),
                            pinnae_pairs=7,
                            arch_drop=0.055,
                            mat=mat_frond,
                        )
                    )

    add_tree((0.0, 0.0), (0.04, -0.02), height=1.24, base_r=0.090, seed=1.3, is_main=True)
    add_tree((-0.25, 0.14), (-0.09, -0.03), height=0.86, base_r=0.058, seed=2.7, is_main=False)
    add_tree((0.21, 0.18), (0.08, 0.05), height=0.70, base_r=0.048, seed=4.1, is_main=False)

    for fi in range(7):
        ang = fi * 51.0 + 15.0
        rad = 0.18 + 0.06 * (fi % 2)
        parts.append(
            make_fern_frond_spray(
                f"arch_under_fern_{fi}",
                origin=(math.cos(math.radians(ang)) * rad, math.sin(math.radians(ang)) * rad, 0.03),
                direction_yaw_deg=ang,
                pitch_deg=34.0,
                length=0.22,
                max_width=0.08,
                pinnae_pairs=6,
                arch_drop=0.05,
                mat=mat_frond,
            )
        )

    forest = join_mesh_objects(parts, name="hotspot_archaeopteris_forest", mat=None)
    place_object_xy(
        forest,
        target_height=1.32,
        max_width=0.98,
        position=(FOREST_XY[0], FOREST_XY[1], 0.18),
        rot_deg=(0.0, 0.0, 20.0),
    )
    raycast_ground_object(forest, ground_obj, sink=0.026)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=forest,
            asset_key="hotspot_archaeopteris_forest",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="archaeopteris-forest-v2-organic-lean",
        )
    return forest


def _build_arthropods(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build *Arthropleura* segmented giant millipede crawling over a moss-covered rotting log."""
    mat_log = make_pbr_mossy_bark_material(
        "Devonian_RottingLog",
        bark_hex="#352317",
        bark_hi_hex="#5A3F2B",
        moss_hex="#355B2D",
        moss_hi_hex="#689248",
        moss_amount=0.62,
        scale=12.0,
    )
    mat_chitin = make_pbr_chitin_material(
        "Arthropleura_MahoganyChitin",
        base_hex="#5B2415",
        amber_hex="#9A4A28",
        dark_hex="#200B06",
        scale=20.0,
        roughness_range=(0.18, 0.40),
        metallic=0.12,
        coat_weight=0.76,
        bump_strength=0.30,
    )

    parts: list[bpy.types.Object] = []
    log = make_organic_log(
        "arthropod_fallen_log",
        length=0.58,
        radius_a=0.068,
        radius_b=0.054,
        center=(0.0, 0.0, 0.056),
        rot_deg=(88.0, 4.0, 72.0),
        seed=54.0,
        segs=16,
        rings=12,
        mat=mat_log,
    )
    parts.append(log)

    n_segs = 16
    seg_centers: list[Vector] = []
    for i in range(n_segs):
        t = i / float(n_segs - 1)
        lx = -0.21 + t * 0.42
        ly = 0.028 * math.sin(t * math.pi * 1.65)
        lz = 0.118 + 0.012 * math.sin(t * math.pi)
        seg_centers.append(Vector((lx, ly, lz)))

    for i in range(n_segs):
        t = i / float(n_segs - 1)
        c = seg_centers[i]
        tan = (seg_centers[min(n_segs - 1, i + 1)] - seg_centers[max(0, i - 1)]).normalized()
        yaw = math.atan2(tan.y, tan.x)
        env = math.sin(max(0.08, min(0.92, t)) * math.pi) ** 0.35
        w_half = 0.054 * env
        h_plate = 0.024 * env
        l_seg = 0.032

        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
        for v in bm.verts:
            px, py, pz = v.co.x, v.co.y, v.co.z
            arch_z = math.cos(py * math.pi * 0.88) * h_plate
            flange = 1.0 + 0.18 * max(0.0, abs(py) - 0.25)
            v.co.x = px * l_seg
            v.co.y = py * (2.0 * w_half) * flange
            v.co.z = (pz + 0.2) * h_plate * 0.65 + arch_z * 0.55

        rot_m = Euler((0.0, math.radians(-8.0), yaw), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ rot_m, verts=bm.verts)
        plate = make_bmesh_obj(f"arth_tergite_{i}", bm, mat=mat_chitin, smooth_angle_deg=36.0)
        add_bevel_and_weighted_normals(plate, width=0.0025, segments=2, angle_deg=36.0)
        parts.append(plate)

        if 1 <= i <= n_segs - 2:
            right = Vector((-math.sin(yaw), math.cos(yaw), 0.0))
            for side in (-1.0, 1.0):
                leg_pts = [
                    c + right * (side * w_half * 0.72) + Vector((0.0, 0.0, -0.006)),
                    c + right * (side * (w_half * 1.15)) + Vector((0.0, 0.0, -0.018)),
                    c + right * (side * (w_half * 1.24)) + Vector((0.0, 0.0, -0.042)),
                ]
                parts.append(
                    loft_anatomical_tube(
                        f"arth_leg_{i}_{'r' if side > 0 else 'l'}",
                        points=leg_pts,
                        radii_x=[0.0042, 0.0032, 0.0018],
                        radii_z_top=[0.0042, 0.0032, 0.0018],
                        segs=6,
                        mat=mat_chitin,
                    )
                )

    head_c = seg_centers[-1]
    for side in (-1.0, 1.0):
        ant_pts = [
            head_c + Vector((0.012, side * 0.016, 0.002)),
            head_c + Vector((0.052, side * 0.042, 0.010)),
            head_c + Vector((0.088, side * 0.058, -0.004)),
        ]
        parts.append(
            loft_anatomical_tube(
                f"arth_ant_{'r' if side > 0 else 'l'}",
                points=ant_pts,
                radii_x=[0.004, 0.0028, 0.0014],
                radii_z_top=[0.004, 0.0028, 0.0014],
                segs=6,
                mat=mat_chitin,
            )
        )

    arth = join_mesh_objects(parts, name="hotspot_arthropods", mat=None)
    place_object_xy(
        arth,
        max_width=0.60,
        position=(ARTHROPODS_XY[0], ARTHROPODS_XY[1], 0.18),
        rot_deg=(0.0, 0.0, -34.0),
    )
    raycast_ground_object(arth, ground_obj, sink=0.014)

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=arth,
            asset_key="hotspot_arthropods",
            resolution=512,
            samples=24,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="arthropleura-log-v2",
        )
    return arth


def _build_dunkleosteus(bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Build museum-realistic *Dunkleosteus terrelli* (`hotspot_dunkleosteus`, 0 pedestal stick!).

    Combines a heavy muscular shark-like dark gunmetal torso (`voxel_fuse_and_sculpt`) with an
    interlocking multi-plate beveled dermal bone armor mosaic (`make_angular_armor_plate`),
    recessed armored sclerotic eye rings, dark oral cavity, and razor-edged interlocking bony
    gnathal guillotine shear blades (`make_serrated_gnathal_blade`).
    """
    mat_armor = make_pbr_placoderm_armor_material("Dunk_InterlockingArmor")
    mat_body = make_pbr_wet_marine_material(
        "Dunk_DarkSharkSlate",
        dorsal_hex="#142026",
        flank_hex="#2B424D",
        belly_hex="#738A91",
        groove_hex="#0B1318",
        scale=16.0,
        roughness_range=(0.14, 0.32),
        metallic=0.14,
        coat_weight=0.92,
        bump_strength=0.28,
    )
    mat_blades = make_pbr_fossil_bone_material(
        "Dunk_GnathalShearBlades",
        ivory_hex="#B5A78A",
        weathered_hex="#73664E",
        crevice_hex="#262018",
    )
    mat_mouth = _make_dark_mouth_material("Dunk_DarkMouthCavity")
    mat_eye = make_pbr_glossy_eye_material(
        "Dunk_DeepPredatorEye",
        iris_hex="#0F0B07",
        rim_hex="#B2842A",
        roughness=0.05,
    )

    # ------------------------------------------------------------------
    # PHASE A: Heavy, Deep-Chested Muscular Shark-Like Trunk + Swept Fin Roots (Voxel-Fused!)
    # Eliminates any skinny cylinder-behind-helmet seam!
    # ------------------------------------------------------------------
    trunk_fuse: list[bpy.types.Object] = []

    # Thick muscular body (tail +Y -> armored chest/skull core -Y)
    torso_pts = [
        (0.11, 0.56, 0.048),   # powerful caudal peduncle sweeping slightly right
        (0.06, 0.40, 0.052),   # rear muscular flank
        (0.02, 0.22, 0.060),   # thick mid-trunk
        (0.00, 0.04, 0.066),   # heavy deep thoracic trunk matching armor girth!
        (0.00, -0.14, 0.068),  # massive shoulder musculature beneath thoracic shield
        (0.00, -0.28, 0.064),  # head/gill core
        (0.00, -0.38, 0.052),  # inner cranial palate behind mouth
    ]
    trunk_fuse.append(
        loft_anatomical_tube(
            "dunk_muscular_trunk",
            points=torso_pts,
            radii_x=[0.026, 0.058, 0.096, 0.130, 0.144, 0.128, 0.095],
            radii_z_top=[0.042, 0.076, 0.116, 0.148, 0.156, 0.134, 0.096],
            radii_z_bot=[0.036, 0.062, 0.096, 0.122, 0.128, 0.112, 0.070],
            segs=24,
            profile_fn=lambda t, th: (
                1.0 + 0.08 * math.sin(t * math.pi) * (abs(math.cos(th)) ** 1.4),
                1.0 + (0.08 if math.sin(th) > 0.72 else 0.0),
            ),
            subsurf_levels=1,
            mat=mat_body,
        )
    )

    # Thick muscular pectoral fin roots & lateral shark keel fused organically into trunk
    for side in (-1.0, 1.0):
        trunk_fuse.append(
            loft_anatomical_tube(
                f"dunk_pec_root_{'r' if side > 0 else 'l'}",
                points=[
                    (side * 0.115, -0.06, -0.006),
                    (side * 0.175, -0.01, -0.028),
                    (side * 0.225, 0.05, -0.044),
                ],
                radii_x=[0.042, 0.034, 0.020],
                radii_z_top=[0.024, 0.018, 0.010],
                segs=10,
                mat=mat_body,
            )
        )

    body_fused = voxel_fuse_and_sculpt(
        trunk_fuse,
        name="dunk_fused_body",
        voxel_size=0.0060,
        smooth_iters=3,
        smooth_factor=0.50,
        displace_strength=0.0018,
        displace_scale=0.060,
        target_tris=9500,
        mat=mat_body,
    )

    # ------------------------------------------------------------------
    # PHASE B: Authentic Multi-Plate Beveled Prehistoric Dermal Bone Armor Mosaic!
    # ------------------------------------------------------------------
    parts: list[bpy.types.Object] = [body_fused]

    # 1. Vaulted Cranial Shield Core (fissured bony skull roof tapering to blunt predatory snout)
    cran_pts = [
        (0.0, -0.22, 0.092),
        (0.0, -0.32, 0.114),
        (0.0, -0.44, 0.110),
        (0.0, -0.54, 0.092),
        (0.0, -0.60, 0.068),
    ]
    cran_core = loft_anatomical_tube(
        "dunk_cranial_core",
        points=cran_pts,
        radii_x=[0.146, 0.144, 0.124, 0.092, 0.052],
        radii_z_top=[0.120, 0.110, 0.088, 0.060, 0.034],
        radii_z_bot=[0.026, 0.022, 0.018, 0.015, 0.012],
        segs=20,
        profile_fn=lambda t, th: (
            1.0 + 0.08 * math.cos(th * 4.0) - (0.06 if (0.35 < t < 0.72 and 0.0 < math.sin(th) < 0.45) else 0.0),
            0.72 if math.sin(th) < -0.15 else (1.0 + 0.12 * math.sin(t * math.pi)),
        ),
        mat=mat_armor,
        smooth_angle_deg=34.0,
    )
    # Carve deep lateral eye orbits right into the bony skull shield!
    orbit_cutters = [
        make_eyeball(
            f"dunk_orbit_cut_{'r' if side > 0 else 'l'}",
            center=(side * 0.118, -0.430, 0.132),
            radius=0.038,
            scale_xyz=(0.95, 1.15, 1.02),
        )
        for side in (-1.0, 1.0)
    ]
    boolean_carve_cavities(cran_core, orbit_cutters, smooth_iters=1)
    add_bevel_and_weighted_normals(cran_core, width=0.004, segments=2, angle_deg=34.0)
    parts.append(cran_core)

    # 2. Overlapping Dorsal Median Armor Plate + Swept Thoracic Keel Spine (smooth diagonal overlap onto trunk!)
    parts.append(
        make_angular_armor_plate(
            "dunk_median_dorsal_plate",
            poly_xy=[
                (-0.085, -0.16),
                (0.085, -0.16),
                (0.118, -0.02),
                (0.072, 0.14),
                (0.0, 0.22),
                (-0.072, 0.14),
                (-0.118, -0.02),
            ],
            thickness=0.024,
            arch_x=0.065,
            arch_y=0.022,
            center=(0.0, -0.10, 0.220),
            rot_deg=(6.0, 0.0, 0.0),
            bevel_width=0.004,
            mat=mat_armor,
        )
    )
    # Swept Nuchal Cranial Roof Plate bridging cranium & thoracic collar with real suture step
    parts.append(
        make_angular_armor_plate(
            "dunk_nuchal_roof_plate",
            poly_xy=[
                (-0.095, -0.15),
                (0.095, -0.15),
                (0.120, 0.02),
                (0.085, 0.14),
                (-0.085, 0.14),
                (-0.120, 0.02),
            ],
            thickness=0.022,
            arch_x=0.055,
            arch_y=0.020,
            center=(0.0, -0.35, 0.214),
            rot_deg=(-12.0, 0.0, 0.0),
            bevel_width=0.0038,
            mat=mat_armor,
        )
    )

    # 3. Paired Side Armor Plates (Anterior-Dorsolateral Shoulder Plates, Cheek/Suborbital Plates, Supraorbital Brows!)
    for side in (-1.0, 1.0):
        # Heavy streamlined thoracic shoulder flank plate curving cleanly around the chest (zero jagged overhang!)
        parts.append(
            make_angular_armor_plate(
                f"dunk_shoulder_plate_{'r' if side > 0 else 'l'}",
                poly_xy=[
                    (-0.085, -0.10),
                    (0.085, -0.11),
                    (0.145, -0.02),
                    (0.105, 0.09),
                    (-0.065, 0.10),
                    (-0.105, 0.01),
                ],
                thickness=0.020,
                arch_x=0.026,
                arch_y=0.044,
                center=(side * 0.132, -0.13, 0.095),
                rot_deg=(0.0, side * 80.0, side * -6.0),
                bevel_width=0.004,
                mat=mat_armor,
            )
        )
        # Sleek cheek / suborbital armor plate hugging jaw adductor muscles cleanly
        parts.append(
            make_angular_armor_plate(
                f"dunk_cheek_plate_{'r' if side > 0 else 'l'}",
                poly_xy=[
                    (-0.065, -0.055),
                    (0.075, -0.048),
                    (0.092, 0.030),
                    (0.022, 0.064),
                    (-0.062, 0.042),
                ],
                thickness=0.018,
                arch_x=0.020,
                arch_y=0.028,
                center=(side * 0.122, -0.35, 0.082),
                rot_deg=(-6.0, side * 82.0, side * -12.0),
                bevel_width=0.0035,
                mat=mat_armor,
            )
        )
        # Heavy angular supraorbital armored brow crest overhanging recessed eye
        parts.append(
            loft_anatomical_tube(
                f"dunk_brow_crest_{'r' if side > 0 else 'l'}",
                points=[
                    (side * 0.118, -0.37, 0.168),
                    (side * 0.128, -0.43, 0.174),
                    (side * 0.108, -0.49, 0.154),
                ],
                radii_x=[0.024, 0.028, 0.020],
                radii_z_top=[0.016, 0.018, 0.013],
                segs=10,
                mat=mat_armor,
            )
        )
        # Armored bony sclerotic eye ring framing deep-set predatory eye!
        bm_ring = bmesh.new()
        r_maj, r_min = 0.029, 0.0075
        u_segs, v_segs = 18, 8
        rings_v = []
        for ui in range(u_segs):
            ua = (2.0 * math.pi * ui) / u_segs
            row = []
            for vi in range(v_segs):
                va = (2.0 * math.pi * vi) / v_segs
                rr = r_maj + r_min * math.cos(va)
                # Ring lies in YZ plane facing laterally (+X/-X)
                pt = Vector((r_min * math.sin(va), math.cos(ua) * rr, math.sin(ua) * rr))
                row.append(bm_ring.verts.new(pt))
            rings_v.append(row)
        for ui in range(u_segs):
            un = (ui + 1) % u_segs
            for vi in range(v_segs):
                vn = (vi + 1) % v_segs
                bm_ring.faces.new((rings_v[ui][vi], rings_v[un][vi], rings_v[un][vn], rings_v[ui][vn]))
        ring_rot = Euler((0.0, 0.0, math.radians(side * -14.0)), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(
            bm_ring,
            matrix=Matrix.Translation(Vector((side * 0.115, -0.432, 0.132))) @ ring_rot,
            verts=bm_ring.verts,
        )
        parts.append(make_bmesh_obj(f"dunk_sclerotic_ring_{'r' if side > 0 else 'l'}", bm_ring, mat=mat_armor, smooth_angle_deg=38.0))

        # Deep-set piercing predator eyeball recessed behind sclerotic armor ring
        parts.append(
            make_eyeball(
                f"dunk_eye_{'r' if side > 0 else 'l'}",
                center=(side * 0.108, -0.432, 0.132),
                radius=0.022,
                scale_xyz=(0.75, 1.0, 1.0),
                mat=mat_eye,
            )
        )

    # 4. Dark Fleshy Oral Cavity Inside Gaping Jaws (eliminates hollow toy-mouth gap!)
    parts.append(
        loft_anatomical_tube(
            "dunk_oral_throat",
            points=[
                (0.0, -0.24, 0.036),
                (0.0, -0.35, 0.026),
                (0.0, -0.44, 0.020),
            ],
            radii_x=[0.105, 0.088, 0.062],
            radii_z_top=[0.064, 0.052, 0.038],
            radii_z_bot=[0.058, 0.048, 0.034],
            segs=14,
            mat=mat_mouth,
        )
    )

    # 5. Massive Armored Articulated Lower Mandible (angled open in mid-lunge!)
    jaw_pts = [
        (0.0, -0.24, -0.020),
        (0.0, -0.36, -0.056),
        (0.0, -0.48, -0.072),
        (0.0, -0.56, -0.058),
    ]
    lower_jaw = loft_anatomical_tube(
        "dunk_lower_mandible",
        points=jaw_pts,
        radii_x=[0.116, 0.108, 0.088, 0.054],
        radii_z_top=[0.026, 0.024, 0.022, 0.018],
        radii_z_bot=[0.046, 0.044, 0.034, 0.022],
        segs=16,
        profile_fn=lambda t, th: (1.0 + 0.06 * abs(math.cos(th)), 0.85 if math.sin(th) > 0.35 else 1.0),
        mat=mat_armor,
        smooth_angle_deg=34.0,
    )
    add_bevel_and_weighted_normals(lower_jaw, width=0.004, segments=2, angle_deg=34.0)
    parts.append(lower_jaw)

    # 6. ICONIC INTERLOCKING RAZOR-EDGED BONY GNATHAL SHEAR PLATES (ZERO toy white vampire pegs!)
    for side in (-1.0, 1.0):
        # Upper anterior + posterior supragnathal guillotine blade sweeping along upper jaw margin
        parts.append(
            make_serrated_gnathal_blade(
                f"dunk_supragnathal_{'r' if side > 0 else 'l'}",
                root_pts=[
                    (side * 0.020, -0.575, 0.066),
                    (side * 0.056, -0.545, 0.074),
                    (side * 0.084, -0.495, 0.080),
                    (side * 0.102, -0.425, 0.078),
                    (side * 0.110, -0.355, 0.072),
                ],
                edge_pts=[
                    (side * 0.022, -0.578, 0.038),
                    (side * 0.058, -0.550, 0.018),  # keen anterior shearing fang-cusp!
                    (side * 0.085, -0.498, 0.042),  # notched shear recess
                    (side * 0.103, -0.428, 0.024),  # massive posterior guillotine shear edge!
                    (side * 0.108, -0.358, 0.042),
                ],
                root_thickness=0.016,
                mat=mat_blades,
            )
        )
        # Interlocking lower infragnathal scythe-blade curving upward along mandible!
        parts.append(
            make_serrated_gnathal_blade(
                f"dunk_infragnathal_{'r' if side > 0 else 'l'}",
                root_pts=[
                    (side * 0.018, -0.548, -0.044),
                    (side * 0.054, -0.525, -0.054),
                    (side * 0.082, -0.475, -0.054),
                    (side * 0.098, -0.405, -0.044),
                    (side * 0.104, -0.335, -0.030),
                ],
                edge_pts=[
                    (side * 0.020, -0.552, -0.018),
                    (side * 0.056, -0.530, 0.008),   # hooked lower pick-beak shearing inside upper cusp!
                    (side * 0.082, -0.478, -0.018),
                    (side * 0.096, -0.408, -0.002),  # sharp trailing guillotine shear ridge
                    (side * 0.102, -0.338, -0.006),
                ],
                root_thickness=0.015,
                mat=mat_blades,
            )
        )

    # 7. Powerful Hydrodynamic Swept Fins & Crescent Heterocercal Shark Tail
    for side in (-1.0, 1.0):
        # Swept muscular shark-like pectoral fins
        parts.append(
            make_sculpted_fin_blade(
                f"dunk_pec_fin_{'r' if side > 0 else 'l'}",
                root_pts=[
                    (side * 0.125, -0.08, -0.006),
                    (side * 0.130, 0.02, -0.012),
                    (side * 0.112, 0.12, -0.004),
                ],
                tip_pts=[
                    (side * 0.295, 0.05, -0.062),
                    (side * 0.345, 0.18, -0.075),
                    (side * 0.215, 0.22, -0.036),
                ],
                thickness_root=0.026,
                thickness_tip=0.0045,
                span_steps=5,
                ray_ridges=5,
                ray_amp=0.0025,
                mat=mat_body,
            )
        )
        # Rear pelvic stabilizer fins
        parts.append(
            make_sculpted_fin_blade(
                f"dunk_pelvic_fin_{'r' if side > 0 else 'l'}",
                root_pts=[
                    (side * 0.068, 0.24, -0.026),
                    (side * 0.054, 0.34, -0.022),
                ],
                tip_pts=[
                    (side * 0.145, 0.33, -0.062),
                    (side * 0.102, 0.42, -0.048),
                ],
                thickness_root=0.016,
                thickness_tip=0.004,
                span_steps=3,
                mat=mat_body,
            )
        )

    # Swept posterior dorsal fin
    parts.append(
        make_sculpted_fin_blade(
            "dunk_dorsal_fin",
            root_pts=[(0.022, 0.16, 0.162), (0.044, 0.28, 0.142), (0.068, 0.39, 0.112)],
            tip_pts=[(0.038, 0.27, 0.270), (0.068, 0.39, 0.252), (0.088, 0.45, 0.168)],
            thickness_root=0.022,
            thickness_tip=0.0045,
            span_steps=5,
            ray_ridges=5,
            ray_amp=0.0025,
            mat=mat_body,
        )
    )
    # Powerful sweeping crescent heterocercal shark tail (upper + lower lobes)
    parts.append(
        make_sculpted_fin_blade(
            "dunk_tail_upper",
            root_pts=[(0.075, 0.45, 0.078), (0.105, 0.55, 0.068), (0.128, 0.62, 0.060)],
            tip_pts=[(0.155, 0.66, 0.305), (0.195, 0.78, 0.328), (0.160, 0.71, 0.170)],
            thickness_root=0.022,
            thickness_tip=0.0045,
            span_steps=5,
            ray_ridges=6,
            ray_amp=0.0025,
            mat=mat_body,
        )
    )
    parts.append(
        make_sculpted_fin_blade(
            "dunk_tail_lower",
            root_pts=[(0.075, 0.45, 0.028), (0.102, 0.54, 0.026), (0.120, 0.60, 0.032)],
            tip_pts=[(0.118, 0.56, -0.108), (0.148, 0.66, -0.122), (0.138, 0.63, -0.032)],
            thickness_root=0.018,
            thickness_tip=0.004,
            span_steps=4,
            mat=mat_body,
        )
    )

    dunk = join_mesh_objects(parts, name="hotspot_dunkleosteus", mat=None)
    # Lunging forward-left out of the deep marsh bay toward Tiktaalik & viewer (`rot_z = -46 deg`)!
    place_object_xy(
        dunk,
        max_width=0.96,
        position=(DUNKLEOSTEUS_POS[0], DUNKLEOSTEUS_POS[1], DUNKLEOSTEUS_POS[2] - 0.16),
        rot_deg=(-11.0, -7.0, -46.0),
    )

    if bake_pbr:
        bake_and_replace_material(
            stage_id=STAGE_ID,
            obj=dunk,
            asset_key="hotspot_dunkleosteus",
            resolution=1024,
            samples=28,
            preserve_existing_uv=False,
            force_rebake=force_rebake,
            normal_strength=1.0,
            cache_salt="dunkleosteus-v4-armor-mosaic",
        )
    return dunk


def _build_devonian_props(ground_obj: bpy.types.Object, bake_pbr: bool, force_rebake: bool) -> bpy.types.Object:
    """Wet riverbank cobbles anchoring the Devonian mud shore (`habitat_props`)."""
    mat_rock = make_pbr_rock_material(
        "Devonian_WetCobbles",
        base_hex="#47463C",
        dark_hex="#1E1F1A",
        highlight_hex="#747560",
        scale=11.0,
        roughness_range=(0.36, 0.72),
        bump_strength=0.44,
        coat_weight=0.42,
    )
    parts: list[bpy.types.Object] = []
    for i, (xy, rads, rz, sd) in enumerate(
        [
            ((-0.78, -0.52), (0.14, 0.10, 0.060), 22.0, 61.0),
            ((-0.58, -0.66), (0.085, 0.070, 0.044), -34.0, 62.0),
            ((-0.24, 0.80), (0.13, 0.10, 0.06), 46.0, 63.0),
            ((0.12, 0.78), (0.11, 0.08, 0.05), -18.0, 64.0),
            ((0.24, -0.78), (0.10, 0.08, 0.045), 64.0, 65.0),
        ]
    ):
        rk = make_faceted_rock(
            f"dev_cobble_{i}",
            radii=rads,
            center=(xy[0], xy[1], 0.22),
            rot_deg=(4.0, -3.0, rz),
            seed=sd,
            cragginess=0.20,
            subdiv=2,
            flatten_bottom=True,
            mat=mat_rock,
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
            cache_salt="devonian-props-v2",
        )
    return props


def build_stage_02_tiktaalik(bake_pbr: bool = True, force_rebake: bool = False) -> dict[str, Any]:
    """Assemble Stage 02 (`stage-02-tiktaalik`) — Devonian Sunlit Marsh Shore."""
    mat_ground = _make_devonian_mudbank_material()
    ground = _sculpt_devonian_shoreline(mat_ground)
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
            cache_salt="devonian-ground-v2-shore",
        )

    _build_tiktaalik(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_archaeopteris_forest(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_arthropods(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_dunkleosteus(bake_pbr=bake_pbr, force_rebake=force_rebake)
    _build_devonian_props(ground, bake_pbr=bake_pbr, force_rebake=force_rebake)

    return {
        "stageId": STAGE_ID,
        "expectedHotspots": EXPECTED_HOTSPOTS,
        "lightingTheme": STAGE_02_LIGHTING_THEME,
    }
