# WorkoutMaxxing — UI Fix & Verification Report

**Date:** 13 December 2026
**Companion to:** [UI_AUDIT_REPORT.md](UI_AUDIT_REPORT.md)
**Device:** Realme RMX3171, Android 11 (SDK 30), 360 × 800 dp, 3-button navigation, font scale 1.0
**Deployment method:** JS-only changes, delivered to the already-installed debug build over Metro (`expo start --dev-client` + `adb reverse`). No reinstall, no `clear-data` — **the signed-in session and all local SQLite data were preserved throughout.** No native code changed, so no Gradle rebuild was required.

---

## 1. Overall Results

| | Count |
|---|---|
| Total issues identified | **25** |
| — P0 Critical | 0 |
| — P1 High | 6 |
| — P2 Medium | 12 |
| — P3 Low | 7 |
| **Fixed and verified on the physical device** | **11** |
| **Fixed and verified by source / static inspection** | **6** |
| Fixed but **not verifiable** on device (blocked) | 1 |
| Partially fixed | 2 |
| Not fixed — documented and deferred | 5 |

**Static checks after all changes:** `tsc --noEmit` clean · `eslint app src` clean · `jest` **206/206 passing, 10/10 suites** · Logcat shows no React exceptions, no `AndroidRuntime` errors and no crashes across the full post-fix walkthrough.

A note on what "verified" means here. **Device-verified** means I re-captured the screen on the handset after the change and either measured the pixels or the defect is unambiguously visible as resolved. **Source-verified** means the change is correct and compiles but a still screenshot cannot prove it — chiefly `hitSlop` values and animation timing, neither of which a screenshot records. I have not called anything fixed on the strength of "the code looks right" alone where a device check was possible.

---

## 2. Detailed Fix Log

### ✅ LAYOUT-1 — Side-by-side cards vertically misaligned (P1)

- **Problem:** `Row` defaults to `alignItems: 'center'`, so paired cards with unequal content height got different top edges and heights. Measured 7.5 dp apart on Progress, 4 dp on Home.
- **Change:** `flex` only sizes the main axis, so the fix is cross-axis stretch, applied at three levels so it holds wherever the pattern is used:
  - `styles.statTile` gained `alignSelf: 'stretch'` — this alone fixes every `StatTile` pair regardless of what the parent `Row` does.
  - `PressableCard`'s inner `Pressable` gained `flex: 1`, so a stretched wrapper propagates to the card inside it.
  - The two ad-hoc card pairs on Home (Sleep/Recovery, Reports/Records) got `align="stretch"`, and `styles.shortcut` got `flex: 1`.
- **Files:** `src/components/Feedback.tsx`, `src/components/Button.tsx`, `app/(tabs)/index.tsx`
- **Improvement:** The most frequently visible imperfection in the app — it occurred four times on Home alone — is gone.
- **Verified:** Device. Progress "CURRENT"/"SINCE FIRST" now share a top edge at y≈437 and a bottom edge at y≈608. Home "Reports"/"Records" are identical in height despite one wrapping to two lines. `progress/after-01.png`, `home/after-02-bottom.png`.

### ✅ TYPE-1 — Stat tile labels truncating (P1)

- **Problem:** "WEEKLY VOL…", "WEEKLY CAR…" — the label had ~102 dp for a string setting at ~110 dp.
- **Change:** Recovered 12 dp without touching the type scale: the stat tile's horizontal padding went from `spacing.lg` (16) to `spacing.md` (12), and the label/icon row gap from `spacing.sm` (8) to `spacing.xs` (4).
- **Files:** `src/components/Feedback.tsx`
- **Improvement:** Labels read in full; as a side effect Progress's "One measurement so far" also stopped wrapping with "far" orphaned on its own line.
- **Verified:** Device. "WEEKLY VOLUME" and "WEEKLY CARDIO" both render complete — `_evidence/home-statlabels-after-zoom.png`.

### ✅ COMPONENT-1 — Tinted cards rendering a box-within-a-box (P1)

