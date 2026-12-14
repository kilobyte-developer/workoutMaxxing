# WorkoutMaxxing

An Android-first, offline-first strength-training log with AI plan review and
exportable training reports.

Built with Expo SDK 58 (React Native 0.88, React 19.3), TypeScript, Expo
Router, Expo SQLite, Supabase (Postgres + Auth + Edge Functions) and Google
Gemini.

---

## What it does

- **Plan a week.** Seven days, one or two muscle groups per day, exercises from
  a 45-entry catalogue with per-exercise sets, rep ranges and rest targets.
- **Log a workout.** Weight and reps per set, an automatic rest timer that
  records *actual* rest, per-set calorie estimates, and personal-record
  detection with a celebration for genuine records only.
- **Cardio in segments.** One session split into walking / jogging / running
  blocks, each estimated on its own duration and pace.
- **Daily sleep check-in.** Two timestamps, correct across midnight, attributed
  to the day you woke up.
- **AI plan review.** Gemini compares a planned week against your recorded
  history and proposes changes you accept or reject one at a time. It never
  edits your plan on its own.
- **AI day check.** Finish adding exercises to a day and ask whether it is the
  right amount of work. The answer leads with a verdict — train it, cut it
  back, add to it, or move it — against how recovered each muscle group is and
  what the rest of the week already asks for.
- **Reports.** Any week or arbitrary date range, exported as an LLM-friendly
  Markdown context document and as a designed PDF.
- **Community.** Opt-in, off by default, with body measurements behind a second
  separate opt-in.
- **Works offline.** Everything above except sign-in, the community feed and AI
  works with no connectivity. Changes queue and sync when you reconnect.

---

> **Prefer clicking through dashboards over running a CLI?** See
> [`SETUP_DASHBOARD.md`](SETUP_DASHBOARD.md) — the same setup (database
> tables, Google OAuth, Edge Functions) done entirely through
> supabase.com and console.cloud.google.com, no `supabase` CLI required.

## Quick start

```bash
npm install                 # installs dependencies
cp .env.example .env        # then fill in the two Supabase values
npm run verify              # typecheck + lint + tests
npx expo start --dev-client # needs a development build, see below
```

`npm install` is enough to run the test suite and the type checker. Supabase
credentials are only needed for sign-in, sync and AI.

---

## 1. Install dependencies

```bash
npm install
```

Node 20 or newer. The repository pins an `.npmrc` with `legacy-peer-deps=true`
because `expo-router` ships Radix UI web dependencies whose peer ranges lag
React 19.3; Expo's own resolution is authoritative.

Verify the toolchain:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # jest
npm run verify      # all three
```

---

## 2. Create the Supabase project

**Manual, in the dashboard.**

1. Go to <https://supabase.com/dashboard> and create a new project.
2. Choose a region close to you and set a database password.
3. Once provisioned, open **Project Settings → Data API** and copy the
   **Project URL**.
4. Open **Project Settings → API Keys** and copy the **publishable** key (shown
   as `anon` `public` on older dashboards).

Put both into `.env`:

```env
EXPO_PUBLIC_SUPABASE_URL=https://yourproject.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=eyJhbGciOi...
```

> The publishable key is safe to ship in the app. Row Level Security is what
> protects the data, and every table has it enabled.

The app runs without these: it falls back to local-only mode and the sign-in
screen says exactly what is missing rather than showing a button that cannot
work.

---

## 3. Run the database migrations

Install the Supabase CLI (<https://supabase.com/docs/guides/cli>), then:

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

That applies, in order:

| Migration | Contents |
| --- | --- |
| `20260101000000_initial_schema.sql` | 17 tables, UUID primary keys, foreign keys, check constraints, indexes, partial unique indexes |
| `20260101000001_row_level_security.sql` | RLS enabled and policies on every table |
| `20260101000002_community_views.sql` | The three controlled public projections |
| `20260101000003_conflict_triggers.sql` | Immutable-log protection and last-write-wins |

**Alternative (no CLI):** paste each file into the dashboard's **SQL Editor**
and run them in filename order.

To check it worked, run in the SQL Editor:

```sql
select tablename, rowsecurity from pg_tables
 where schemaname = 'public' order by tablename;
