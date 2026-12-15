# Exercise artwork

Line drawings of the catalogue's exercises, shown in the exercise cards, the
planner and the in-workout exercise screen. Each drawing is a pair:

- `<name>-start.webp`: the stretched position at the start of the rep.
- `<name>-end.webp`: the contracted position. Cards show this one.

A few movements only have one frame (`-end` alone). Both frames of a pair share
one canvas, so they line up exactly when `ExerciseMotion` crossfades them.

**Coverage: 190 of the 205 catalogue exercises**, using 134 drawings. Close
variants share one (the machine and plate-loaded chest presses both use
`chest-press-machine`), and so do near matches that move the same joints
against the same muscles with a different support: the standing barbell press
uses the seated one, hip thrusts use the floor bridge, the Nordic curl uses
the lying leg curl. The other 15 (holds, hangs, rotations, cable chops) have
no drawing that moves the same way and use a photo from
`../exercise-photos/` instead, so every exercise has a picture.

## Licence

Adapted from the **Everkinetic** exercise illustrations
(https://github.com/everkinetic/data), **CC BY-SA 4.0**. The files here are
adaptations, so they are under CC BY-SA 4.0 as well. That covers the image
files only, not the app's code. Per-file sources and the list of changes are
in `CREDITS.md`, and the credit is also in the app under Profile → About →
Image credits.

## How they are wired

`src/data/exerciseArt.ts` is **generated**. It maps catalogue exercise ids to
drawings and is written by `scripts/image-assets/build_registry.py` from the
mapping in `scripts/image-assets/mapping.py`. To add or change a drawing, edit
the mapping and re-run the pipeline in `scripts/image-assets/README.md`; don't
edit the generated file by hand.

`ILLUSTRATION_REGISTRY` in `src/components/ExerciseIllustration.tsx` still
takes overrides (local or remote) and wins over the bundled drawings and
photos. A custom exercise, which has neither, shows its primary muscle group's
photo from `../athlete/`.

## Specification

| | |
|---|---|
| **Ink** | `#E2F0F5` on transparent, 16 alpha levels |
| **Size** | 768 px on the long side, lossless WebP |
| **Registration** | Both frames on one canvas; standing movements bottom-aligned, hanging and pulldown movements top-aligned |
| **Frame** | Cards draw it contained in a 0.72 plate; the exercise screen in a 1.6 panel |