- **Problem:** On `accent`/`gold`/`warning`/`danger` cards the 16 dp padding ring carried roughly half the tint of the content area, with a hard 2-px edge — measured `#164452` vs `#1a4f60` (accent) and `#31453d` vs `#344f49` (gold).
- **Investigation:** This took three attempts, and the first two hypotheses were wrong. Ruled out by measurement: (1) a drop-shadow falloff — the transition is 2 px, where `shadowRadius: 10` would ramp over ~20 px; (2) compositing the fill as an `absoluteFill` overlay instead of the parent's `backgroundColor` — **re-measured after the change, artifact unchanged**; (3) Android `elevation` — removed it from tinted tones as a live experiment, **artifact unchanged**. What the evidence did establish is that every *opaque* card on the same screen renders perfectly uniform and only *translucent* fills band.
- **Change:** Rather than keep chasing the platform mechanism, the fix removes the condition that triggers it. Card tones now use pre-composited **opaque** tints (`palette.accentSurface` `#1E353E`, `goldSurface` `#362F27`, `warningSurface` `#33312A`, `dangerSurface` `#33262C`) — the same `*Soft` wash flattened over `surface` at author time. The `*Soft` alpha tokens are untouched and still used by badges, chips and icon wells, where they are correct.
- **Files:** `src/constants/theme.ts`, `src/components/Surface.tsx`
- **Improvement:** Tinted cards are one flat surface edge to edge and now sit at exactly the depth neutral cards do.
- **Verified:** Device, pixel-measured. A 1-px vertical scan of the Reports "Include AI analysis" card reads **`#1e353e` uniformly from border to border** with no step. Compare `_evidence/reports-ai-card-artifact-zoom.png` (before) with `reports/after-01.png`.

### ✅ COMPONENT-2 — One-sided accent border rendering a crescent (P1)

- **Problem:** `borderLeftWidth: 3` against the card's 1 dp border on an 18 dp radius — Android mitres the asymmetric widths along the corner arc, producing a crescent that overhangs the card. Also an explicit Impeccable craft-floor refusal.
- **Change:** Replaced with an 8 dp status dot before the weekday name, coloured accent / info / neutral — the same cue the Home dashboard's week strip already uses for these three states. Removed the three `dayCard*` border styles and the `paddingLeft: spacing.lg - 3` offset that existed only to compensate for the border.
- **Files:** `app/(tabs)/plan.tsx`
- **Improvement:** No malformed edge, even padding, and one shared visual language for "planned / rest / empty" across two screens instead of two.
- **Verified:** Device. `plan/after-01.png` — Friday's card is a clean rounded rectangle with a cyan dot.

### ✅ A11Y-1 + TYPE-2 — Text contrast below WCAG AA (P1 / P2)

- **Problem:** `textFaint` `#6B7C86` measured **1.89:1** on a glass card — and it carries real content, not decoration. `textMuted` measured 3.65:1.
- **Change:** Lifted both against the surface ladder: `textFaint` `#6B7C86` → **`#90A1AB`**, `textMuted` `#9FB0B8` → **`#AFBEC5`**. Values were chosen by computing the ratio against `surface`, `surfaceRaised` and `surfaceHigh` and taking the first that cleared 4.5:1 on all three while keeping a visible step between the ramp's three tones.
- **Files:** `src/constants/theme.ts`
- **Measured after the change:**

  | Tone | on `surface` | on `surfaceRaised` | on `surfaceHigh` |
  |---|---|---|---|
  | `text` `#EAF5F8` | 15.3:1 | 13.6:1 | 11.7:1 |
  | `textMuted` `#AFBEC5` | 8.89:1 | 7.89:1 | 6.81:1 |
  | `textFaint` `#90A1AB` | 6.37:1 | 5.65:1 | **4.88:1** |

- **Improvement:** "Nothing planned — tap to add", the Community privacy guarantees and every stat tile's detail line are legible rather than ghosted.
- **Verified:** Device + computation. Visible across `plan/after-01.png`, `progress/after-01.png`, `home/after-02-bottom.png`.
- **Caveat:** these ratios are against the **opaque** surface ladder, which is what this device renders (see COMPONENT-6). On Android 12+, where the glass path runs, contrast depends on what the blur averages and should be re-measured on such a device.

### ✅ COMPONENT-6 — Glass degrading to an untuned wash below Android 12 (P2)