```

Every row must show `rowsecurity = true`.

### Local development database

```bash
supabase start        # Docker required
supabase db reset     # applies all migrations to the local database
```

---

## 4. Configure Google OAuth

This is the part with the most manual steps. Follow them in order.

### 4.1 Create the Google Cloud project

1. Go to <https://console.cloud.google.com/>.
2. Click the project picker → **New Project**.
3. Name it `WorkoutMaxxing` and create it.
4. Make sure it is the selected project before continuing.

### 4.2 Configure Google Auth Platform branding

This is what controls the name on Google's own consent screen. Getting it right
is why users see **WorkoutMaxxing** rather than your Supabase project name.

1. Go to **APIs & Services → OAuth consent screen** (newer consoles:
   **Google Auth Platform → Branding**).
2. Choose **External** user type, then **Create**.
3. Fill in:
   - **App name:** `WorkoutMaxxing` — this is the string shown as
     *"Continue to WorkoutMaxxing"*.
   - **User support email:** your email address.
   - **App logo:** upload `assets/images/icon.png` (1024x1024, generated by
     this repo). Google reviews logos; until it is approved the consent screen
     shows the app name without the logo, which is harmless.
   - **Application home page / privacy policy / terms:** optional while the app
     is in testing.
   - **Developer contact information:** your email address.
4. **Save and continue.**
5. On **Scopes**, click **Add or remove scopes** and select only:
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
   - `openid`

   These are the minimum for identity, email and profile. Do not add anything
   else — extra scopes trigger Google verification and are not used.
6. **Save and continue.**
7. On **Test users**, add the Google accounts you will sign in with while the
   app is unpublished. An app in *Testing* only admits listed test users.
8. **Save and continue → Back to dashboard.**

### 4.3 Create OAuth credentials

Supabase performs the OAuth exchange server-side, so you need a **Web
application** client — not an Android client.

1. **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. **Application type:** `Web application`.
3. **Name:** `WorkoutMaxxing Supabase`.
4. Under **Authorised redirect URIs**, add exactly:

   ```text
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```

   Find `<your-project-ref>` in your Supabase project URL.
5. **Create**, then copy the **Client ID** and **Client secret**.

### 4.4 Configure the Google provider in Supabase

1. Supabase dashboard → **Authentication → Sign In / Providers → Google**.
2. Toggle **Enable Sign in with Google**.
3. Paste the **Client ID** and **Client Secret** from step 4.3.
4. **Save**.

### 4.5 Configure redirect URLs and the Android deep link

1. Supabase dashboard → **Authentication → URL Configuration**.
2. **Site URL:** `workoutmaxxing://auth-callback`
3. **Redirect URLs** — add all of these:

   ```text
   workoutmaxxing://auth-callback
   com.workoutmaxxing.app://auth-callback
   exp://localhost:8081
   http://localhost:8081
   ```

   The last two are only needed for local development.

The matching Android intent filters are already declared in `app.json`, so
`workoutmaxxing://auth-callback` opens the app. Nothing to do there.

### 4.6 Test on a physical Android device

1. Build and install a development build (section 9).
2. Open the app and tap **Continue with Google**.
3. A Chrome Custom Tab opens with *"Continue to WorkoutMaxxing"* and your logo.
4. Choose an account. The tab closes and the app lands on the dashboard.
5. Force-stop the app and reopen it — you should still be signed in.
6. Turn on aeroplane mode and reopen — you should **still** be signed in and
   able to log sets.

**If it fails:**

| Symptom | Cause |
| --- | --- |
| `redirect_uri_mismatch` | The URI in step 4.3 does not exactly match your project ref |
| Browser opens then returns to sign-in | The deep link is not in Supabase's Redirect URLs (step 4.5) |
| `Access blocked: app not verified` | Your account is not in **Test users** (step 4.2.7) |
| Button does nothing | `.env` is missing or the app was not rebuilt after adding it |

> Google sign-in requires internet **the first time only**. After that the
> session is stored on the device and the app works offline.

---

## 5. WorkoutMaxxing branding

Branding is configured in three independent places, none of which inherit the
Supabase project name:

