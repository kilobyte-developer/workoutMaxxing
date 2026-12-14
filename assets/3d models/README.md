# 3D models

Source models for rendering the exercise artwork (`assets/exercises/`). Nothing
in this folder is bundled into the app: no code `require`s these files.
Made in Blender 5.3.

| File | Contents |
|---|---|
| `male_anatomy.blend` | Rigged écorché (skinless, muscle-visible) male, studio lights, 0.72 portrait camera |
| `gym_equipment.blend` | Olympic barbell, bumper and change plates, lock collars, hex dumbbells 5–40 kg |

## male_anatomy.blend

- **Body** (`Anatomy_Body`): lean athletic male, 1.75 m, built on the MPFB2
  (MakeHuman) base mesh, which is CC0. It is one continuous mesh of 53k
  vertices, with one more subdivision level added at render time.
- **Rig** (`Anatomy_Rig`): MPFB's 53-bone game-engine skeleton, including
  every finger bone, plus IK controls: `IK_hand_*`, `IK_foot_*`,
  `POLE_elbow_*` and `POLE_knee_*`. IK is off by default and the pole angles
  are calibrated, so switching it on does not twist the arms or legs.
- **Muscle regions**: every app `MuscleRegion` id (`pec_upper`, `lat`,
  `delt_rear` and so on) exists three times:
  - a material slot `M_<id>`
  - a vertex group `M_<id>`
  - a float attribute `w_<id>`, holding smooth weights

  There are also non-target regions: serratus, rotator_cuff, neck, head, hand,
  foot, shin, knee, sartorius, groin and eye. Inside the regions are 54 finer
  muscles, separated by grooves. Their names are in the object's
  `fine_muscles` property, and the `muscle_map` colour attribute shows them as
  a debug view.
- **Shader**: one node group, `Ecorche_Muscle`, shared by every region
  material. Fibre direction, tendon sheets and grooves are mesh attributes
  read in the rest pose, so they stay put when the body is posed. Works in
  both Cycles and EEVEE.

### Tools (text block `anatomy_tools.py`)

```python
tools = bpy.data.texts["anatomy_tools.py"].as_module()
tools.highlight_exercise("barbell-bench-press", r"C:\dev\workoutMaxxing\src\data\exercises.json")
tools.highlight(["quad", "glute"], secondary=["hamstring"], dim=0.75)
tools.clear_highlight()
tools.set_ik(True); tools.grip("l", 1.0); tools.reset_pose()
tools.set_style(**{"Highlight Color": (1, .16, .05, 1)})
```

Highlights follow the catalogue's `primaryRegions` (bright, with a glow) and
`secondaryRegions` (a lighter tint). All other muscles are dimmed.

### Rebuilding

The build scripts are stored in the file as text blocks:
`build_recipe.py`, `build_segment.py`, `build_fields.py`,
`build_materials.py` and `build_studio.py`. Regenerating the base mesh needs
the MPFB extension (v2.0.18) installed in Blender. Editing the existing model
does not need it.

## gym_equipment.blend

Every bar and handle runs along its local X axis, with the origin at the grip
centre. All dimensions are real-world metres.

- `Barbell_Olympic_20kg`: 2.2 m long, 28 mm shaft, 50 mm sleeves. Centre
  knurl plus outer knurl, with smooth 810/910 mm grip marks.
- `Plate_Bumper_{25,20,15,10}kg`: 450 mm diameter, in the standard
  red/blue/yellow/green.
- `Plate_Change_{5,2.5,1.25}kg`: steel change plates.
- `Collar_Lock`: lock collar, 2.5 kg.
- `Dumbbell_Hex_{5..40}kg`: rubber hex heads with a knurled 33 mm chrome
  handle and the weight printed on the heads.

The text block `equipment_tools.py` adds `load_barbell([20, 10])` (plates per
side, heaviest first), `clear_barbell()` and `total_weight()`.

Not built yet: the EZ bar, benches, rack, cable station, Smith machine and
other machines.
