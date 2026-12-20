# Lessons Learned — Siraty CV

A concise, reusable engineering reference of real bugs encountered and fixed in `siraty-cv`, their root causes, exact solutions, and prevention rules for future projects.

---

## 1. CSS / Tailwind Conflicts (Unloaded Utility Classes)
- **Issue / Symptom:** Components (`FormEditor.jsx`, `ImportCvModal.jsx`, `ResumePreview.jsx`, `App.jsx`) used Tailwind classes (`w-3.5 h-3.5`, `flex items-center gap-2`, `space-y-3`, `mb-0`, `text-rose-500`, `animate-spin`), but icons rendered unstyled/oversized and layouts collapsed.
- **Root Cause:** Tailwind CSS was never installed or imported in `src/app/layout.jsx`—only `index.css`, `community.css`, and `social.css` were loaded. Only a few scoped selectors (e.g., `.modal-card .w-4`) existed, leaving everything else unstyled.
- **Exact Fix / Pattern to Reuse:** Replace ad-hoc utility classes with explicit semantic classes in `src/styles/index.css`:
  ```css
  .icon-xs { width: 0.75rem; height: 0.75rem; flex-shrink: 0; }
  .icon-sm { width: 0.875rem; height: 0.875rem; flex-shrink: 0; }
  .icon-md { width: 1rem; height: 1rem; flex-shrink: 0; }
  .icon-lg { width: 1.25rem; height: 1.25rem; flex-shrink: 0; }
  .subcard-stack { display: flex; flex-direction: column; gap: 0.75rem; }
  .item-subcard-actions { display: flex; align-items: center; gap: 0.25rem; flex-shrink: 0; }
  ```
- **Prevention Rule:** Never write Tailwind utility classes in JSX unless Tailwind is configured in the build pipeline; otherwise, define semantic CSS classes alongside the component.

---

## 2. `z-index` & Modal Layering
- **Issue / Symptom:** Modals (`.modal-backdrop` and Pro modals) could appear behind `.dock`, `.toast-host`, or `.support-toast`.
- **Root Cause:** Hardcoded magic `z-index` numbers scattered across `index.css`, `social.css`, and `community.css` without a shared stacking scale.
- **Exact Fix / Pattern to Reuse:** Centralize stacking layers with CSS custom properties in `:root`:
  ```css
  :root {
    --z-navbar: 40;
    --z-dock: 80;
    --z-toast: 90;
    --z-support-toast: 96;
    --z-modal: 100;
    --z-modal-pro: 110;
  }
  ```
- **Prevention Rule:** Define a single `:root` z-index token scale for navbars, floating docks, toasts, and modals; never use arbitrary `z-index` literals.

---

## 3. Responsive / Mobile Overflow, Sticky Offsets, & A4 Preview Scaling
- **Issue / Symptom:**
  1. `.editor-column` and `.mobile-tab-switch` overlapped or stuck incorrectly under the navbar on scroll/mobile.
  2. On mobile (`<= 920px`), the `210mm` (`794px`) A4 preview was clipped on the left/right at `0.75` zoom.
  3. Scaled `.preview-scaler` left blank space or misaligned with `transform: scale(zoom)`.
- **Root Cause:**
  1. Hardcoded navbar height assumptions instead of measuring the dynamic `.navbar-container` height.
  2. Fixed `0.75` mobile zoom (`794 * 0.75 = 595px`) exceeded `375px` phone viewports.
  3. `transform: scale()` scales visually without changing layout box height unless the wrapper tracks `sheetHeight * zoom`.
- **Exact Fix / Pattern to Reuse:**
  - Measure `.navbar-container` with `ResizeObserver` in `Navbar.jsx` and set `--navbar-h` on `document.documentElement`, then use `top: var(--navbar-h)` and `height: calc(100dvh - var(--navbar-h))`.
  - Compute mobile initial zoom dynamically to fit viewport width:
    ```js
    if (window.innerWidth <= 920) {
      const available = Math.max(260, window.innerWidth - 36);
      return Math.max(0.35, Math.min(0.75, Number((available / 794).toFixed(2))));
    }
    ```
  - Measure the unscaled A4 sheet height with `ResizeObserver` and apply `width: Math.round(794 * zoom)` and `height: Math.round(sheetHeight * zoom)` on `.preview-scaler` with `transformOrigin: 'top left'`.