| Surface | Where it is set |
| --- | --- |
| Android app name, launcher icon, splash | `app.json` (`expo.name`, `expo.android.adaptiveIcon`, the `expo-splash-screen` plugin) |
| Google consent screen | Google Auth Platform → Branding (section 4.2) |
| In-app branding | `src/constants/config.ts` (`APP_NAME`, `APP_TAGLINE`) and `src/constants/theme.ts` |

Icons, adaptive-icon layers, the splash mark, the notification icon and the
favicon are **generated** from the geometry and palette in
`scripts/generate-assets.mjs`:

```bash
npm run assets:generate
```

Change the palette or the chevron geometry in that script and re-run it to
rebrand everything consistently.

---

## 6. Add Gemini credentials

**The Gemini API key is never part of the app.** It lives only in Supabase Edge
Function secrets, and the mobile bundle has no code path that reads it — there
is a test (`tests/privacy.test.ts`) that fails the build if one is ever added.

1. Get a key from <https://aistudio.google.com/apikey>.
2. Set it as an Edge Function secret:

```bash
supabase secrets set GEMINI_API_KEY=your-key-here
supabase secrets set GEMINI_MODEL=gemini-2.5-flash
```

Or: dashboard → **Edge Functions → Secrets**.

| Secret | Required | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Server-side only |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.5-flash` |

`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are injected into Edge Functions
automatically; you do not set those. The service-role key is not used anywhere
in this project.

---

## 7. Deploy the Edge Functions

```bash
supabase functions deploy analyze-workout-plan
supabase functions deploy review-plan-day
supabase functions deploy generate-weekly-report
supabase functions deploy analyze-date-range
```

Or all at once:

```bash
supabase functions deploy
```

Each function:

- requires a valid JWT at the gateway (`verify_jwt = true` in
  `supabase/config.toml`) **and** verifies the token itself;
- derives the user id from the verified token, never from the request body;
- reads training history through an RLS-scoped client, so it can only ever see
  the caller's own rows;
- validates the model's JSON before returning it.

Run them locally with:

```bash
supabase functions serve --env-file ./supabase/.env.local
```

### Keeping the functions' exercise metadata in sync

The functions resolve `exercise_id` to muscle groups using a generated file. If
you edit `src/data/exercises.json`, regenerate it:

```bash
npm run exercises:sync
```

---

## 8. Run the app locally

This app uses native modules (SQLite, notifications, haptics, the date picker),
so **Expo Go will not work**. You need a development build.

```bash
npm run start      # Metro, with --dev-client
```

Then open the app on a device that has a development build installed.

---

## 9. Install a development build

### Using EAS (no Android Studio needed)

```bash
npm install -g eas-cli
eas login
eas init                 # adds extra.eas.projectId to app.json
eas build --platform android --profile development
```

Download the resulting `.apk` and install it on your device.

### Building locally (needs Android Studio + JDK 17)

```bash
npx expo run:android
```

This generates the `android/` directory and installs a debug build on a
connected device or emulator.

---

## 10. Generate the production APK

```bash
eas build --platform android --profile preview
```

The `preview` profile in `eas.json` produces an **installable `.apk`**:

```json
{
  "preview": {
    "distribution": "internal",
    "android": { "buildType": "apk" }
  }
}
```

Other profiles:

| Profile | Output | Use |
| --- | --- | --- |
| `development` | `.apk`, dev client | Day-to-day development |
| `preview` | `.apk` | Sideload onto a device |
| `production` | `.aab` | Play Store upload |
| `production-apk` | `.apk` | A release build you install directly |

**Before your first build**, run `eas init` — it writes `extra.eas.projectId`
into `app.json`. EAS will also offer to generate an Android keystore; accept it
and let EAS manage it unless you have your own.

---

## 11. Install the APK on an Android phone

**Over the air (easiest):** EAS prints a QR code and a URL when the build
finishes. Open it on the phone, download, and tap the file. Allow
*"Install unknown apps"* for your browser when prompted.

**Over USB:**

```bash
adb install -r path/to/workoutmaxxing.apk
```

**Checklist after installing:**

