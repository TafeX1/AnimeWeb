-- ============================================
-- Global Anime Community - Supabase Schema
-- No DMs | No Video Streaming | Legal Metadata
-- ============================================

create extension if not exists "pgcrypto";

-- 1) PROFILES (Users, Roles, GIF Avatar/Banner)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null default '',
  avatar_url text,
  banner_url text,
  role text not null default 'user' check (role in ('user', 'mod', 'admin', 'owner')),
  strikes_count int not null default 0,
  is_banned boolean not null default false,
  preferred_lang text not null default 'en',
  created_at timestamptz not null default now()
);

-- 2) ANIME (Synced from Jikan API / MAL ID)
create table if not exists public.anime (
  id bigint primary key, -- MAL ID
  title_en text not null,
  title_jp text,
  title_romaji text,
  synopsis text,
  poster_url text,
  trailer_youtube_id text,
  status text not null default 'airing' check (status in ('airing', 'finished', 'upcoming')),
  total_episodes int,
  aired_episodes int not null default 0,
  broadcast_day text, -- e.g. 'Saturdays'
  age_rating text,    -- e.g. 'PG-13', 'R-17+'
  content_warnings text[] not null default '{}',
  last_synced_at timestamptz not null default now()
);

-- 3) EPISODES (Metadata only for episode comments)
create table if not exists public.episodes (
  id uuid primary key default gen_random_uuid(),
  anime_id bigint not null references public.anime(id) on delete cascade,
  episode_number int not null,
  title text,
  aired_at timestamptz,
  unique (anime_id, episode_number)
);

-- 4) USER ANIME LISTS (Tracking)
create table if not exists public.user_anime_lists (
  user_id uuid not null references public.profiles(id) on delete cascade,
  anime_id bigint not null references public.anime(id) on delete cascade,
  status text not null check (status in ('watching', 'completed', 'plan_to_watch', 'dropped', 'on_hold')),
  watched_episodes int not null default 0,
  score int check (score between 1 and 10),
  notify_new_episodes boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, anime_id)
);

-- 5) COMMENTS (General Anime Thread OR Episode Thread)
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  anime_id bigint not null references public.anime(id) on delete cascade,
  episode_number int, -- NULL = general anime comment | number = episode comment
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.comments(id) on delete cascade,
  body text not null,
  has_spoiler boolean not null default false,
  moderation_status text not null default 'approved' check (moderation_status in ('approved', 'flagged', 'removed')),
  created_at timestamptz not null default now()
);

-- 6) COMMENT VOTES (Like / Dislike)
create table if not exists public.comment_votes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  comment_id uuid not null references public.comments(id) on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (user_id, comment_id)
);

-- 7) LIVE CHAT MESSAGES (Per-Anime Realtime Chat)
create table if not exists public.live_chat_messages (
  id uuid primary key default gen_random_uuid(),
  anime_id bigint not null references public.anime(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);

-- 8) REPORTS
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('comment', 'live_message')),
  target_id uuid not null,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 9) MODERATION LOGS (Admin Audit Log)
create table if not exists public.moderation_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('ai_block', 'report_created', 'comment_removed', 'live_msg_removed', 'user_strike', 'mod_assigned', 'appeal')),
  actor_id uuid references public.profiles(id) on delete set null,
  target_user_id uuid references public.profiles(id) on delete set null,
  snippet text,
  reason text,
  created_at timestamptz not null default now()
);

-- 10) NOTIFICATIONS
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('new_episode', 'comment_reply', 'moderation_update')),
  anime_id bigint references public.anime(id) on delete cascade,
  episode_number int,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- INDEXES
create index if not exists idx_comments_anime_ep on public.comments (anime_id, episode_number, created_at desc);
create index if not exists idx_live_chat_anime on public.live_chat_messages (anime_id, created_at desc);
create index if not exists idx_reports_status on public.reports (status, created_at desc);
create index if not exists idx_logs_created on public.moderation_logs (created_at desc);
create index if not exists idx_notifications_user on public.notifications (user_id, is_read, created_at desc);

-- ============================================
-- HELPER FUNCTIONS & RLS
-- ============================================
create or replace function public.current_user_role()
returns text language sql stable security definer as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.can_post()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_banned = false
  );
$$;

alter table public.profiles enable row level security;
alter table public.anime enable row level security;
alter table public.episodes enable row level security;
alter table public.user_anime_lists enable row level security;
alter table public.comments enable row level security;
alter table public.comment_votes enable row level security;
alter table public.live_chat_messages enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_logs enable row level security;
alter table public.notifications enable row level security;

-- Public (Guests + Authenticated) can browse anime & episodes ONLY
create policy "Public can read anime" on public.anime for select using (true);
create policy "Public can read episodes" on public.episodes for select using (true);

-- Authenticated users can read profiles (public profile pages)
create policy "Auth can read profiles" on public.profiles for select to authenticated using (true);
create policy "Users update own basic profile" on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles where id = auth.uid())
              and strikes_count = (select strikes_count from public.profiles where id = auth.uid())
              and is_banned = (select is_banned from public.profiles where id = auth.uid()));
create policy "Owner can assign roles" on public.profiles for update to authenticated
  using (public.current_user_role() = 'owner');

