-- Math Survival: skema database
-- Prinsip keamanan: klien TIDAK menulis langsung ke tabel apa pun. Semua aksi lewat fungsi RPC (file 002).
-- Tabel yang berisi kunci jawaban / pilihan pemain tidak punya policy sama sekali, sehingga tertutup bagi klien.

-- ───────── Konfigurasi permainan (hanya terbaca oleh fungsi server) ─────────
create table if not exists public.game_config (
  key text primary key,
  value int not null
);
insert into public.game_config (key, value) values
  ('question_seconds', 15),
  ('reveal_seconds', 3),
  ('countdown_seconds', 3),
  ('max_players', 30),
  ('total_questions', 15),
  ('start_lives', 5)
on conflict (key) do nothing;

-- ───────── Bank soal (berisi kunci jawaban -> tertutup total) ─────────
create table if not exists public.questions (
  id int primary key,
  category text not null,
  difficulty text not null check (difficulty in ('mudah', 'sedang', 'sulit')),
  text text not null unique,
  options jsonb not null,
  correct_index smallint not null check (correct_index between 0 and 3),
  explanation text not null
);

-- ───────── Room & pemain ─────────
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host_id uuid not null,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  phase text not null default 'lobby' check (phase in ('lobby', 'countdown', 'question', 'reveal', 'finished')),
  game_no int not null default 0,
  q_index int not null default -1,
  total_questions int not null default 15,
  phase_started_at timestamptz,
  phase_ends_at timestamptz,
  question jsonb,   -- soal aktif TANPA kunci jawaban
  reveal jsonb,     -- kunci + penjelasan, hanya terisi setelah waktu soal habis
  used_question_ids int[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rooms_host_idx on public.rooms (host_id, created_at);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  name text not null,
  name_key text not null,
  avatar text not null,
  score int not null default 0,
  lives int not null default 5,
  streak int not null default 0,
  best_streak int not null default 0,
  correct_count int not null default 0,
  wrong_count int not null default 0,
  eliminated boolean not null default false,
  answered_q int not null default -1,
  last_result text,
  last_delta int not null default 0,
  last_auto boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (room_id, name_key)
);

-- Data pribadi pemain (identitas auth & pilihan terakhir) -> tidak terbaca oleh pemain lain
create table if not exists public.player_private (
  player_id uuid primary key references public.players (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null,
  last_choice smallint check (last_choice between 0 and 3),
  unique (room_id, user_id)
);

-- Urutan soal & urutan pilihan (diacak) per permainan -> tertutup
create table if not exists public.room_questions (
  room_id uuid not null references public.rooms (id) on delete cascade,
  game_no int not null,
  idx int not null,
  question_id int not null references public.questions (id),
  option_order smallint[] not null,
  primary key (room_id, game_no, idx)
);

-- Jawaban pemain -> tertutup. Primary key menjamin satu jawaban per pemain per soal.
create table if not exists public.answers (
  room_id uuid not null references public.rooms (id) on delete cascade,
  game_no int not null,
  idx int not null,
  player_id uuid not null references public.players (id) on delete cascade,
  choice smallint check (choice between 0 and 3),
  is_auto boolean not null default false,
  is_correct boolean,
  created_at timestamptz not null default now(),
  primary key (room_id, game_no, idx, player_id)
);

-- ───────── Row Level Security ─────────
alter table public.game_config enable row level security;
alter table public.questions enable row level security;
alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.player_private enable row level security;
alter table public.room_questions enable row level security;
alter table public.answers enable row level security;

revoke all on all tables in schema public from anon, authenticated;
-- Pemain hanya boleh MEMBACA room & pemain di room miliknya (untuk Realtime). Tidak ada hak tulis.
grant select on public.rooms, public.players to authenticated;

create or replace function public.is_room_member(p_room uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.rooms r where r.id = p_room and r.host_id = auth.uid())
      or exists (select 1 from public.player_private pp where pp.room_id = p_room and pp.user_id = auth.uid());
$$;
revoke all on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;

drop policy if exists rooms_select_member on public.rooms;
create policy rooms_select_member on public.rooms for select to authenticated
  using (public.is_room_member(id));

drop policy if exists players_select_member on public.players;
create policy players_select_member on public.players for select to authenticated
  using (public.is_room_member(room_id));

-- ───────── Realtime ─────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.rooms; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.players; exception when duplicate_object then null; end;
  end if;
end $$;