- **Prevention Rule:** Measure dynamic sticky headers with `ResizeObserver` into a CSS variable, and always compute mobile scale-to-fit from `window.innerWidth` for fixed-width canvases (like A4).

---

## 4. Async State Overwrites & Request Races During Uploads
- **Issue / Symptom:** Typing in form fields while a profile photo was compressing/uploading caused `handlePhotoUpload` to overwrite the user's recent edits; rapid re-uploads or unmounts could also apply stale results.
- **Root Cause:** `handlePhotoUpload` used a stale closure (`onChange({ ...data, personal: { ...data.personal, photoUrl } })`) instead of a functional updater, and had no request cancellation/mount guard.
- **Exact Fix / Pattern to Reuse:**
  - Pass `updateData` directly (`onChange={updateData}`) so `FormEditor` can use functional updaters `onChange((prev) => ({ ...prev, personal: { ...prev.personal, photoUrl: compressedDataUrl, showPhoto: true } }))`.
  - Track `photoUploadRequestRef` + `isMountedRef` (`useEffect` cleanup) and disable upload/remove buttons while `isUploadingPhoto` is `true`.
- **Prevention Rule:** Always use functional state updaters (`prev => ...`) and a request-ID / mounted ref guard whenever applying async results (compression, uploads, fetches) to shared form state.

---

## 5. Banner / Avatar Field Preservation on Form Submit
- **Issue / Symptom:** In `ProfileForm.jsx`, removing the avatar and clicking Save wiped `banner_url`; setting both avatar and `banner_url` together failed to save `banner_url` on the first click.
- **Root Cause:** `setIsPending(true)` ran before `await setAvatar(...)` / `await removeAvatar(...)`, and `<input name="banner_url" disabled={... || isPending} />` became `disabled`. When `new FormData(formEl)` ran afterward, browsers **exclude disabled inputs from `FormData`**, so `updateProfile` received `null`/`''` and cleared `banner_url`.
- **Exact Fix / Pattern to Reuse:**
  - Capture `const formData = new FormData(formEl)` **at the very start of `handleSubmit`** before setting `isPending(true)`, and explicitly preserve controlled values (`formData.set('banner_url', bannerUrlValue)`).
  - Use `readOnly={isPending}` instead of `disabled={isPending}` on inputs that must be submitted.
- **Prevention Rule:** Never disable form inputs during `isPending` before constructing `FormData`; use `readOnly` or capture `FormData` before `setIsPending(true)`.

---

## 6. Notification Read-State Persistence
- **Issue / Symptom:** Notification read/seen state in `NotificationBell.jsx` and `NotificationsPageClient.jsx` drifted across tabs/devices because it relied solely on `localStorage`.
- **Root Cause:** Client-only `localStorage` state does not sync with server/database state.
- **Exact Fix / Pattern to Reuse:** Persist read state on the server via API/server actions and reconcile client badge counts from server responses.
- **Prevention Rule:** Store user-facing read/seen flags in the database; treat `localStorage` only as an optimistic cache or UI preference.

---

## 7. PNG Export Offscreen Cloning (`handleExportPng`)
- **Issue / Symptom:** Exporting CV to PNG captured the zoomed/scaled preview, included `.a4-page-break-line` overlays, and skipped custom fonts (`skipFonts: true`).
- **Root Cause:** Running `html-to-image` directly on the live DOM node inside `.preview-scaler` inherited CSS `transform: scale(...)`, `box-shadow`, and editor-only overlays.
- **Exact Fix / Pattern to Reuse:** Await `document.fonts?.ready`, clone the sheet into an offscreen container (`position: fixed; left: -10000px; width: 210mm;`), reset `transform: none` / `boxShadow: none`, remove `.a4-page-break-line` from the clone, export at `pixelRatio: 2`, and remove the container in `finally`.
- **Prevention Rule:** Always export DOM-to-image from a clean offscreen clone at `1:1` target dimensions with editor-only overlays stripped.

---

## 8. Unused / Dead CSS & Duplicate Rules
- **Issue / Symptom:** Duplicate `@media print` rules in `index.css` vs `print.css`, overlapping styles between `community.css` and `social.css`, and dead `.a4-page-break-line` / unused `<AdBanner />` slots across pages.
- **Root Cause:** Iterative patches added new stylesheets/rules without consolidating or pruning obsolete selectors.
- **Exact Fix / Pattern to Reuse:** Keep one authoritative `@media print` block, remove unused components/slots (`AdBanner` imports and `.a4-page-break-line` overlays) when retired, and verify with `oxlint` + `next build`.
- **Prevention Rule:** When replacing a UI pattern or print rule, delete the old rule/import in the same commit instead of overriding it with `!important`.