-- User Anime Lists: Authenticated only
create policy "Auth can read anime lists" on public.user_anime_lists for select to authenticated using (true);
create policy "Users manage own list" on public.user_anime_lists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Comments: Authenticated only (guests blocked)
create policy "Auth can read approved comments" on public.comments for select to authenticated
  using (moderation_status = 'approved' or author_id = auth.uid() or public.current_user_role() in ('mod','admin','owner'));
create policy "Users insert own comments" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.can_post());
create policy "Users update own or mods moderate" on public.comments for update to authenticated
  using (author_id = auth.uid() or public.current_user_role() in ('mod','admin','owner'));
create policy "Users delete own or mods delete" on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.current_user_role() in ('mod','admin','owner'));

-- Comment Votes
create policy "Auth can read votes" on public.comment_votes for select to authenticated using (true);
create policy "Users manage own votes" on public.comment_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_post());

-- Live Chat: Authenticated only
create policy "Auth can read live chat" on public.live_chat_messages for select to authenticated using (is_deleted = false or public.current_user_role() in ('mod','admin','owner'));
create policy "Users send live chat" on public.live_chat_messages for insert to authenticated
  with check (author_id = auth.uid() and public.can_post());
create policy "Mods delete live chat" on public.live_chat_messages for update to authenticated
  using (author_id = auth.uid() or public.current_user_role() in ('mod','admin','owner'));

-- Reports & Moderation Logs: Mods/Admins/Owner only for reading
create policy "Users create reports" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy "Mods read reports" on public.reports for select to authenticated
  using (public.current_user_role() in ('mod','admin','owner'));
create policy "Mods resolve reports" on public.reports for update to authenticated
  using (public.current_user_role() in ('mod','admin','owner'));

create policy "Mods read logs" on public.moderation_logs for select to authenticated
  using (public.current_user_role() in ('mod','admin','owner'));
create policy "Auth can insert appeal/ai_block via server" on public.moderation_logs for insert to authenticated
  with check (actor_id = auth.uid());

-- Notifications: Owner of notification only
create policy "Users read own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "Users update own notifications" on public.notifications for update to authenticated
  using (user_id = auth.uid());

-- ============================================
-- APPENDED: AUTH SIGNUP TRIGGER & STORAGE SETUP
-- (Added safely below original schema without altering existing tables/RLS)
-- ============================================

-- 11) SAFE PROFILE CREATION TRIGGER ON auth.users
-- Always enforces role = 'user' (ignores any client-supplied role metadata).
-- Generates a unique fallback username if metadata username is missing or already taken.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw_username text;
  v_base_username text;
  v_final_username text;
  v_display_name text;
  v_preferred_lang text;
begin
  v_raw_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(trim(split_part(coalesce(new.email, ''), '@', 1)), ''),
    'otaku'
  );

  -- Keep alphanumeric, underscore, dot, hyphen; fallback if empty
  v_base_username := regexp_replace(lower(v_raw_username), '[^a-z0-9_.-]+', '', 'g');
  if v_base_username = '' then
    v_base_username := 'otaku';
  end if;
  v_base_username := left(v_base_username, 24);

  v_final_username := v_base_username;
  if exists (select 1 from public.profiles where username = v_final_username) then
    v_final_username := left(v_base_username, 17) || '_' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;

  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    ''
  );

  v_preferred_lang := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'preferred_lang'), ''),
    'en'
  );

  insert into public.profiles (
    id,
    username,
    display_name,
    role,
    preferred_lang
  )
  values (
    new.id,
    v_final_username,
    v_display_name,
    'user',
    v_preferred_lang
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- 12) SUPABASE STORAGE BUCKETS & POLICIES (avatars & banners)
-- Supports animated GIFs + WebP/PNG/JPEG with strict server-side byte limits:
--   - avatars: max 2 MB (2097152 bytes)
--   - banners: max 5 MB (5242880 bytes)
-- Expected object path convention: <auth.uid()>/<filename>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'avatars',
    'avatars',
    true,
    2097152,
    array['image/gif', 'image/webp', 'image/png', 'image/jpeg']
  ),
  (
    'banners',
    'banners',
    true,
    5242880,
    array['image/gif', 'image/webp', 'image/png', 'image/jpeg']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for profile avatars & banners
drop policy if exists "Public can view avatars and banners" on storage.objects;
create policy "Public can view avatars and banners"
  on storage.objects for select
  using (bucket_id in ('avatars', 'banners'));

-- Authenticated users can upload only inside their own <uid>/ folder
drop policy if exists "Users upload own avatars and banners" on storage.objects;
create policy "Users upload own avatars and banners"
  on storage.objects for insert to authenticated
  with check (
    bucket_id in ('avatars', 'banners')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Authenticated users can update/replace only their own files
drop policy if exists "Users update own avatars and banners" on storage.objects;
create policy "Users update own avatars and banners"
  on storage.objects for update to authenticated
  using (
    bucket_id in ('avatars', 'banners')
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id in ('avatars', 'banners')
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Authenticated users can delete only their own files
drop policy if exists "Users delete own avatars and banners" on storage.objects;
create policy "Users delete own avatars and banners"
  on storage.objects for delete to authenticated
  using (
    bucket_id in ('avatars', 'banners')
    and (storage.foldername(name))[1] = auth.uid()::text
  );
