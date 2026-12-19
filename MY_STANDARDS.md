# Global Anime Community — Engineering Standards (`MY_STANDARDS.md`)

This document defines the mandatory technical standards for the **Global Anime Community** codebase. All components, styles, and Supabase integrations must follow these rules.

---

## 1. Schema as Single Source of Truth

- `supabase/schema.sql` is the single source of truth for all table names, column names, enums/checks, and RLS policies.
- Never rename columns or invent fields in frontend queries or payloads.
- Always match exact column names:
  - `profiles`: `id`, `username`, `display_name`, `avatar_url`, `banner_url`, `role`, `strikes_count`, `is_banned`, `preferred_lang`, `created_at`
  - `moderation_logs`: `id`, `event_type`, `actor_id`, `target_user_id`, `snippet`, `reason`, `created_at`
  - `comments`: `id`, `anime_id`, `episode_number`, `author_id`, `parent_id`, `body`, `has_spoiler`, `moderation_status`, `created_at`
  - `live_chat_messages`: `id`, `anime_id`, `author_id`, `body`, `is_deleted`, `created_at`

---

## 2. CSS Architecture & Custom Properties

All visual and layout primitives are defined in `src/styles/tokens.css` and `src/styles/global.css`.

### Required Custom Properties
- **Z-index ladder (`--z-*`)**: Never use arbitrary `z-index` integers like `z-[999]` or `z-index: 9999`. Always use the `--z-*` scale:
  - `--z-base` (`0`)
  - `--z-sticky` (`100`)
  - `--z-navbar` (`200`)
  - `--z-dropdown` (`300`)
  - `--z-drawer` (`400`)
  - `--z-modal` (`500`)
  - `--z-toast` (`600`)
  - `--z-tooltip` (`700`)
- **Navbar height (`--navbar-h`)**: Use `var(--navbar-h)` for top sticky offsets, scroll margins (`scroll-margin-top: calc(var(--navbar-h) + var(--space-4))`), and full-screen layout calculations (`calc(100dvh - var(--navbar-h))`).
- **Dynamic viewport height (`100dvh`)**: Always prefer `100dvh` (with `100vh` fallback only when needed) over `100vh` so mobile browser address bars do not clip chat inputs, drawers, or modals.

---

## 3. Zero Unconfigured Tailwind Utilities

- **Do not use unconfigured or ad-hoc Tailwind utility classes** (e.g., arbitrary values like `bg-[#12131a]`, `z-[500]`, `h-[calc(100dvh-64px)]`, or custom theme classes that are not explicitly defined in the Tailwind config).
- If Tailwind is used, restrict classes strictly to built-in/configured utilities, or style via semantic CSS classes backed by the custom properties in `src/styles/tokens.css` and `src/styles/global.css`.
- Keep theme colors, radii, spacing, and z-index layers centralized in `tokens.css` so dark-theme and layout changes propagate from one place.

---

## 4. RTL / LTR Logical CSS Properties

The community supports bilingual interfaces (`en` LTR and `ar` RTL via `<html dir="ltr|rtl">`).

- **Use logical CSS properties everywhere** instead of physical `left` / `right` properties:
  - `margin-inline-start` / `margin-inline-end` (not `margin-left` / `margin-right`)
  - `padding-inline-start` / `padding-inline-end` (not `padding-left` / `padding-right`)
  - `inset-inline-start` / `inset-inline-end` (not `left` / `right`)
  - `border-inline-start` / `border-inline-end` (not `border-left` / `border-right`)
  - `border-start-start-radius` / `border-end-end-radius` when rounding directional corners
  - `text-align: start` / `text-align: end` (not `left` / `right`)
- Directional icons (arrows, chevrons, back buttons) should flip cleanly under `[dir="rtl"]` when they represent horizontal direction.
- Never hardcode `dir="ltr"` except on inherently LTR tokens (e.g., URLs, code snippets, MAL IDs).

---

## 5. React State Updates for Async Uploads & Concurrent Mutations

When uploading profile media (`avatars`, `banners` including animated GIFs) or managing async lists/chat queues:

- **Always use functional state updates (`setState(prev => ...)`)** whenever the next state depends on previous state, or when multiple async operations (file validation, preview generation, upload progress, Supabase Storage URL resolution, profile update) can interleave or race.

### Example (Required Pattern)
```jsx
// Correct: functional updater prevents stale-closure overwrites
setUploadState((prev) => ({
  ...prev,
  isUploading: true,
  progress: 0,
  error: null,
}));

// When updating after async upload finishes:
setProfile((prev) => (prev ? { ...prev, avatar_url: publicUrl } : prev));
```

### Media Upload Rules (Matching `supabase/schema.sql`)
- Allowed MIME types: `image/gif`, `image/webp`, `image/png`, `image/jpeg`.
- Client-side pre-flight limits (mirrored by Supabase Storage buckets):
  - `avatars`: max **2 MB** (`2 * 1024 * 1024` bytes)
  - `banners`: max **5 MB** (`5 * 1024 * 1024` bytes)
- Object path format: `<user.id>/<timestamp>-<sanitizedFilename>` so it satisfies the Storage RLS policy `(storage.foldername(name))[1] = auth.uid()::text`.
- Always revoke temporary `URL.createObjectURL(...)` previews in a `useEffect` cleanup or after replacement to avoid memory leaks with large animated GIFs.

---

## 6. Content Moderation & Block-on-Send

- Run `checkContent()` from `src/lib/moderation.js` **before** inserting into `comments` or `live_chat_messages`.
- If blocked:
  - Prevent the message/comment from being sent and show the user-facing feedback (`userMessage` / `userMessageAr`).
  - Optionally persist the `moderation_logs` payload (`event_type: 'ai_block'`) using `actor_id = auth.uid()` and the truncated `snippet` + `reason`.
- Preserve normal anime discussion vocabulary (e.g., battle, death, fight, `قتال`, `موت`, `معركة`) while blocking personal insults, slurs, harassment, threats, and spam links.
