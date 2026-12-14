# Rehearsal: wm-dashboard

WorkoutMaxxing's home dashboard, redesigned as frosted glass over a dark cyan
field with one hero readout per screen.

Gold: `examples/phone-touch`.
Kept: the stage/phone geometry (pinned, bottom bleed, one gutter), the screen
laid out in iOS points so the Phone scales it as a whole, the press-scale
feedback on the tapped element, the action button's fill on its own layer so
the label never hops, and `States` for a control whose icon and label change.
Changed: light warm ground to a dark cyan field; orange to ice cyan; and the
story — instead of a card expanding into its screen, the week strip selects a
day and the session hero re-lights in place, so the dashboard is never off
screen.

Beats: rest on Today (Push, Ready, 48 MIN) … tap Thu 11, hero becomes
Yesterday/Legs/Completed/52 MIN/View summary … tap Sat 13, hero becomes
Tomorrow/Pull/Planned/44 MIN/View plan … tap Fri 12, Today returns. Loop ~10s.

The loop needs no hidden reset: the selection moves back, so no value ever
rewinds without a cause.

Captured: widths 440 (wide) and 390 (compact, a 358 design); the dark theme
(the only look this scene ships); `--states`; reduced-motion poster; the
`pick-sat` beat at 70ms and the loop seam at 60ms.

Gate: `rehearsal passed` on the wide loop, the 390 loop and `--states`.

Film lines, each to a frame:

- `half-pixel glyph` (wm-still-1/2) → the play glyph was centred in an
  odd-width row. Fixed: the row is an even 128px box packed from its start, so
  the glyph lands on a whole pixel. Gone.
- `lands on a transform` on `span.wm-day` (wm-loop-1) → the date hopped as the
  press scale landed. Fixed with a permanent `will-change: transform`. Gone.
- `small text: "Today" renders at 9.1px` at 390 (wm-compact) → fixed by setting
  the eyebrow and badge once in the base design at 14pt rather than overriding
  them per layout. Gone.
- `lopsided` on the badge (wm-compact, wm-still-4) → my padding override had
  clobbered the kit's lead-side adjustment. Re-tuned to `0 10px 0 9px`
  (the dot is proportionally smaller at 14pt than the kit's 11pt, so it needs
  less compensation than the kit's 2px). Gone.
- `settle snap` / `jump: span "0".."9" y +471px` (every motion run) → this is
  `Count`'s own reset: once a roll lands it puts the digit strips back in the
  middle decade with no transition, under its own `data-snap`. The strips are
  clipped and the digits are identical, so nothing is visible; confirmed by
  stepping `--at pick-sat --every 70`. Stands. Not cleared by hiding anything.

Found by eye, not by film:

- The tile figures were sliced by the stage edge (wm-still-1). The crop lands
  at screen y 629; the tiles were moved to 544 and made 150 tall, so the crop
  falls in the air under their figures and cuts 43% of the card.
- The sheets read as flat dark panels, not glass (wm-still-1/2): the wallpaper
  had nothing behind them to blur. Orbs now sit where the sheets sit.
- Today's state held ~6s across the loop seam (wm-loop-1). A third day state
  was added and the holds retimed; the longest rest is now ~3s.
- Stale `Roll` widths clipped "TODAY", "Ready", "Shoulders" and "sets" at 390
  (wm-compact, before the fix): `Roll` measures its box once, so any text
  inside one now keeps a single size across both layouts.

Review: the fresh-eye review in `references/review.md` was NOT run — see
Not checked. I ran `verify.md` myself from the frames above; every item
answers yes.

Assumptions:

- Content is drawn from the real screen (`app/(tabs)/index.tsx`): the hero's
  five states, the week strip, recovery and weekly volume. No photography is
  bundled in the app, so the hero's art is the generated "performance field"
  the real `AthleteImage` falls back to, recoloured cyan.
- The system font stack stands in for Space Grotesk + Inter. Loading web fonts
  into the stage risked a late-font text shift during filming.
- One behaviour is proposed rather than mirrored: in the shipped app a week-strip
  tap navigates to `/plan/<date>`; here it previews that day in the hero. Flagged
  to the user as a design proposal, not a visual change.

Unresolved:

- Coverage is reported `inconclusive` on every motion run (80–155 sampling gaps
  over 12–18ms, once a 1378ms stall). The backdrop filters are expensive in
  headless Chrome; blur was reduced from 26px to 18px and `brightness()`
  dropped, which halved the gaps but did not clear them. Not judged on real
  hardware.

Not checked:

- The fresh-eye review (`references/review.md`) by a second pair of eyes.
- Live playback in a real browser at speed: pause, step, resume, Replay, return
  from offscreen, and toggling reduced motion mid-playback. Only headless
  Chrome via `film.mjs` was used.
- Touch on a real device; the playground changes width, not input.
- Any host page other than the skill's own playground.