---

## Missing / Subtle Edge Cases

### 9. Appeal / Ticket ID Generation & Moderation Gaps
- **Issue / Symptom:**
  1. Appeal tickets showed full 36-char UUIDs (`9782908`), making them hard to read/reference.
  2. `extractCvModerationText` truncated to 6000 chars for both local regex and AI checks, letting profanity past 6000 chars or inside `email` slip through (`39fdbaa`, `0e0c707`), while `/نيك/` false-flagged valid Arabic words like `تكنيك` and `/(.)\1{11,}/` flagged `---` dividers.
- **Root Cause:** Truncation intended for AI token limits was reused for local regex scanning, and regex patterns lacked Arabic word boundaries and punctuation exclusions.
- **Exact Fix / Pattern to Reuse:** Use short 8-char CV IDs in user-facing appeal UI (`9782908`), run local moderation on the **full** text (including `email`), truncate only for the AI payload, and exclude punctuation/tatweel (`ـ`) from repetition checks (`0e0c707`).
- **Prevention Rule:** Never reuse AI prompt truncation on local validation/moderation checks, and always test regexes against both Arabic/English legitimate terms and formatting characters.

### 10. Auth / Session / RLS Edge Cases & Stale User State
- **Issue / Symptom:**
  1. `createResumeSnapshot` threw `TypeError` because it destructured `user` from `requireUser()` (which returns `{ supabase, userId }`) and didn't verify `resumes.id` ownership (`0e0c707`).
  2. `loadAdminTickets` relied on page-level auth instead of guarding inside the server helper (`0e0c707`).
  3. Banned users could still post in Q&A/Collections, users could set `is_featured` or attach private `resume_id`s to collections, and `Weekly Spotlight` / `Q&A` triggers allowed XP farming via delete+re-insert (`62cfe27`).
- **Root Cause:** Trusting caller-level guards or client UI hiding instead of enforcing `public.can_post()`, ownership, and idempotency inside RLS policies, SQL triggers, and server helpers.
- **Exact Fix / Pattern to Reuse:** Enforce `requireAdmin()` inside admin data loaders, verify `user_id` ownership on every mutation, add `public.can_post()` to all user-generated content RLS policies, and use ledger/unique-key tracking for XP rewards (`62cfe27`, `0e0c707`).
- **Prevention Rule:** Enforce authorization, ban checks (`can_post()`), and anti-abuse limits at the **database/RLS and server-action boundary**, never only in UI components.

### 11. Multi-Step Form / Save Race Conditions & Browser Cache
- **Issue / Symptom:**
  1. Unsaved `banner_url` edits persisted across page refresh via browser form-cache (`366d328`), while saved `banner_url` didn't appear after refresh without `revalidatePath('/settings')` (`660cb78`) and explicit `select('banner_url, banner_theme, status_badge')` (`fc6b399`).
  2. `MessagesWorkspace` replaced the inbox list with `[]` on transient RPC errors (`0e0c707`).
- **Root Cause:** Mixing browser form-autocomplete, missing server revalidation/select columns, and overwriting state with empty fallbacks on network errors.
- **Exact Fix / Pattern to Reuse:** Set `autoComplete="off"` on controlled settings inputs that shouldn't cache unsaved edits, call `revalidatePath` after profile mutations, and keep previous state on transient RPC failures.
- **Prevention Rule:** Pair every server mutation with `revalidatePath` + complete `select()` columns, and never overwrite existing client data with `[]` on a failed fetch.

### 12. Suppressed Lint / TS Warnings & Workarounds
- **Issue / Symptom:** `oxlint` currently reports 4 pre-existing warnings (`ProfileForm.jsx` `set-state-in-effect`, unused `FileText` in `ResumePreview.jsx`, unused `ResumeCard` in `profile/[username]/page.jsx`, unused `weeklySpotlight` in `community/page.jsx`). Earlier `6f7a6f1` also added `skipFonts: true` as a workaround for cross-origin font CSS in `html-to-image`, which broke exported typography until `84807c4` replaced it with `await document.fonts?.ready`.
- **Root Cause:** Leaving unused imports/variables behind after refactors and using quick flags (`skipFonts: true`) instead of fixing the async lifecycle.
- **Exact Fix / Pattern to Reuse:** Clean up unused imports in the same PR and await `document.fonts?.ready` before DOM-to-image capture.
- **Prevention Rule:** Treat `oxlint` warnings as technical debt to clean up, and avoid disabling core features (like fonts) as permanent workarounds.