- **Problem:** `blurMethod="dimezisBlurViewSdk31Plus"` falls back to no blur below SDK 31 (confirmed in Expo's documentation). With `minSdkVersion: 24`, a large share of devices were getting a 10 %-alpha wash over an unblurred gradient — muddy, under-separated, and the direct cause of the contrast failure above.
- **Change:** Added a `CAN_BLUR` capability check (`Platform.Version >= 31` on Android). When blur is unavailable, frosted tones swap their wash for the matching opaque rung of the surface ladder (`glass.solidFill` / `solidFillStrong` / `solidRecess`). The hairline border and top highlight still apply. This is the substitution the theme's own documentation already prescribed — "over flat base … use `surface` there instead" — it just was not wired up.
- **Files:** `src/constants/theme.ts`, `src/components/Surface.tsx`
- **Improvement:** Cards read as real surfaces with clear separation, and text contrast on them improves by roughly three stops.
- **Verified:** Device, pixel-measured. A stat tile's fill changed from `#1e3942` (translucent wash) to `#1f252e` (opaque).

### ✅ LAYOUT-2 + LAYOUT-3 — Tab bar clearance and float (P2)

- **Problem:** `TAB_BAR_CLEARANCE = 92` was a hardcoded dp constant covering both the bar and the bottom inset. On this device the bar really occupies 110 dp, leaving ~3 dp of terminal clearance; on a gesture device the same constant over-pads by ~20 dp. Separately, the bar sat flush on the system navigation bar.
- **Change:** Replaced the constant with `TAB_BAR_SLAB_HEIGHT` (derived from the very tokens `TabBar` lays itself out with) plus a `useTabBarClearance()` hook that adds the live bottom inset. `TabBar` now imports `TAB_BAR_SLAB_HEIGHT` and sets its own height from it, so the bar and the space reserved for it cannot drift. Added `TAB_BAR_GAP` so the bar actually floats.
- **Files:** `src/components/Surface.tsx`, `src/components/TabBar.tsx`
- **Improvement:** The last card on a page ends on the layout's own 24 dp rhythm instead of stopping just short of the bar, and the result is correct on gesture and button navigation alike.
- **Verified:** Device. At Home's scroll end the gap went from ~3 dp to **24 dp**; the bar now clears the system navigation bar by ~11 dp.

### ✅ LAYOUT-4 — Empty states pinned to the top (P2)

- **Change:** Added an opt-in `center` prop to `ScreenScroll` (`flexGrow: 1` + `justifyContent: 'center'`), used by the Cardio no-session screen. The Train screen needed a different shape — its empty state is one branch among several sharing a header — so its scroll container grows and only that branch is wrapped in a centring view.
- **Files:** `src/components/Surface.tsx`, `app/workout/cardio.tsx`, `app/(tabs)/train.tsx`
- **Improvement:** These are the first-run screens. An empty state at the top of a blank page reads as a failed load; centred, it reads as the state it is.
- **Verified:** Device, measured. Cardio's card now sits with **586 px above and 585 px below** — 1 px off centre, from 525 dp of void below. Train's state is centred under its header (`train/after-01.png`).

### ✅ COMPONENT-5 — Segmented control cramped, and ANIM-2 — selection cutting (P2)

- **Change:** Segments gained `paddingHorizontal`, a `minHeight` of 40 dp, `numberOfLines={1}` and `adjustsFontSizeToFit` with `minimumFontScale={0.85}` so a long label shrinks slightly rather than eliding or overflowing (which also buys headroom at larger system font scales). The per-segment background swap was replaced with a single measured pill that slides on `withTiming(motion.normal, Easing.out(Easing.cubic))` — the same motion as the tab bar's capsule — snapping on first measurement and on resize so it never animates on mount.
- **Files:** `src/components/Inputs.tsx`
- **Improvement:** "Recovery" has breathing room at 360 dp, and the app's two "pick one of N" controls now move the same way.
- **Verified:** Device, measured. The pill measures exactly **40 dp** tall (was a 34 dp target) and the control 48 dp overall; `progress/after-01.png`, `reports/after-01.png`.

### ✅ A11Y-2 — Touch targets below 48 dp (P2) — *source-verified*

- **Change:** Applied the `hitSlop` pattern `IconButton` already used correctly to the three controls that lacked it: `Button` now computes `Math.ceil((control.touchMin - height) / 2)`, taking `size="sm"` from 36 dp to 48 dp; `Chip` gained `hitSlop` (10 for `sm`, 6 for `md`); segments gained `hitSlop={{ top: 4, bottom: 4 }}`, vertical only so neighbouring segments do not overlap.
- **Files:** `src/components/Button.tsx`, `src/components/Inputs.tsx`
- **Verified:** Source. A screenshot cannot show a hit area; the segment's *visual* height increase to 40 dp was measured on device, but the slop itself was not instrumented.

### ✅ ANIM-1 — Tab capsule animating on mount (P2) — *source-verified*

- **Problem:** `withTiming` was called inside `useAnimatedStyle` with `tabWidth = 0` until `onLayout`, so the capsule slid in from the left edge every time the navigator mounted.
- **Change:** Moved to an effect-driven shared value that snaps on first measurement and on width change, and animates only on a genuine index change.
- **Files:** `src/components/TabBar.tsx`
- **Verified:** Source. A still screenshot cannot evidence the absence of a mount animation; I did not record video.

### ✅ POLISH-2, POLISH-3, POLISH-4 — *source-verified*

- Tab labels now take size and line box from the `caption` variant instead of a hardcoded `fontSize: 10`, which is also what makes the slab height derivable from the type scale (`TabBar.tsx`).
- Removed the last four stale "lime" references from the pre-cyan identity (`TabBar.tsx`, `Brand.tsx` ×2, `AnatomyFigure.tsx`, `AthleteImage.tsx`). `grep -rn "lime" src app` now returns nothing.
- Segmented control `accessibilityRole` changed from `button` to `tab`, so TalkBack announces a selection rather than five buttons (`Inputs.tsx`).

### ⚠️ COMPONENT-3 — Dashboard hero void (P1) — **PARTIALLY FIXED**

- **Change:** `HERO_SCRIM` (0.95 → 0.78 → 0.35) is correct for photography but was also being applied over the generated `PerformanceField`, which is already a low-key composition — double-darkening it. Added a separate `FIELD_SCRIM` (0.82 → 0.46 → 0.00) used only on the generated path.
- **Files:** `src/components/AthleteImage.tsx`
- **Measured improvement:** hero mid-band `#0b1011` → `#0f181a`; figure area `#171c20` → `#20272d`. The anatomy figure is now discernible rather than invisible.
- **Why this is only partial, honestly:** the band is still mostly dark and mostly empty. The scrim was one cause; the other two are structural and I did not change them because both are deliberate design decisions documented in the source. (a) `HERO_IMAGE_HEIGHT` is a fixed 190 dp in all five day-states, and the "Nothing planned" state has the least content to put in it — the comment in `TodayHero` explains that the shape is held constant on purpose so the screen does not jump between states. (b) `ATHLETE_IMAGE_REGISTRY` ships empty because no photography has been licensed; the generated field is a stand-in. **Registering a single `default` athlete image would resolve this finding completely**, and the module is built for exactly that — one line in the registry, no other change. Short of that, properly fixing it means revisiting the fixed-height decision, which is a design call rather than a defect fix.

### ⚠️ POLISH-6 — Orphaned words in centred copy (P3) — **PARTIALLY FIXED**

Progress's "One measurement so far" now fits one line as a side effect of the TYPE-1 padding change. Cardio's "it." and Reports' "PDF." still land alone on a final line; both come from `EmptyState`'s `maxWidth: 300` combined with centring, and fixing them properly means either a balanced-wrap strategy or copy edits — and your brief is explicit that I should not rewrite copy unprompted.

### ⏸️ LAYOUT-5 — Hardcoded chart width (P2) — **FIXED, NOT VERIFIED ON DEVICE**

- **Change:** Replaced `width={300}` with a width derived from `useWindowDimensions()` less the page gutters and the chart card's own padding.
- **Files:** `app/(tabs)/index.tsx`
- **Why unverified:** the trend chart only renders with **two or more** check-ins, and this account has one — Home shows the "One check-in so far" empty state instead. Rendering it would mean writing a second check-in to the real database, which your brief forbids. The change is type-checked and the arithmetic is straightforward, but I have not seen it draw.

### ❌ Not fixed — documented and deferred

| ID | Issue | Why not fixed |
|---|---|---|
| COMPONENT-4 | `secondary` buttons read as opaque slabs on glass | **Incidentally resolved on this device**: now that cards are opaque below SDK 31, `surfaceHigh` reads correctly as a raised control against them (visible in `train/after-01.png`). It would still apply on Android 12+, where the glass path runs. Restyling it blind, with no Android 12+ device to check against, risked making the common case worse. |
| ADAPT-2 | Headroom at font scale 1.3 | Verification requires `adb shell settings put system font_scale 1.3`, which your brief forbids. Mitigated for the segmented control via `adjustsFontSizeToFit`; unverified. |
| ANIM-3 | Reduced motion for stack transitions and content-level choices | Reanimated already defaults to `ReduceMotion.System`, so the app inherits the behaviour for all shared-value animation. Only the native stack transitions and content-level decisions remain, which is genuinely P3. |
| POLISH-1 | Inconsistent header top spacing (20 / 13 / 10.5 dp) | Needs a shared screen-header primitive rather than per-screen padding tweaks — a refactor with a wide blast radius across 10+ screens, disproportionate to a P3. |
| POLISH-5 | PR card value/unit optical alignment | Cosmetic; needs baseline-aligning a display numeral against a two-line text block, which is fiddly to do robustly and was not worth the regression risk in this pass. |

---

## 3. Visual Improvements

- **Margins and padding.** Bottom clearance is now derived from the live safe-area inset rather than a constant that was wrong on every device; the last card on a page ends on the 24 dp rhythm. Day cards lost the 3 dp left-padding offset that existed only to compensate for a border, so their padding is even. Stat tiles use 12 dp horizontal padding, which is what bought the room for full labels.
- **Layout consistency.** Cross-axis stretch is now the behaviour for every paired card, at the component level rather than per screen, so the misalignment cannot come back by someone adding a second line of text.
- **Typography.** No truncated labels on the app's own target screen size; the three-step text ramp is intact *and* every step clears WCAG AA on every surface it sits on.
- **Card appearance.** The biggest single change. Cards are no longer a thin wash over a live gradient but real surfaces with real separation, and tinted cards are flat edge-to-edge rather than carrying a visible inner rectangle.
- **Icon positioning.** Day-state now reads from a dot aligned to the weekday's text baseline, matching the dashboard's week strip, instead of a malformed border.
- **Button design.** Unchanged visually by design — the `secondary` variant now reads correctly simply because the cards behind it do.
- **Animation quality.** The tab capsule no longer slides in on mount; the segmented control slides instead of cutting, using the same duration and easing as the tab bar.
- **Accessibility.** Three control families brought to the 48 dp target; the segmented control announces as tabs; contrast fixed on the tone that carried the most meaningful text.
- **Overall consistency.** Two "pick one of N" controls that behaved differently now match; two screens that indicated the same three states differently now match.

---

## 4. Before-and-After Evidence

`reports/ui-audit/screenshots/`, organised by screen:

| Folder | Before | After | Shows |
|---|---|---|---|
| `home/` | `before-01-top.png`, `before-02-bottom.png` | `after-01-top.png`, `after-02-bottom.png`, `after-03-statlabels.png` | Card alignment, clearance, contrast, gold card, tab bar float |
| `plan/` | `before-01.png` | `after-01.png` | Crescent → status dot; "tap to add" legibility |
| `progress/` | `before-01.png` | `after-01.png` | Card alignment, segmented control, orphan fixed |
| `train/` | `before-01.png` | `after-01.png` | Centred empty state |
| `reports/` | `before-01.png` | `after-01.png` | Tinted-card artifact resolved |
| `cardio/` | `before-01.png` | `after-01.png` | Centred empty state (586 px / 585 px) |
| `community/`, `profile/`, `plan-a-day/` | `before-01.png` | `after-01.png` | Contrast and card surfaces |
| `prs/` | `before-01.png` | — | Captured before only |
| `_evidence/` | — | — | `reports-ai-card-artifact-zoom.png` (the defect, magnified), `home-statlabels-after-zoom.png` (labels in full), `home-first-contact-midscroll.png` |

---

## 5. Files Changed

**All changes are UI-only.** No repository file outside this list was touched by me; note that the working tree already contained a large body of uncommitted redesign work before this audit began, and **none of it was reverted or overwritten**.

### UI source (12 files)

| File | Why |
|---|---|
| `src/constants/theme.ts` | Text ramp lifted to AA; opaque `*Surface` card tints added; `glass.solid*` no-blur fallbacks added |
| `src/components/Surface.tsx` | `CAN_BLUR` capability check; tinted tones use opaque fills; inset-aware `useTabBarClearance()` + `TAB_BAR_SLAB_HEIGHT`/`TAB_BAR_GAP`; `center` prop on `ScreenScroll` |
| `src/components/TabBar.tsx` | Height pinned to the shared constant; float gap; mount-snap capsule; label uses the type scale; stale doc |
| `src/components/Feedback.tsx` | `StatTile` cross-axis stretch; label width budget |
| `src/components/Button.tsx` | `hitSlop` on `Button`; `PressableCard` fills a stretched row |
| `src/components/Inputs.tsx` | Segmented control: padding, min height, shrink-to-fit, sliding pill, `tab` role, `hitSlop`; `Chip` `hitSlop` |
| `src/components/AthleteImage.tsx` | Separate `FIELD_SCRIM` for the generated hero; stale doc |
| `src/components/Brand.tsx` | Stale docs (×2) |
| `src/components/anatomy/AnatomyFigure.tsx` | Stale doc |
| `app/(tabs)/index.tsx` | Responsive chart width; `align="stretch"` on two card rows; shortcut/recovery card fill |
| `app/(tabs)/plan.tsx` | Day-state dot replaces the one-sided border; even padding |
| `app/(tabs)/train.tsx` | Centred empty branch |
| `app/workout/cardio.tsx` | Centred empty state |

### Documentation / artifacts (not application code)

`reports/ui-audit/UI_AUDIT_REPORT.md`, `reports/ui-audit/UI_FIX_REPORT.md`, `reports/ui-audit/screenshots/**`

### Not touched

No Supabase config, schema, query or persistence code. No auth or Google sign-in. No API or Gemini integration or prompts. No workout, scheduling, weight/body-fat, sleep or calorie logic. No sync, outbox, offline or notification code. No navigation structure or routing. No export logic. No permissions. No `package.json`, no new dependencies, no native code. Nothing was committed or pushed.

---

## 6. Functionality Preservation

Stated precisely, because several of these I did **not** test:

| System | Status | Basis |
|---|---|---|
| **Navigation** | ✅ Verified working | Walked all five tabs plus Profile, Reports, PRs, Plan-a-day and Cardio after the changes; system Back exercised; no routing code touched |
| **Workout tracking (read path)** | ✅ Verified rendering | Real data rendered correctly post-change: 2,280 kg weekly volume, 0h 10m cardio, the 11 Dec Incline Dumbbell Press PR, the Friday plan with 2 exercises / 8 sets |
| **Supabase sync** | ✅ Observed working | The sync pill reported "Synced" and Profile showed a live "Syncing / Uploading your changes…" state after reload. No sync code touched |
| **Authentication** | ✅ Session preserved | The signed-in session survived force-stop, reload and the whole walkthrough — the app never returned to sign-in. **The sign-in flow itself was not exercised** (doing so would mean destroying a live session) |
| **Offline / local SQLite** | ✅ Data intact | All local records survived; no `clear-data`, no reinstall. **Offline behaviour was not tested** — I did not disable the network |
| **Notifications** | ⚠️ Not tested | Settings render correctly (Sunday 19:00 reminder with its copy); no notification was triggered or scheduled. No notification code touched |
| **AI / Gemini** | ⚠️ Not tested | The toggle and entry points render; **no AI call was made** — it would have consumed a real request |
| **Export (Markdown / PDF)** | ⚠️ Not tested | The Reports screen renders; **no report was generated**. `pdf.ts`/`svg.ts` consume `theme` tokens, and the two text colours I changed flow into exported PDFs — the 206 passing tests include the report suite, but **I have not visually inspected a generated PDF** |
| **Writes (check-ins, sleep, posts, sessions)** | ⚠️ Not tested | Deliberately avoided — all are destructive to real user data |

**One thing to be aware of:** `src/features/reports/pdf.ts` and `svg.ts` import from `theme`, so the lifted `textMuted`/`textFaint` values will also change the colour of secondary text in exported PDF reports. The test suite passes, but a PDF export on a light background is a different contrast problem from a dark app screen, and **that export should be eyeballed before release.**

---

## 7. Final Quality Assessment

**Before: 13/20 — "Acceptable, significant work needed". After: an honest 17/20 — "Good".**

| Dimension | Before | After | Note |
|---|---|---|---|
| Accessibility | 2 | **4** | Contrast clears AA on every surface; three control families brought to 48 dp; correct tab semantics |
| Performance | 3 | **3** | Unchanged and not re-measured. Note this is a *debug* build — no performance claim in either report is a release measurement |
| Appearance & Theming | 3 | **4** | Tinted-card artifact gone; the no-blur path is a designed state rather than a degraded one |
| Platform Conformance | 3 | **4** | Clearance is inset-derived; the bar floats clear of system chrome |
| Adaptivity | 2 | **2** | The weakest dimension, and deliberately so — the chart fix is unverified and font scaling could not be tested on device |

**What is genuinely better.** The app no longer reads as "almost finished". The three structural defects — misaligned pairs, banded tinted cards, unreadable secondary text — are gone, and they were responsible for most of the impression of imperfection. The shift from a translucent wash to real surfaces on Android ≤11 is the largest single visual improvement: cards now have weight and separation instead of looking like fog. Several fixes were made at the component level rather than per screen, so they hold for code not yet written.

**What still needs attention.**

1. **The dashboard hero.** The honest headline. It is better but still a largely empty dark band, and the real fix is either licensing one athlete image (a one-line registry entry) or revisiting the fixed-height decision. That is a design call, not a bug fix.
2. **Adaptivity is untested, not proven good.** One device, one screen size, one font scale. The chart width fix is unverified. Nothing has been seen on a tablet, in landscape, or at font scale 1.3.
3. **Android 12+ is unverified.** Every visual judgement here was made on a device where blur is off. The glass path — the design's actual intent — has not been seen running, and the contrast numbers above do not cover it.
4. **Half the app's surfaces were never seen.** 10 of 20, including set logging and the session summary — the screens a user spends the most time in during an actual workout.

**Is it ready for a broader pre-release UI testing round?** **Yes — with those four caveats stated up front.** It is in clearly better shape than it was this morning, nothing regressed (206 tests, clean typecheck and lint, no logcat errors, every screen re-walked), and the remaining known issues are documented rather than hidden. But this was one device and half the screens. The next round should be an Android 12+ device, a tablet or a landscape pass, and a real workout session walked end to end — that last one is where the untested half of the app lives, and it is the half that matters most to someone actually using this in a gym.

---

## 8. Second Round — 13 December 2026, evening

Four items from §7 were taken further: the hero, the Android 12+ glass path, font
scale 1.3, and the previously-unopened screens. The PDF-export caveat from §6 was
also closed out. **A second device joined the bench for this round:** a Pixel 8
API 34 emulator (Android 14, SDK 34), which is the first time any part of this app
has been seen on a device where `blurMethod: 'dimezisBlurViewSdk31Plus'` actually
blurs.

### ✅ COMPONENT-3 — Dashboard hero (P1) — now fixed as far as the fixed height allows

- **Change:** `PerformanceField`'s grading, not its geometry. The key light moved
  off the corner and down into the band (`cx` 0.78→0.70, `cy` 0.12→0.22, `r` 0.9→1,
  opacity 0.20→0.26); a new neutral **ambient bounce** was added at the lower left,
  which is the part the scrim weighs on hardest and the part that was reading as a
  void; the floor pool widened (`rx` 34%→48%) and shifted under the figure.
- **Files:** `src/components/AthleteImage.tsx`
- **Verified:** Device, pixel-measured, 720×1600 captures of the same screen:

  | Region | Original | After §2 scrim fix | After this change |
  |---|---|---|---|
  | Band left (under the title) | `#090c0d` L=0.0035 | `#0b0f11` L=0.0045 | **`#0d1315` L=0.0061** |
  | Band centre | `#0b0f11` L=0.0045 | `#0f171a` L=0.0079 | **`#132025` L=0.0131** |
  | Figure area | `#171e22` L=0.0123 | `#1f282f` L=0.0201 | **`#212e35` L=0.0253** |
  | Band overall | `#171c1e` L=0.0111 | `#1b2327` L=0.0158 | **`#1e292e` L=0.0206** |

  The band centre is now ~2.9× its original luminance and ~1.7× what the scrim fix
  alone achieved. Title contrast is unaffected in any way that matters — `text` on
  the lightest sampled point of the band is still ~14.8:1.

- **Why the figure was not enlarged.** The option as scoped included a larger
  figure. It cannot be done at 190 dp and should not be faked. The figure is a
  200×400 viewBox anchored to the bottom of the band, so every dp of extra size is
  paid for in crop: upward the head goes first and then the chest, shoulders and
  arms; downward the calves go. Those are the muscle groups the composition exists
  to rim-light, so growing the figure destroys the hero's only information in
  exactly the states it is meant to carry it. At 1.18 the crop costs the top of the
  scalp and nothing else. **A genuinely larger figure requires giving the hero more
  height** — the `TodayHero` layout decision §2 deferred, now with a concrete
  argument behind it. The constraint is recorded in the source.

### ✅ PDF export caveat (§6) — closed, no action needed

§6 flagged that the lifted `textMuted`/`textFaint` flow into exported PDFs and that
"a PDF export on a light background is a different contrast problem". It is not:
**there is no light background.** A real export was generated from seeded data
(`buildPdfHtml`) and inspected as a document. Every colour in it is dark —
`@page { margin: 0 }`, `body { background: #06090C }`, `print-color-adjust: exact`,
and the full colour inventory runs `#040505` to `#202730` for surfaces with no white
or near-white anywhere. The two changed tones therefore only ever improve it:

| On | `textMuted` before → after | `textFaint` before → after |
|---|---|---|
| `base` `#06090C` | 8.91 → **10.45** | 4.61 → **7.48** |
| `surface` `#171D23` | 7.58 → **8.89** | 3.92 → **6.37** |
| `surfaceRaised` `#202730` | 6.72 → **7.89** | 3.48 → **5.65** |

The one colour in the export that is *not* a theme token — `AXIS_TEXT = '#8A93A3'`
in `svg.ts`, used for chart axis and value labels — was untouched by the theme
change and already clears AA at **5.49:1** on the `.chart` panel. No PDF change is
required before release.

### ⚠️ Android 12+ — the glass path has now been seen, and it has a real AA failure

The design intent renders. Frosted cards, stat tiles and the tab bar are genuinely
translucent over the field, with visible depth, and the opaque tinted-card fix from
COMPONENT-1 holds here too (the accent card measured `#1e353e` at **100% uniform
fill** — no banding on the blur path either).

**But `textFaint` does not clear WCAG AA on frosted surfaces, and `textMuted` is
marginal.** Four independent samples of the Home stat tiles on Android 14:

| Sample | Frosted fill | `text` | `textMuted` | `textFaint` |
|---|---|---|---|---|
| Left tile, faint-text line | `#2c4c57` | 8.30 | 4.83 | **3.45** |
| Left tile, top padding | `#2c4c58` | 8.29 | 4.82 | **3.45** |
| Left tile, mid | `#2c4c58` | 8.29 | 4.82 | **3.45** |
| Right tile, top padding | `#2e505b` | 7.83 | **4.55** | **3.26** |

The cause is the wash, not the wallpaper: the field behind those tiles measures
L=0.0245 and the frosted tile measures L=0.0569 — **the glass is 2.3× lighter than
the ground it sits on**, which is `glass.fill`'s 10% light cool wash doing its job
rather too well. This resolves the §2 A11Y-1 caveat ("should be re-measured on such
a device"): on the opaque path the same tone is 4.88–6.37:1; on the blur path it is
3.26–3.45:1.

**This is a design decision, not a defect fix, which is why nothing was changed.**
The arithmetic is unforgiving in both directions. To clear 4.5:1, either the frosted
surface drops from L=0.0569 to ≤0.0346 — a 39% luminance cut that visibly changes
the glass — or `textFaint` lifts to L≥0.431, which puts it past `textMuted`'s
current 0.465 and collapses the three-step ramp into two. Darkening the wash only
affects Android 12+ (the `glass.solid*` fallbacks below SDK 31 are separate), so it
is safe to try, but it is a change to the approved direction and belongs to whoever
owns that direction.

A second, smaller consequence of the COMPONENT-1 fix is visible here: tinted cards
are now flat opaque while neutral cards beside them are frosted, so on Android 12+
the two read as different materials. On Android ≤11 they do not, because nothing is
frosted. Worth a look before release.

### ⚠️ ADAPT-2 — font scale 1.3 — confirmed as a real failure

**The handset could not be used for this.** ColorOS refuses
`settings put system font_scale` from the shell (`SecurityException: com.android.shell
was not granted android.permission.WRITE_SETTINGS`), so the setting was never changed
on the phone — it is still 1.0 and was never otherwise. The test ran on the emulator
instead, resized to **720×1600 at density 320** so it reproduces the handset's exact
360×800 dp at font scale 1.3.

- **Tab bar labels truncate: "Progre…" and "Commu…".** Two of the five primary
  navigation labels are unreadable at 1.3. This is the clearest adaptivity defect in
  the app, and it is on the one control present on every tab screen.
- **The segmented control does not truncate — `adjustsFontSizeToFit` works — but the
  result is ragged.** "Body / Strength / Habits / Cardio / Recovery" render at five
  visibly different sizes in one control, because each segment shrinks to its own
  width. The §2 mitigation prevents the failure it was aimed at and produces a
  low-quality result instead.
- Everything else held: the hero reflowed to three lines with no clipping, cards grew
  correctly, nothing overlapped or was cut off.

### ⚠️ The unopened screens — four new defects

Six of the ten were reached **without writing any data**, by deep-linking to records
that already exist (`workout/summary?session=…`, `workout/exercise/<id>`,
`plan/<date>`, `plan/review`, `community/post/<id>`, `community/user/<id>`), and
sign-in was seen on the emulator via its "Continue as Test User (Dev)" affordance. No
check-in, set, session, post or Gemini call was created on the account.

| ID | Screen | Issue |
|---|---|---|
| **COMPONENT-2b** | `app/plan/review.tsx:482` | The one-sided accent border COMPONENT-2 fixed on Plan survives here. `borderLeftWidth: 2` with `borderRadius: radius.sm` on the "SUPPORTING DATA" block — the bar's ends hook inward instead of running straight. Visible on device. |
| **COMPONENT-2c** | `app/workout/exercise/[id].tsx:656` | Same pattern on `setRowLatest` (the just-saved set), inside a rounded card, and it additionally uses the translucent `palette.accentSoft` fill — the exact combination that produced the COMPONENT-1 banding. |
| **TYPE-3** | `app/workout/exercise/[id].tsx:273` | The set-logging header elides the exercise name — "Incline Dumbbell Pr…" — at font scale **1.0**, on the screen most used mid-workout. `numberOfLines={1}` against a "Target met" pill competing for the same row. |
| **COPY-1** | `app/workout/summary.tsx:203` | "Records set today" is hardcoded, so a summary opened for an earlier session reports that session's PRs as today's. Seen on the 11 Dec session. |

Also observed, not classified as defects: the sign-in footer is an opaque
`palette.base` slab over the gradient (`sign-in.tsx:247`) and lands as a hard
horizontal seam across an otherwise continuous field, clipping the third feature
bullet behind it; the Recovery stat tile elides its explanation ("…so sleep is not
part of thi…"); and on first dev-user sign-in the emulator threw one
`Error code 5: database is locked` toast, not reproduced on the handset and not
investigated.

`community/post/<id>` rendered its "Post not found" state rather than content — the
only local post is a QA record whose author cannot be resolved — so the populated
post detail is still unseen. `community/new` was not opened; it exists to create a
post.

### Still open after this round

1. **The glass AA failure**, above. Needs a direction call, then a re-measure.
2. **Tinted-vs-frosted material inconsistency** on Android 12+, above.
3. **Tab labels at font scale 1.3**, which has no mitigation at all today.
4. **The four defects in the table**, all unfixed — three of them one-line changes.
5. **The hero**, as far as 190 dp allows. The remaining move is the height decision.
6. Still never seen: a populated community post, `community/new`, a real workout
   walked end to end on a device, a tablet, and landscape.

**Static checks after this round:** `tsc --noEmit` clean · `eslint app src` clean ·
`jest` **206/206 passing, 10/10 suites**. One file changed
(`src/components/AthleteImage.tsx`). Nothing committed or pushed.