1. The launcher shows **WorkoutMaxxing** with the lime "W" icon.
2. Sign in with Google works and the consent screen says *WorkoutMaxxing*.
3. Grant notification permission when Settings → Weekly reminder asks.
4. Plan a day, start the workout, log a set — the rest timer starts on its own.
5. Enable aeroplane mode and log more sets. The badge reads **Offline**.
6. Disable aeroplane mode. The badge goes to **Synced** within a few seconds.

---

## 12. Which steps require manual dashboard configuration

Everything else in this README is a command. These are not:

| Step | Where | Why |
| --- | --- | --- |
| Create the Supabase project | Supabase dashboard | Provisions the database |
| Copy URL + publishable key | Supabase → Settings | Goes into `.env` |
| Create the Google Cloud project | Google Cloud Console | Owns the OAuth client |
| Configure consent-screen branding | Google Auth Platform → Branding | Sets the name, logo and support email users see |
| Create the OAuth web client | Google Cloud → Credentials | Produces the client id/secret |
| Enable the Google provider | Supabase → Authentication → Providers | Supabase performs the token exchange |
| Set Site URL + Redirect URLs | Supabase → Authentication → URL Configuration | Lets the deep link complete sign-in |
| Add Google test users | Google Auth Platform → Audience | Required while the app is unpublished |
| Create an EAS account / run `eas init` | <https://expo.dev> | Needed to build the APK |

---

## Architecture

```text
workoutmaxxing/
├── app/                      Expo Router routes (screens only)
│   ├── (auth)/sign-in.tsx
│   ├── (tabs)/               Home · Plan · Train · Progress · Community
│   ├── plan/[date].tsx       Day planner, with the AI day check
│   ├── plan/review.tsx       AI review of a whole week
│   ├── workout/              Set logging, cardio, summary
│   ├── reports/              Report generator and exports
│   ├── community/            Composer, post detail, public profile
│   ├── profile/              Settings and sync diagnostics
│   └── prs.tsx               Personal-record history
│
├── src/
│   ├── components/           Design system; `anatomy/` holds the figure engine
│   ├── features/             Workflow logic (planner, sleep, reports, community)
│   ├── database/
│   │   ├── sqlite/           Connection, schema, migrations
│   │   ├── repositories/     All SQL lives here; screens never query directly
│   │   └── sync/             Outbox, record persistence, sync engine
│   ├── services/             Supabase client, auth, AI, notifications
│   ├── providers/            Auth, sync and toast context
│   ├── hooks/                Data loading, rest timer
│   ├── data/exercises.json   The editable exercise catalogue
│   ├── constants/            Theme, config, muscle metadata
│   ├── types/                Shared domain types
│   └── utils/                Pure logic: dates, sleep, calories, PRs, charts
│
├── supabase/
│   ├── migrations/           Version-controlled SQL
│   ├── functions/            Four Deno Edge Functions + shared modules
│   └── config.toml
│
├── tests/                    201 tests across 10 suites
├── scripts/                  Asset generation, catalogue sync
└── assets/images/            Generated icons and splash
```

### Offline-first design

SQLite is the primary store. Every write lands there first, inside a
transaction that also appends an outbox entry — so a saved set is always a
queued set.

- **Device-generated UUIDs.** Every row's primary key is created on the device
  before it touches the network, which makes every push an idempotent upsert. A
  request that times out and is retried converges on the same row.
- **A persistent outbox.** One entry per changed record (repeated edits
  coalesce). Entries are removed only on confirmed success; a failure increments
  an attempt counter and schedules an exponential backoff.
- **Sync triggers.** Connectivity returning, the app foregrounding, a manual
  tap, and a debounced nudge after a local write.
- **Conflict resolution.** Workout logs (`workout_sets`, `personal_records`)
  are immutable — pushed with `ON CONFLICT DO NOTHING` and protected by a
  Postgres trigger, so recorded history is never silently rewritten. Editable
  records use last-write-wins on a client-supplied `updated_at`, enforced by a
  trigger that discards stale updates.
- **Pull never clobbers local work.** Rows with un-pushed local changes are
  skipped.
