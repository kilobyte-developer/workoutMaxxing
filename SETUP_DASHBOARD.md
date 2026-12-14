# WorkoutMaxxing — dashboard-only setup guide

Everything below is done by clicking through **supabase.com** and
**console.cloud.google.com** in a browser. No Supabase CLI, no `supabase`
command, no Deno install. The only local command you'll run is the Expo build
command at the very end, to produce the APK.

If you've already done a step (your `.env` already has the Supabase keys, and
you've already set `GEMINI_API_KEY` as an Edge Function secret), skip straight
to the next unchecked one. The steps are independent of each other except
where noted, so you can do them in any order — but going top to bottom is the
easiest path.

---

## ✅ Already done (per your message)

- [x] `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are
      in your `.env`.
- [x] `GEMINI_API_KEY` is set as a Supabase Edge Function secret.

That means **Step 1** (create the project) and the credential half of
**Step 5** (Gemini secret) are done. You still need the database tables
(Step 2), the Edge Functions themselves deployed (Step 5), and Google sign-in
(Step 3–4) before the app is fully functional.

---

## Step 1 — Supabase project *(skip — already done)*

Dashboard: <https://supabase.com/dashboard>

If you ever need to double check your values:
**Project → Project Settings → Data API** (URL) and
**Project → Project Settings → API Keys** (publishable key).

---

## Step 2 — Create the database tables (SQL Editor)

This project ships 5 migration files. You'll paste each one into the
dashboard's SQL Editor and run it, in order. This is the one step order
genuinely matters for — each file depends on tables or functions the previous
one created.

1. Open your project at <https://supabase.com/dashboard>.
2. In the left sidebar, click **SQL Editor**.
3. Click **+ New query**.
4. Open each file below on your computer, copy its **entire contents**, paste
   into the editor, and click **Run** (or press `Ctrl+Enter` / `Cmd+Enter`).
   Wait for "Success. No rows returned" before moving to the next file.

Run these **in this exact order**:

| # | File | What it creates |
|---|------|------------------|
| 1 | `supabase/migrations/20260101000000_initial_schema.sql` | 17 tables: profiles, check-ins, sleep, plans, sessions, sets, PRs, cardio, AI recommendations, community posts/comments/likes |
| 2 | `supabase/migrations/20260101000001_row_level_security.sql` | Row Level Security policies — every private table locked to its own owner |
| 3 | `supabase/migrations/20260101000002_community_views.sql` | The 3 read-only views that power the public community feed |
| 4 | `supabase/migrations/20260101000003_conflict_triggers.sql` | Triggers: workout logs can never be silently rewritten; edits use last-write-wins |
| 5 | `supabase/migrations/20261213000000_cardio_segment_steps.sql` | Adds `steps` to `cardio_segments`, so automatically captured step counts sync instead of staying on the device |

**Verify it worked.** Paste this into a new SQL Editor query and run it:

```sql
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
```

You should see 17 rows, every one with `rowsecurity` = `true`. If any file
produced a red error banner instead of "Success", stop and re-check that you
pasted the *whole* file — a half-pasted migration is the most common cause.

You can also browse the result visually afterward:
**left sidebar → Table Editor** — you should see all 17 tables listed.

---

## Step 3 — Create the Google Cloud project and OAuth client

This step produces the **Client ID** and **Client Secret** that Step 4 needs.

### 3.1 Create the project

1. Go to <https://console.cloud.google.com/>.
2. Top bar → project picker → **New Project**.
3. Name: `WorkoutMaxxing`. Click **Create**.
4. Wait for the notification that it's ready, then use the project picker
   again to make sure `WorkoutMaxxing` is the **active** project (its name
   shows in the top bar).

### 3.2 Configure the consent screen branding

This is what makes Google's sign-in page say **"Continue to WorkoutMaxxing"**
instead of your Supabase project's internal name.

1. Left menu → **APIs & Services → OAuth consent screen**
   (on newer consoles this is **Google Auth Platform → Branding**).
2. If asked for a user type, choose **External**, then **Create**.
3. Fill in:
   - **App name**: `WorkoutMaxxing`
   - **User support email**: your email address
   - **App logo**: upload `assets/images/icon.png` from this repo
     (1024×1024, already generated — the lime "W" mark). Google reviews
     logos asynchronously; until approved, the consent screen just shows the
     name without the logo, which is harmless for testing.
   - **App domain** fields (home page, privacy policy, terms): leave blank —
     optional while the app is unpublished.
   - **Developer contact information**: your email address.
4. **Save and Continue.**
5. On the **Scopes** page, click **Add or Remove Scopes** and check only:
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`
   - `openid`

   Don't add anything else. Click **Update**, then **Save and Continue**.