### 13. Leftover Tool / Config Files & Environment Assumptions
- **Issue / Symptom:** Untracked local AI/tooling files (`.claude/`, `AGENTS.md`) sit in the working tree; optional env vars (`NEXT_PUBLIC_ADSENSE_ID`, `PRO_UNLOCK_SECRET`, `VIEW_HASH_SALT`) silently switch features into preview/fallback modes when unset.
- **Root Cause:** Local agent tooling files weren't gitignored, and production env assumptions weren't asserted at startup.
- **Exact Fix / Pattern to Reuse:** Keep `.claude/` and local agent scratch files out of commits (`git add src/`), and document required production env vars (`NEXT_PUBLIC_ADSENSE_ID`, `PRO_UNLOCK_SECRET`, `VIEW_HASH_SALT`) in `.env.example`.
- **Prevention Rule:** Add local AI/editor directories to `.gitignore`, and explicitly surface/validate production-required environment variables rather than silently falling back.

### 14. Vercel Deployment Pitfalls & Unreachable Third-Party APIs
- **Issue / Symptom:**
  1. The production site kept showing `fetch failed` and an empty catalog even after "fixing" the code and clicking **Redeploy** in Vercel.
  2. `Jikan` (`api.jikan.moe`) timed out from the local network and failed on Vercel too, so the old Jikan-only catalog page rendered `fetch failed` + "No anime found".
  3. Deployment URLs (`anime-xxx.vercel.app`, branch aliases) returned a Vercel **Login** page instead of the app because Deployment Protection (`vercel_authentication`) was enabled.
- **Root Cause:**
  1. Vercel's **Redeploy** rebuilds the *same old commit* of the selected deployment (e.g. `Initial commit`) — it does NOT deploy the latest `main`. The deployment preview and live HTML still contained the old JS chunk (`app/page-<oldhash>.js`), and GitHub showed no Vercel checks/deployments on the latest commit (Git integration was not deploying pushes).
  2. Relying on a single external API with no fast timeout/fallback makes the whole page fail when that API is blocked or slow on the host/network.
- **Exact Fix / Pattern to Reuse:**
  - Identify which build is actually live by comparing the JS chunk hash in the served HTML (`app/page-<hash>.js`) with the local `.next/static/chunks/app/page-*.js`, and remember a failed SSR `alert-box` appears in initial HTML even if a client fallback later recovers.
  - Verify the deployed commit: open Vercel → Deployment Details → Source; it must show the expected commit SHA/message (not `Initial commit`), and check GitHub commit statuses for Vercel checks.
  - Deploy explicitly from the repo root with Vercel CLI:
    ```bash
    npx --yes vercel@latest login            # device URL, approve in browser if needed
    npx --yes vercel@latest link --yes --project <project-name> --scope <team-slug>
    npx --yes vercel@latest --prod --yes     # uploads local code, builds, aliases production domain
    ```
    Vercel CLI creates `.env.local` and appends `.vercel` + `.env*` to `.gitignore` — keep that in the same commit.
  - Prefer the reachable API as primary and keep the other as fallback on **both** server and browser. Here: AniList GraphQL (`https://graphql.anilist.co`, supports browser CORS `Access-Control-Allow-Origin: *`) primary, Jikan fallback; use short `AbortSignal.timeout(...)` (2.5–5s) and wrap fetch errors with `err.cause?.code || err.message`.
  - Test APIs directly before debugging the app (`curl.exe -m 15 -i ...`, including an `OPTIONS` preflight with `Origin` for browser calls), then verify full pages locally with `npm run build` + `next start -p 3011` and curl the rendered HTML for cards/alert text.
  - Protected deployment URLs return Vercel login; verify the **public production domain** (`https://<project>.vercel.app`) or use `vercel curl <url>` for protected deployments.
- **Prevention Rule:** Never assume `Redeploy` deployed your latest push — check the deployment's Source commit/chunk hash. Never depend on one third-party API; use a fast timeout + independent fallback (AniList primary, Jikan fallback) on server and client, and verify live output after every deploy.