- **Status.** The badge distinguishes *Synced*, *Offline*, *Sync pending*,
  *Syncing* and *Sync failed*, and Settings lists what is still queued, per
  table.

### What the numbers mean

| Metric | Basis | Honesty |
| --- | --- | --- |
| Sets, reps, weight, rest | Entered or measured at the time | Recorded |
| Volume | `effective load x reps`, accounting for bodyweight and assisted exercises | Recorded (derived) |
| Working sets per muscle group | 1.0 for the primary group, 0.5 for each other group worked | Recorded (derived) |
| Calories | ACSM MET equation, **net of resting metabolism**, time under load only. Cardio estimated per segment | Estimated, always shown with `~` |
| Estimated 1RM | Epley, only for sets of ≤12 reps | Estimated |
| Recovery indicator | Deterministic score over sessions, sets, muscle-group spacing and sleep | Estimated, with every deduction traced to its number |
| AI observations | Gemini, from the above | Interpretation, labelled as such |

Calorie figures are deliberately conservative: they subtract resting metabolism
and exclude rest periods, and the cardio and strength figures cover disjoint
spans of time so the daily total cannot double-count.

### Exercise illustrations

Each exercise card renders an anatomical figure with that exercise's primary
muscles in lime and secondary muscles in amber, generated from the exercise's
own metadata (`src/components/anatomy/`). Incline and flat presses genuinely
render differently. It needs no network and no licensed artwork.

If you license proper 3D anatomical renders, drop them into
`assets/exercises/` and register them in `ILLUSTRATION_REGISTRY` in
`src/components/ExerciseIllustration.tsx` — local files and cached remote URLs
both take precedence, and anything missing falls back to the generated figure.
No stock photography is bundled and nothing shows a broken image.

### Privacy

- Every table has RLS; a user can only read and write their own rows.
- Private data — body weight, body fat, sleep, plans, sessions, sets, records,
  cardio, AI analyses — has **no** cross-user read path at all.
- The community is opt-in and off by default. Even a public profile shares
  nothing until a specific switch is turned on, and body measurements need a
  second, separate opt-in.
- Cross-user reads go only through three views that project a fixed column
  list. Email addresses appear in none of them.
- `tests/privacy.test.ts` asserts all of the above against the migration files,
  so a policy cannot be quietly dropped.

---

## Testing

```bash
npm test                 # 201 tests, 10 suites
npm test -- --coverage
```

| Suite | Covers |
| --- | --- |
| `sleep` | Midnight crossing (both spec scenarios), invalid sequences, wake-date attribution |
| `cardio` | Segment sums, per-segment calories, no double counting, MET interpolation |
| `pr` | New maxima, no false positives, rep records, estimated 1RM, re-sync safety |
| `calories` | ACSM equation, net-of-rest, bodyweight and assisted load normalisation |
| `date` | Local-date handling, week boundaries, DST |
| `recovery` | Score thresholds, traceable reasons, honest handling of missing data |
| `planner` | Plan persistence, rest days, 1–2 groups, AI suggestions never auto-apply |
| `offlineSync` | Offline logging, restart persistence, retries, lost responses, immutability, tombstones |
| `reports` | Markdown correctness, `Not recorded`, PDF self-containment and escaping |
| `privacy` | Sharing defaults, metric sanitisation, AI validation, RLS and secret audits |

The database tests run against **real SQLite** (`node:sqlite`), executing the
actual migrations and the actual SQL rather than a stub.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `Supabase is not configured` on the sign-in screen | `.env` missing or app not restarted after editing it |
| Sign-in opens the browser then returns to sign-in | Deep link missing from Supabase Redirect URLs (4.5) |
| Weekly reminder never fires | Notification permission not granted; check Settings → Weekly planning reminder |
| Sync badge stuck on *Sync failed* | Open Settings — it lists what is queued and the error. Data is safe; tap **Sync now** |
| AI review says unavailable | Offline, or `GEMINI_API_KEY` not set as an Edge Function secret |
| `expo start` fails on peer dependencies | Ensure `.npmrc` is present, then `rm -rf node_modules && npm install` |

---

## Licence

Unlicensed / private project. The exercise catalogue, the anatomy figures and
the generated icons are original to this repository.