6. On **Test users**, click **+ Add Users** and add every Google account you
   intend to sign in with (including your own) while the app is in testing
   mode — Google blocks sign-in for accounts not on this list.
7. **Save and Continue → Back to Dashboard.**

### 3.3 Create the OAuth client

Supabase does the token exchange on its own server, so you need a **Web
application** credential — not an Android one, even though the app is Android.

1. Left menu → **APIs & Services → Credentials**.
2. **+ Create Credentials → OAuth client ID**.
3. **Application type**: `Web application`.
4. **Name**: `WorkoutMaxxing Supabase`.
5. Under **Authorized redirect URIs**, click **+ Add URI** and enter exactly:

   ```
   https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback
   ```

   Replace `YOUR-PROJECT-REF` with the subdomain from your
   `EXPO_PUBLIC_SUPABASE_URL` (the part before `.supabase.co`).

6. Click **Create**. A dialog shows your **Client ID** and **Client Secret** —
   copy both now (you can always come back via Credentials → click the
   client's name).

---

## Step 4 — Enable Google sign-in in Supabase

1. Supabase dashboard → left sidebar → **Authentication**.
2. Click **Sign In / Providers** (or **Providers**, depending on your
   dashboard version).
3. Find **Google** in the list and click it to expand.
4. Toggle **Enable Sign in with Google** on.
5. Paste the **Client ID** and **Client Secret** from Step 3.3.
6. Click **Save**.

### Configure the redirect URLs and the Android deep link

1. Still in **Authentication**, click **URL Configuration**.
2. **Site URL**, set to:

   ```
   workoutmaxxing://auth-callback
   ```

3. **Redirect URLs** — add each of these as a separate entry:

   ```
   workoutmaxxing://auth-callback
   com.workoutmaxxing.app://auth-callback
   exp://localhost:8081
   http://localhost:8081
   ```

   (The last two only matter if you run the app via `npx expo start` during
   development — add them anyway, there's no downside.)

4. Click **Save**.

The Android side of the deep link (the intent filters that make
`workoutmaxxing://auth-callback` open this specific app) is already declared
in `app.json` — nothing to configure there.

**You're done with Google OAuth.** Section "Testing it" at the bottom covers
how to confirm it works once you have the app installed.

---

## Step 5 — Deploy the AI Edge Functions (dashboard editor)

The app calls four server-side functions so the Gemini key never reaches the
device. You already set the `GEMINI_API_KEY` secret — this step deploys the
function *code* that uses it.

> **Why a "dashboard bundle" file?** The Supabase dashboard's function editor
> deploys one file per function with no shared folder across functions. This
> repo's real source is split into reusable modules under
> `supabase/functions/_shared/`, so for dashboard deployment each function has
> a second, generated file — `dashboard-bundle.ts` — that inlines everything
> it needs into one paste-able file. You deploy the **bundle**, not the
> modular source; functionally they're identical.

Repeat these sub-steps **four times**, once per function:

| Function name (exact) | File to paste |
|---|---|
| `analyze-workout-plan` | `supabase/functions/analyze-workout-plan/dashboard-bundle.ts` |
| `review-plan-day` | `supabase/functions/review-plan-day/dashboard-bundle.ts` |
| `generate-weekly-report` | `supabase/functions/generate-weekly-report/dashboard-bundle.ts` |
| `analyze-date-range` | `supabase/functions/analyze-date-range/dashboard-bundle.ts` |

### For each one:

1. Supabase dashboard → left sidebar → **Edge Functions**.
2. Click **Deploy a new function** (or **Create a function**).
3. Choose **Via editor** / **Create blank function** (not a template).
4. **Name** the function **exactly** as shown in the table above — the app
   calls it by this name and will get a 404 if it doesn't match.
5. Delete whatever placeholder code is in the editor.
6. Open the matching `dashboard-bundle.ts` file on your computer, select all,
   copy, and paste it into the dashboard editor — replacing everything.
7. Click **Deploy** (or **Save and Deploy**).
8. Wait for the status to show **Active** / green.

After all four are deployed, open **Edge Functions** in the sidebar — you
should see exactly four functions listed, each **Active**.

### Confirm the Gemini secret is visible to them

1. **Edge Functions → Secrets** (or **Manage secrets**).
2. Confirm `GEMINI_API_KEY` is listed. You said you already set this — good.
3. Optional: add `GEMINI_MODEL` the same way if you want a model other than
   the default (`gemini-2.5-flash`). If you skip this, the functions use the
   default automatically.

> Secrets apply to every function in the project — you only set them once,
> not per-function.

### Quick smoke test (optional but recommended)

1. Open any one of the four functions in the dashboard.
2. Click its **Invoke** / **Test** tab if present, or check the **Logs** tab
   after the app has called it once.
3. A call with no `Authorization` header should return a `401` with
   `"Missing bearer token."` — that's correct behaviour (proves the function
   is actually checking identity rather than trusting the request).

### Keeping the bundles in sync if you ever edit the functions

If you (or I, in a future session) change anything under
`supabase/functions/_shared/` or any function's `index.ts`, regenerate the
dashboard bundles before re-pasting them:

```bash
npm run functions:bundle
```

This rewrites every `dashboard-bundle.ts` file from the current source.
You don't need to run this now — the bundles already in the repo match the
current code.

---

## Step 6 — Build the installable APK

This is the one step that needs a terminal, because APK builds run on Expo's
build servers via the `eas` CLI — there's no dashboard button for it. Nothing
here touches Supabase.

```bash
npm install -g eas-cli
eas login                 # opens your browser to sign in / create an Expo account
eas init                  # one-time: links this project to your Expo account
eas build --platform android --profile preview
```

`eas init` and the first `eas build` will ask a couple of yes/no questions
(generate a keystore, etc.) — accepting the defaults is fine. When the build
finishes, EAS prints a QR code and a download link. Open that link on your
Android phone and install the `.apk` (allow "install unknown apps" for your
browser if prompted).

---

## Testing it end-to-end on the phone

1. Launch **WorkoutMaxxing** — you should see the lime "W" splash, then the
   sign-in screen (no "Supabase not configured" warning, since your `.env` is
   filled in).
2. Tap **Continue with Google**. The consent screen should say
   *"Continue to WorkoutMaxxing"* with your logo (or just the name, if the
   logo is still pending Google's review).
3. Choose a **test user** account (one you added in Step 3.2.6) — any other
   Google account will be blocked with "Access blocked: app not verified".
4. You should land on the Home dashboard, signed in.
5. Force-stop the app from Android settings and reopen it — you should still
   be signed in, with no second sign-in prompt.
6. Turn on **aeroplane mode**, plan a day, start a workout, log a set — it
   should save instantly and the status badge should read **Offline**.
7. Turn aeroplane mode back off — the badge should flip to **Synced** within
   a few seconds.
8. Plan a full week with at least one exercise, then tap
   **Analyse my week with AI** — within a few seconds you should get a
   summary and (if your history has anything to comment on) suggestions. If
   this instead shows an error, re-check Step 5: the function name must match
   exactly, and the `GEMINI_API_KEY` secret must be set.

If anything in steps 2–4 fails, see the **Troubleshooting** table in
`README.md` — it's keyed to exact symptoms (`redirect_uri_mismatch`, "Access
blocked", etc.) and which step above to re-check.
