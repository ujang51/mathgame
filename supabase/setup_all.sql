-- Math Survival: setup lengkap Supabase (tempel semuanya di SQL Editor lalu klik Run).
-- = 001_schema.sql + 002_functions.sql + 003_seed_questions.sql

-- ═══ 001_schema.sql ═══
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

-- ═══ 002_functions.sql ═══
-- Math Survival: seluruh logika permainan berjalan di server (fungsi Postgres).
-- Klien hanya memanggil fungsi publik di bawah; fungsi internal (diawali "_") tidak bisa dipanggil klien.
--
-- Fungsi publik (RPC): create_room, join_room, leave_room, kick_player, start_game,
--                      submit_answer, advance_if_due, get_room_state

create or replace function public.cfg(k text)
returns int language sql stable security definer set search_path = public
as $$ select value from public.game_config where key = k $$;
revoke all on function public.cfg(text) from public, anon, authenticated;

create or replace function public.shuffle4()
returns smallint[] language sql volatile
as $$ select array_agg(g::smallint order by random()) from generate_series(0, 3) g $$;
revoke all on function public.shuffle4() from public, anon, authenticated;

-- Bonus streak: benar ke-1 = 0, ke-2 = 10, ke-3 = 15, ... (5 x urutan, mulai urutan ke-2)
create or replace function public.streak_bonus(n int)
returns int language sql immutable
as $$ select case when n <= 1 then 0 else 5 * n end $$;
revoke all on function public.streak_bonus(int) from public, anon, authenticated;

-- ═════════════════════ BUAT ROOM ═════════════════════
create or replace function public.create_room()
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- tanpa 0/O/1/I agar mudah dibaca
  v_code text; v_id uuid; i int;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  -- bersihkan room lama (data permainan disimpan 7 hari)
  delete from public.rooms where created_at < now() - interval '7 days';

  if (select count(*) from public.rooms where host_id = uid and created_at > now() - interval '10 minutes') >= 5 then
    raise exception 'TOO_MANY_ROOMS';
  end if;

  loop
    v_code := '';
    for i in 1..5 loop
      v_code := v_code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    begin
      insert into public.rooms (code, host_id, total_questions)
      values (v_code, uid, public.cfg('total_questions'))
      returning id into v_id;
      exit;
    exception when unique_violation then null;
    end;
  end loop;

  return jsonb_build_object('room_id', v_id, 'code', v_code);
end $$;

-- ═════════════════════ GABUNG ROOM ═════════════════════
create or replace function public.join_room(p_code text, p_name text, p_avatar text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.rooms;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_pid uuid;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;

  -- kunci baris room agar pengecekan batas 30 pemain aman dari balapan
  select * into r from public.rooms where code = upper(btrim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.host_id = uid then raise exception 'HOST_CANNOT_JOIN'; end if;

  -- sudah terdaftar -> masuk kembali (reconnect)
  select pp.player_id into v_pid from public.player_private pp where pp.room_id = r.id and pp.user_id = uid;
  if found then
    return jsonb_build_object('room_id', r.id, 'player_id', v_pid, 'rejoined', true);
  end if;

  if r.phase not in ('lobby', 'finished') then raise exception 'GAME_ALREADY_STARTED'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 15 then raise exception 'NAME_INVALID'; end if;
  if p_avatar is null or p_avatar !~ '^a([1-9]|1[0-2])$' then raise exception 'AVATAR_INVALID'; end if;
  if (select count(*) from public.players where room_id = r.id) >= public.cfg('max_players') then
    raise exception 'ROOM_FULL';
  end if;

  begin
    insert into public.players (room_id, name, name_key, avatar, lives)
    values (r.id, v_name, lower(v_name), p_avatar, public.cfg('start_lives'))
    returning id into v_pid;
  exception when unique_violation then
    raise exception 'NAME_TAKEN';
  end;
  insert into public.player_private (player_id, room_id, user_id) values (v_pid, r.id, uid);

  return jsonb_build_object('room_id', r.id, 'player_id', v_pid, 'rejoined', false);
end $$;

-- ═════════════════════ KELUAR / KICK (hanya di lobby atau setelah selesai) ═════════════════════
create or replace function public.leave_room(p_room uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then return; end if;
  if r.phase not in ('lobby', 'finished') then raise exception 'GAME_ALREADY_STARTED'; end if;
  delete from public.players p using public.player_private pp
   where pp.player_id = p.id and pp.room_id = p_room and pp.user_id = auth.uid();
end $$;

create or replace function public.kick_player(p_room uuid, p_player uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.host_id is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if r.phase not in ('lobby', 'finished') then raise exception 'GAME_ALREADY_STARTED'; end if;
  delete from public.players where id = p_player and room_id = p_room;
end $$;

-- ═════════════════════ MULAI PERMAINAN (Host) — juga dipakai untuk "Main Lagi" ═════════════════════
create or replace function public.start_game(p_room uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  r public.rooms;
  v_total int := public.cfg('total_questions');
  v_ids int[];
  v_game int;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.host_id is distinct from auth.uid() then raise exception 'NOT_HOST'; end if;
  if r.phase not in ('lobby', 'finished') then raise exception 'ALREADY_STARTED'; end if;
  if (select count(*) from public.players where room_id = r.id) < 2 then raise exception 'NEED_MORE_PLAYERS'; end if;

  -- Soal tidak diulang selama bank belum habis (100 soal / 15 = 6 permainan), lalu diacak ulang.
  if (select count(*) from public.questions where id <> all (r.used_question_ids)) < v_total then
    r.used_question_ids := '{}';
  end if;

  -- 2 soal acak per kategori (12) + 3 soal acak lainnya, lalu diurutkan dari mudah ke sulit.
  with pool as (
    select q.id, q.difficulty,
           row_number() over (partition by q.category order by random()) as rn
      from public.questions q
     where q.id <> all (r.used_question_ids)
  ), base as (
    select * from pool where rn <= 2
  ), extra as (
    select * from pool where rn > 2 order by random()
     limit greatest(v_total - (select count(*) from base), 0)
  ), chosen as (
    select * from base union all select * from extra
  )
  select array_agg(id order by case difficulty when 'mudah' then 1 when 'sedang' then 2 else 3 end, random())
    into v_ids
    from (select * from chosen limit v_total) c;

  v_game := r.game_no + 1;

  insert into public.room_questions (room_id, game_no, idx, question_id, option_order)
  select r.id, v_game, (t.ord - 1)::int, t.qid, public.shuffle4()
    from unnest(v_ids) with ordinality as t(qid, ord);

  update public.players
     set score = 0, lives = public.cfg('start_lives'), streak = 0, best_streak = 0,
         correct_count = 0, wrong_count = 0, eliminated = false, answered_q = -1,
         last_result = null, last_delta = 0, last_auto = false
   where room_id = r.id;
  update public.player_private set last_choice = null where room_id = r.id;

  update public.rooms
     set status = 'playing', phase = 'countdown', game_no = v_game, q_index = -1,
         total_questions = v_total, question = null, reveal = null,
         used_question_ids = r.used_question_ids || v_ids,
         phase_started_at = now(),
         phase_ends_at = clock_timestamp() + make_interval(secs => public.cfg('countdown_seconds')),
         updated_at = now()
   where id = r.id;

  return jsonb_build_object('ok', true, 'game_no', v_game);
end $$;

-- ═════════════════════ INTERNAL: mulai soal ═════════════════════
create or replace function public._begin_question(p_room uuid, p_game int, p_idx int, p_base timestamptz)
returns void language plpgsql security definer set search_path = public
as $$
declare v record; v_opts jsonb;
begin
  select q.category, q.difficulty, q.text, q.options, rq.option_order
    into v
    from public.room_questions rq join public.questions q on q.id = rq.question_id
   where rq.room_id = p_room and rq.game_no = p_game and rq.idx = p_idx;

  select jsonb_agg(v.options -> (t.o::int) order by t.ord)
    into v_opts from unnest(v.option_order) with ordinality as t(o, ord);

  update public.rooms
     set q_index = p_idx, phase = 'question', reveal = null,
         question = jsonb_build_object('idx', p_idx, 'total', total_questions, 'category', v.category,
                                       'difficulty', v.difficulty, 'text', v.text, 'options', v_opts),
         phase_started_at = p_base,
         phase_ends_at = p_base + make_interval(secs => public.cfg('question_seconds')),
         updated_at = now()
   where id = p_room;
end $$;
revoke all on function public._begin_question(uuid, int, int, timestamptz) from public, anon, authenticated;

-- ═════════════════════ INTERNAL: tutup soal, periksa jawaban, hitung skor ═════════════════════
create or replace function public._reveal(p_room uuid, p_base timestamptz)
returns void language plpgsql security definer set search_path = public
as $$
declare r public.rooms; v record; v_correct int;
begin
  select * into r from public.rooms where id = p_room;
  select q.text, q.options, q.correct_index, q.explanation, rq.option_order
    into v
    from public.room_questions rq join public.questions q on q.id = rq.question_id
   where rq.room_id = r.id and rq.game_no = r.game_no and rq.idx = r.q_index;

  v_correct := array_position(v.option_order, v.correct_index) - 1;  -- posisi huruf jawaban benar (0..3)

  -- "Mewarisi jawaban terakhir": pemain hidup yang tidak menjawab memakai pilihan terakhirnya
  -- (atau dianggap salah jika belum pernah memilih sejak permainan dimulai).
  insert into public.answers (room_id, game_no, idx, player_id, choice, is_auto)
  select r.id, r.game_no, r.q_index, p.id, pp.last_choice, true
    from public.players p join public.player_private pp on pp.player_id = p.id
   where p.room_id = r.id and not p.eliminated
     and not exists (select 1 from public.answers a
                      where a.room_id = r.id and a.game_no = r.game_no and a.idx = r.q_index and a.player_id = p.id);

  update public.answers
     set is_correct = coalesce(choice = v_correct, false)
   where room_id = r.id and game_no = r.game_no and idx = r.q_index;

  update public.players p set
    score         = p.score + case when a.is_correct then 100 + public.streak_bonus(p.streak + 1) else 0 end,
    streak        = case when a.is_correct then p.streak + 1 else 0 end,
    best_streak   = case when a.is_correct then greatest(p.best_streak, p.streak + 1) else p.best_streak end,
    lives         = case when a.is_correct then p.lives else greatest(p.lives - 1, 0) end,
    eliminated    = case when a.is_correct then false else (p.lives - 1) <= 0 end,
    correct_count = p.correct_count + case when a.is_correct then 1 else 0 end,
    wrong_count   = p.wrong_count + case when a.is_correct then 0 else 1 end,
    last_result   = case when a.is_correct then 'correct' else 'wrong' end,
    last_delta    = case when a.is_correct then 100 + public.streak_bonus(p.streak + 1) else 0 end,
    last_auto     = a.is_auto
   from public.answers a
  where a.player_id = p.id and a.room_id = r.id and a.game_no = r.game_no and a.idx = r.q_index;

  update public.rooms
     set phase = 'reveal',
         reveal = jsonb_build_object('idx', r.q_index, 'correct_pos', v_correct,
                                     'correct_text', v.options ->> v.correct_index, 'explanation', v.explanation),
         phase_started_at = p_base,
         phase_ends_at = p_base + make_interval(secs => public.cfg('reveal_seconds')),
         updated_at = now()
   where id = r.id;
end $$;
revoke all on function public._reveal(uuid, timestamptz) from public, anon, authenticated;

-- ═════════════════════ KIRIM JAWABAN ═════════════════════
create or replace function public.submit_answer(p_room uuid, p_choice int)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.rooms; p public.players; v_rows int;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if p_choice is null or p_choice not between 0 and 3 then raise exception 'BAD_CHOICE'; end if;

  -- FOR SHARE: bentrok dengan penutupan soal (FOR UPDATE) sehingga tidak ada jawaban yang "tercecer"
  select * into r from public.rooms where id = p_room for share;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if r.phase <> 'question' then raise exception 'NOT_ACCEPTING'; end if;
  if clock_timestamp() >= r.phase_ends_at then raise exception 'TIME_UP'; end if;

  select pl.* into p from public.players pl join public.player_private pp on pp.player_id = pl.id
   where pp.room_id = r.id and pp.user_id = uid;
  if not found then raise exception 'NOT_PLAYER'; end if;
  if p.eliminated then raise exception 'ELIMINATED'; end if;

  insert into public.answers (room_id, game_no, idx, player_id, choice, is_auto)
  values (r.id, r.game_no, r.q_index, p.id, p_choice, false)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'ALREADY_ANSWERED'; end if;

  update public.player_private set last_choice = p_choice where player_id = p.id;
  update public.players set answered_q = r.q_index where id = p.id;

  return jsonb_build_object('ok', true, 'choice', p_choice);
end $$;

-- ═════════════════════ MAJU KE FASE BERIKUTNYA (idempoten) ═════════════════════
-- Dipanggil oleh SEMUA klien (Host maupun pemain) begitu waktu fase habis. Hanya panggilan pertama
-- yang benar-benar memajukan fase; sisanya tidak berefek. Karena itu permainan tetap berjalan
-- walau Host terputus.
create or replace function public.advance_if_due(p_room uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  r public.rooms; v_now timestamptz; v_base timestamptz; v_active int; v_phase text; v_ends timestamptz;
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not public.is_room_member(p_room) then raise exception 'NOT_MEMBER'; end if;

  -- pemeriksaan cepat tanpa kunci
  select phase, phase_ends_at into v_phase, v_ends from public.rooms where id = p_room;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_phase not in ('countdown', 'question', 'reveal') or clock_timestamp() < v_ends then
    return jsonb_build_object('advanced', false);
  end if;

  select * into r from public.rooms where id = p_room for update;
  v_now := clock_timestamp();
  if r.phase not in ('countdown', 'question', 'reveal') or v_now < r.phase_ends_at then
    return jsonb_build_object('advanced', false);   -- sudah dimajukan klien lain
  end if;

  -- jaga ritme: bila terlambat < 2 dtk, fase berikutnya dihitung dari batas fase sebelumnya
  v_base := case when v_now - r.phase_ends_at < interval '2 seconds' then r.phase_ends_at else v_now end;

  if r.phase = 'countdown' then
    perform public._begin_question(r.id, r.game_no, 0, v_base);
  elsif r.phase = 'question' then
    perform public._reveal(r.id, v_base);
  else  -- reveal selesai
    select count(*) into v_active from public.players where room_id = r.id and not eliminated;
    if v_active = 0 or r.q_index + 1 >= r.total_questions then
      update public.rooms
         set phase = 'finished', status = 'finished', question = null, reveal = null,
             phase_ends_at = null, updated_at = now()
       where id = r.id;
    else
      perform public._begin_question(r.id, r.game_no, r.q_index + 1, v_base);
    end if;
  end if;
  return jsonb_build_object('advanced', true);
end $$;

-- ═════════════════════ AMBIL KONDISI ROOM (untuk muat awal, reconnect, dan refresh Realtime) ═════════════════════
create or replace function public.get_room_state(p_code text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r public.rooms; me public.players; pr public.player_private; v_ans public.answers;
  v_role text; v_players jsonb; v_me jsonb;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select * into r from public.rooms where code = upper(btrim(coalesce(p_code, '')));
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  if r.host_id = uid then
    v_role := 'host';
    v_me := jsonb_build_object('role', 'host');
  else
    select pl.* into me from public.players pl join public.player_private pp on pp.player_id = pl.id
     where pp.room_id = r.id and pp.user_id = uid;
    if not found then raise exception 'NOT_MEMBER'; end if;
    select * into pr from public.player_private where player_id = me.id;
    select * into v_ans from public.answers
     where room_id = r.id and game_no = r.game_no and idx = r.q_index and player_id = me.id;
    v_me := jsonb_build_object(
      'role', 'player', 'player_id', me.id, 'last_choice', pr.last_choice,
      'answer', case when v_ans.player_id is null then null
                     else jsonb_build_object('choice', v_ans.choice, 'is_auto', v_ans.is_auto,
                                             'is_correct', v_ans.is_correct) end);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'name', p.name, 'avatar', p.avatar, 'score', p.score, 'lives', p.lives,
           'streak', p.streak, 'best_streak', p.best_streak, 'correct_count', p.correct_count,
           'wrong_count', p.wrong_count, 'eliminated', p.eliminated, 'answered_q', p.answered_q,
           'last_result', p.last_result, 'last_delta', p.last_delta, 'last_auto', p.last_auto)
         order by p.joined_at), '[]'::jsonb)
    into v_players from public.players p where p.room_id = r.id;

  return jsonb_build_object(
    'server_now', clock_timestamp(),
    'room', jsonb_build_object(
      'id', r.id, 'code', r.code, 'status', r.status, 'phase', r.phase, 'game_no', r.game_no,
      'q_index', r.q_index, 'total_questions', r.total_questions,
      'phase_started_at', r.phase_started_at, 'phase_ends_at', r.phase_ends_at,
      'question', r.question, 'reveal', r.reveal),
    'players', v_players,
    'me', v_me,
    'config', jsonb_build_object(
      'question_seconds', public.cfg('question_seconds'), 'reveal_seconds', public.cfg('reveal_seconds'),
      'countdown_seconds', public.cfg('countdown_seconds'), 'max_players', public.cfg('max_players')));
end $$;

-- ───────── Hak eksekusi: hanya pengguna yang sudah login (termasuk anonim) ─────────
revoke all on function public.create_room() from public, anon;
revoke all on function public.join_room(text, text, text) from public, anon;
revoke all on function public.leave_room(uuid) from public, anon;
revoke all on function public.kick_player(uuid, uuid) from public, anon;
revoke all on function public.start_game(uuid) from public, anon;
revoke all on function public.submit_answer(uuid, int) from public, anon;
revoke all on function public.advance_if_due(uuid) from public, anon;
revoke all on function public.get_room_state(text) from public, anon;
grant execute on function public.create_room() to authenticated;
grant execute on function public.join_room(text, text, text) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.kick_player(uuid, uuid) to authenticated;
grant execute on function public.start_game(uuid) to authenticated;
grant execute on function public.submit_answer(uuid, int) to authenticated;
grant execute on function public.advance_if_due(uuid) to authenticated;
grant execute on function public.get_room_state(text) to authenticated;

-- ═══ 003_seed_questions.sql ═══
-- DIBUAT OTOMATIS oleh scripts/gen-seed.mjs dari scripts/questions.mjs (100 soal). Jangan edit manual.
insert into public.questions (id, category, difficulty, text, options, correct_index, explanation) values
  (1, 'tambah_kurang', 'mudah', 'Berapa hasil 78 + 46?', '["124","134","125","114"]'::jsonb, 0, '78 + 46 = 124.'),
  (2, 'tambah_kurang', 'mudah', 'Berapa hasil 48 + 59?', '["97","107","108","117"]'::jsonb, 1, '48 + 59 = 107.'),
  (3, 'tambah_kurang', 'mudah', 'Berapa hasil 15 + 27 + 38?', '["70","90","80","81"]'::jsonb, 2, '15 + 27 = 42, lalu 42 + 38 = 80.'),
  (4, 'tambah_kurang', 'mudah', 'Berapa hasil 9.999 + 1?', '["9.990","10.001","10.099","10.000"]'::jsonb, 3, '9.999 ditambah 1 menjadi 10.000.'),
  (5, 'tambah_kurang', 'sedang', 'Berapa hasil 347 + 285?', '["632","642","633","622"]'::jsonb, 0, '347 + 285 = 632. Jangan lupa menyimpan angka saat menjumlah.'),
  (6, 'tambah_kurang', 'sedang', 'Berapa hasil 256 + 189?', '["435","445","446","455"]'::jsonb, 1, '256 + 189 = 445.'),
  (7, 'tambah_kurang', 'sedang', 'Berapa hasil 900 − 456?', '["434","454","444","445"]'::jsonb, 2, '900 − 456 = 444.'),
  (8, 'tambah_kurang', 'sedang', 'Berapa hasil 703 − 358?', '["335","355","346","345"]'::jsonb, 3, '703 − 358 = 345.'),
  (9, 'tambah_kurang', 'sedang', 'Berapa hasil 1.000 − 487?', '["513","523","514","503"]'::jsonb, 0, '1.000 − 487 = 513.'),
  (10, 'tambah_kurang', 'sedang', 'Berapa hasil 100 − 36 − 25?', '["29","39","40","49"]'::jsonb, 1, '100 − 36 = 64, lalu 64 − 25 = 39.'),
  (11, 'tambah_kurang', 'sedang', 'Berapa hasil 1.250 + 3.475?', '["4.625","4.825","4.725","4.735"]'::jsonb, 2, '1.250 + 3.475 = 4.725.'),
  (12, 'tambah_kurang', 'sedang', 'Berapa hasil 5.000 − 2.378?', '["2.522","2.722","2.632","2.622"]'::jsonb, 3, '5.000 − 2.378 = 2.622.'),
  (13, 'tambah_kurang', 'sedang', 'Berapa hasil 12.500 + 7.800?', '["20.300","20.400","20.310","20.200"]'::jsonb, 0, '12.500 + 7.800 = 20.300.'),
  (14, 'tambah_kurang', 'sedang', 'Berapa hasil 30.000 − 14.250?', '["15.650","15.750","15.760","15.850"]'::jsonb, 1, '30.000 − 14.250 = 15.750.'),
  (15, 'tambah_kurang', 'sedang', 'Bilangan berapa yang jika ditambah 245 hasilnya 612?', '["357","377","367","368"]'::jsonb, 2, 'Gunakan kebalikannya: 612 − 245 = 367.'),
  (16, 'tambah_kurang', 'sedang', 'Bilangan berapa yang jika dikurangi 138 hasilnya 275?', '["403","423","414","413"]'::jsonb, 3, 'Gunakan kebalikannya: 275 + 138 = 413.'),
  (17, 'tambah_kurang', 'sulit', 'Berapa hasil 2.345 + 1.678?', '["4.023","4.123","4.033","3.923"]'::jsonb, 0, '2.345 + 1.678 = 4.023.'),
  (18, 'tambah_kurang', 'sulit', 'Berapa hasil 4.567 + 2.894?', '["7.361","7.461","7.471","7.561"]'::jsonb, 1, '4.567 + 2.894 = 7.461.'),
  (19, 'tambah_kurang', 'sulit', 'Berapa hasil 6.430 − 2.915?', '["3.415","3.615","3.515","3.525"]'::jsonb, 2, '6.430 − 2.915 = 3.515.'),
  (20, 'tambah_kurang', 'sulit', 'Berapa hasil 8.020 − 3.456?', '["4.464","4.664","4.574","4.564"]'::jsonb, 3, '8.020 − 3.456 = 4.564.'),
  (21, 'kali_bagi', 'mudah', 'Berapa hasil 7 × 8?', '["56","66","57","46"]'::jsonb, 0, '7 × 8 = 56.'),
  (22, 'kali_bagi', 'mudah', 'Berapa hasil 9 × 6?', '["44","54","55","64"]'::jsonb, 1, '9 × 6 = 54.'),
  (23, 'kali_bagi', 'mudah', 'Berapa hasil 48 ÷ 6?', '["7","9","8","10"]'::jsonb, 2, '6 × 8 = 48, jadi 48 ÷ 6 = 8.'),
  (24, 'kali_bagi', 'mudah', 'Berapa hasil 96 ÷ 4?', '["22","26","28","24"]'::jsonb, 3, '4 × 24 = 96, jadi 96 ÷ 4 = 24.'),
  (25, 'kali_bagi', 'mudah', 'Berapa hasil 24 × 5?', '["120","130","121","110"]'::jsonb, 0, '24 × 5 = 120.'),
  (26, 'kali_bagi', 'mudah', 'Berapa hasil 12 × 11?', '["122","132","133","142"]'::jsonb, 1, '12 × 11 = 132.'),
  (27, 'kali_bagi', 'sedang', 'Berapa hasil 144 ÷ 12?', '["11","13","12","14"]'::jsonb, 2, '12 × 12 = 144, jadi 144 ÷ 12 = 12.'),
  (28, 'kali_bagi', 'sedang', 'Berapa hasil 360 ÷ 9?', '["30","50","41","40"]'::jsonb, 3, '9 × 40 = 360, jadi 360 ÷ 9 = 40.'),
  (29, 'kali_bagi', 'sedang', 'Berapa hasil 640 ÷ 8?', '["80","90","81","70"]'::jsonb, 0, '8 × 80 = 640, jadi 640 ÷ 8 = 80.'),
  (30, 'kali_bagi', 'sedang', 'Berapa hasil 15 × 15?', '["215","225","226","235"]'::jsonb, 1, '15 × 15 = 225.'),
  (31, 'kali_bagi', 'sedang', 'Berapa hasil 45 × 20?', '["890","910","900","901"]'::jsonb, 2, '45 × 2 = 90, lalu kalikan 10 menjadi 900.'),
  (32, 'kali_bagi', 'sedang', 'Berapa hasil 35 × 12?', '["410","430","421","420"]'::jsonb, 3, '35 × 10 = 350 dan 35 × 2 = 70, jumlahnya 420.'),
  (33, 'kali_bagi', 'sedang', 'Berapa hasil 125 × 8?', '["1.000","1.100","1.010","900"]'::jsonb, 0, '125 × 8 = 1.000.'),
  (34, 'kali_bagi', 'sedang', 'Berapa hasil 250 × 6?', '["1.400","1.500","1.510","1.600"]'::jsonb, 1, '250 × 6 = 1.500.'),
  (35, 'kali_bagi', 'sedang', 'Berapa hasil 13 × 14?', '["172","192","182","183"]'::jsonb, 2, '13 × 14 = 130 + 52 = 182.'),
  (36, 'kali_bagi', 'sedang', 'Berapa hasil 18 × 25?', '["440","460","451","450"]'::jsonb, 3, '18 × 25 = 450 (karena 25 × 4 = 100, maka 18 × 25 = 4,5 × 100).'),
  (37, 'kali_bagi', 'sulit', 'Berapa hasil 1.200 ÷ 25?', '["48","58","49","38"]'::jsonb, 0, '25 × 48 = 1.200, jadi 1.200 ÷ 25 = 48.'),
  (38, 'kali_bagi', 'sulit', 'Berapa hasil 23 × 17?', '["381","391","392","401"]'::jsonb, 1, '23 × 17 = 23 × 10 + 23 × 7 = 230 + 161 = 391.'),
  (39, 'kali_bagi', 'sulit', 'Berapa hasil 504 ÷ 7?', '["62","82","72","73"]'::jsonb, 2, '7 × 72 = 504, jadi 504 ÷ 7 = 72.'),
  (40, 'kali_bagi', 'sulit', 'Berapa hasil 756 ÷ 9?', '["74","94","85","84"]'::jsonb, 3, '9 × 84 = 756, jadi 756 ÷ 9 = 84.'),
  (41, 'pecahan', 'mudah', 'Berapa hasil 1/2 + 1/4?', '["3/4","1/6","2/4","2/6"]'::jsonb, 0, 'Samakan penyebut: 2/4 + 1/4 = 3/4.'),
  (42, 'pecahan', 'mudah', 'Berapa hasil 3/5 + 1/5?', '["4/10","4/5","3/10","1/5"]'::jsonb, 1, 'Penyebut sama, jumlahkan pembilang: 3 + 1 = 4, jadi 4/5.'),
  (43, 'pecahan', 'mudah', 'Berapa hasil 2/7 + 3/7?', '["5/14","6/7","5/7","1/7"]'::jsonb, 2, 'Penyebut sama, jumlahkan pembilang: 2 + 3 = 5, jadi 5/7.'),
  (44, 'pecahan', 'mudah', 'Pecahan manakah yang nilainya paling besar?', '["1/2","2/3","3/5","3/4"]'::jsonb, 3, 'Dalam desimal: 3/4 = 0,75; 2/3 ≈ 0,67; 3/5 = 0,6; 1/2 = 0,5. Yang terbesar 3/4.'),
  (45, 'pecahan', 'mudah', 'Pecahan manakah yang nilainya paling kecil?', '["1/5","1/3","1/4","1/2"]'::jsonb, 0, 'Makin besar penyebut (pembilang sama), makin kecil nilainya. Jadi 1/5 terkecil.'),
  (46, 'pecahan', 'sedang', 'Hasil 5/6 − 1/6 dalam bentuk paling sederhana adalah ...', '["1/3","2/3","5/6","3/4"]'::jsonb, 1, '5/6 − 1/6 = 4/6. Bagi 2 pembilang dan penyebut: 2/3.'),
  (47, 'pecahan', 'sedang', 'Berapa hasil 1/2 + 1/3?', '["2/5","1/5","5/6","2/6"]'::jsonb, 2, 'Samakan penyebut jadi 6: 3/6 + 2/6 = 5/6.'),
  (48, 'pecahan', 'sedang', 'Berapa hasil 3/4 − 1/2?', '["2/2","1/2","3/8","1/4"]'::jsonb, 3, 'Samakan penyebut: 3/4 − 2/4 = 1/4.'),
  (49, 'pecahan', 'sedang', 'Pecahan yang senilai dengan 2/3 adalah ...', '["4/6","2/6","4/9","3/4"]'::jsonb, 0, 'Kalikan pembilang dan penyebut dengan 2: 2/3 = 4/6.'),
  (50, 'pecahan', 'sedang', 'Bentuk paling sederhana dari 6/8 adalah ...', '["2/3","3/4","1/2","6/4"]'::jsonb, 1, 'Bagi pembilang dan penyebut dengan 2: 6/8 = 3/4.'),
  (51, 'pecahan', 'sedang', 'Berapa hasil 7/8 − 3/8 dalam bentuk paling sederhana?', '["1/4","3/4","1/2","5/8"]'::jsonb, 2, '7/8 − 3/8 = 4/8, disederhanakan menjadi 1/2.'),
  (52, 'pecahan', 'sedang', 'Pecahan biasa 7/4 jika ditulis sebagai pecahan campuran adalah ...', '["1 1/4","2 3/4","1 1/2","1 3/4"]'::jsonb, 3, '7 ÷ 4 = 1 sisa 3, jadi 1 3/4.'),
  (53, 'pecahan', 'sedang', 'Berapa 1/4 dari 80?', '["20","25","22","15"]'::jsonb, 0, '1/4 dari 80 = 80 ÷ 4 = 20.'),
  (54, 'pecahan', 'sedang', 'Berapa 3/5 dari 50?', '["25","30","32","35"]'::jsonb, 1, '50 ÷ 5 = 10, lalu 10 × 3 = 30.'),
  (55, 'pecahan', 'sulit', 'Berapa 2/3 dari 24?', '["14","18","16","20"]'::jsonb, 2, '24 ÷ 3 = 8, lalu 8 × 2 = 16.'),
  (56, 'campuran', 'mudah', 'Berapa hasil 5 + 3 × 4?', '["32","12","20","17"]'::jsonb, 3, 'Kerjakan perkalian dulu: 3 × 4 = 12, lalu 5 + 12 = 17.'),
  (57, 'campuran', 'mudah', 'Berapa hasil 20 − 6 ÷ 2?', '["17","14","23","7"]'::jsonb, 0, 'Kerjakan pembagian dulu: 6 ÷ 2 = 3, lalu 20 − 3 = 17.'),
  (58, 'campuran', 'mudah', 'Berapa hasil (8 + 4) × 3?', '["20","36","32","24"]'::jsonb, 1, 'Kerjakan yang dalam kurung dulu: 12 × 3 = 36.'),
  (59, 'campuran', 'sedang', 'Berapa hasil 100 − 4 × 15?', '["1.440","90","40","160"]'::jsonb, 2, 'Perkalian dulu: 4 × 15 = 60, lalu 100 − 60 = 40.'),
  (60, 'campuran', 'sedang', 'Berapa hasil 2 + 3 × 4 − 5?', '["15","7","11","9"]'::jsonb, 3, '3 × 4 = 12; 2 + 12 = 14; 14 − 5 = 9.'),
  (61, 'campuran', 'sedang', 'Berapa hasil 3 × (12 − 7) + 8?', '["23","33","24","13"]'::jsonb, 0, '(12 − 7) = 5; 3 × 5 = 15; 15 + 8 = 23.'),
  (62, 'campuran', 'sedang', 'Berapa hasil 36 ÷ 4 + 5 × 2?', '["18","19","21","20"]'::jsonb, 1, '36 ÷ 4 = 9 dan 5 × 2 = 10, jumlahnya 19.'),
  (63, 'campuran', 'sedang', 'Berapa hasil 18 + 24 ÷ 6 − 7?', '["14","16","15","17"]'::jsonb, 2, '24 ÷ 6 = 4; 18 + 4 = 22; 22 − 7 = 15.'),
  (64, 'campuran', 'sedang', 'Berapa hasil 15 × 4 ÷ 5 + 6?', '["17","19","20","18"]'::jsonb, 3, 'Dari kiri: 15 × 4 = 60; 60 ÷ 5 = 12; 12 + 6 = 18.'),
  (65, 'campuran', 'sedang', 'Berapa hasil (36 + 24) ÷ (2 + 3)?', '["12","13","14","11"]'::jsonb, 0, '(60) ÷ (5) = 12.'),
  (66, 'campuran', 'sulit', 'Berapa hasil 7 × 6 − 12 ÷ 3?', '["28","38","39","48"]'::jsonb, 1, '7 × 6 = 42 dan 12 ÷ 3 = 4, lalu 42 − 4 = 38.'),
  (67, 'campuran', 'sulit', 'Berapa hasil (25 − 5) ÷ 4 + 9?', '["13","15","14","16"]'::jsonb, 2, '(20) ÷ 4 = 5; 5 + 9 = 14.'),
  (68, 'campuran', 'sulit', 'Berapa hasil 50 − 3 × (4 + 6)?', '["10","30","21","20"]'::jsonb, 3, '(4 + 6) = 10; 3 × 10 = 30; 50 − 30 = 20.'),
  (69, 'campuran', 'sulit', 'Berapa hasil 144 ÷ (3 × 4) + 9?', '["21","31","22","11"]'::jsonb, 0, '(3 × 4) = 12; 144 ÷ 12 = 12; 12 + 9 = 21.'),
  (70, 'campuran', 'sulit', 'Berapa hasil 10 × 10 − 7 × 7?', '["41","51","52","61"]'::jsonb, 1, '100 − 49 = 51.'),
  (71, 'nilai_tempat', 'mudah', 'Pada bilangan 4.768, angka 7 menempati nilai tempat ...', '["Puluhan","Satuan","Ratusan","Ribuan"]'::jsonb, 2, 'Dari kanan: 8 satuan, 6 puluhan, 7 ratusan, 4 ribuan.'),
  (72, 'nilai_tempat', 'mudah', 'Berapa nilai angka 5 pada bilangan 35.206?', '["500","50","50.000","5.000"]'::jsonb, 3, 'Angka 5 berada di tempat ribuan, nilainya 5.000.'),
  (73, 'nilai_tempat', 'mudah', 'Bilangan "tiga ribu empat ratus dua puluh lima" ditulis ...', '["3.425","3.245","34.025","3.452"]'::jsonb, 0, '3.000 + 400 + 20 + 5 = 3.425.'),
  (74, 'nilai_tempat', 'mudah', 'Berapa hasil 5.000 + 600 + 7?', '["5.670","5.607","56.007","5.067"]'::jsonb, 1, '5.000 + 600 + 7 = 5.607.'),
  (75, 'nilai_tempat', 'mudah', 'Angka pada tempat ribuan dalam bilangan 82.540 adalah ...', '["8","5","2","4"]'::jsonb, 2, 'Dari kanan: 0 satuan, 4 puluhan, 5 ratusan, 2 ribuan.'),
  (76, 'nilai_tempat', 'mudah', 'Bilangan yang terdiri dari 6 ribuan, 0 ratusan, 8 puluhan, dan 3 satuan adalah ...', '["6.803","6.038","683","6.083"]'::jsonb, 3, '6.000 + 0 + 80 + 3 = 6.083.'),
  (77, 'nilai_tempat', 'sedang', 'Bilangan 4.768 dibulatkan ke ratusan terdekat menjadi ...', '["4.800","4.770","5.000","4.700"]'::jsonb, 0, 'Angka puluhan 6 (≥ 5), jadi ratusan naik: 4.800.'),
  (78, 'nilai_tempat', 'sedang', 'Bilangan 3.456 dibulatkan ke puluhan terdekat menjadi ...', '["3.450","3.460","3.500","3.400"]'::jsonb, 1, 'Angka satuan 6 (≥ 5), jadi puluhan naik: 3.460.'),
  (79, 'nilai_tempat', 'sedang', 'Bilangan 12.650 dibulatkan ke ribuan terdekat menjadi ...', '["12.000","12.700","13.000","12.600"]'::jsonb, 2, 'Angka ratusan 6 (≥ 5), jadi ribuan naik: 13.000.'),
  (80, 'nilai_tempat', 'sedang', 'Bilangan prima yang lebih dari 20 dan kurang dari 25 adalah ...', '["21","22","24","23"]'::jsonb, 3, 'Di antara 21–24: 21 = 3×7, 22 genap, 24 genap. Hanya 23 yang prima.'),
  (81, 'nilai_tempat', 'sedang', 'Bilangan ganjil terbesar yang terdiri dari 3 angka adalah ...', '["999","997","991","998"]'::jsonb, 0, '999 adalah bilangan 3 angka terbesar dan ganjil.'),
  (82, 'nilai_tempat', 'sulit', 'Bilangan terbesar yang bisa dibuat dari angka 3, 9, 1, 5 (tiap angka sekali) adalah ...', '["9.135","9.531","1.359","9.513"]'::jsonb, 1, 'Urutkan angka dari terbesar: 9, 5, 3, 1 → 9.531.'),
  (83, 'nilai_tempat', 'sulit', 'Bilangan 4 angka terkecil dari angka 4, 0, 7, 2 (tiap angka sekali, tidak diawali 0) adalah ...', '["2.074","2.407","2.047","2.470"]'::jsonb, 2, 'Angka depan terkecil bukan nol adalah 2, lalu 0, 4, 7 → 2.047.'),
  (84, 'nilai_tempat', 'sulit', 'Pada bilangan 81.240, angka 8 menempati nilai tempat ...', '["Ribuan","Ratusan","Ratus ribuan","Puluh ribuan"]'::jsonb, 3, 'Dari kanan: 0 satuan, 4 puluhan, 2 ratusan, 1 ribuan, 8 puluh ribuan.'),
  (85, 'nilai_tempat', 'sulit', 'Bilangan manakah yang paling besar?', '["5.432","5.342","5.243","5.423"]'::jsonb, 0, 'Bandingkan dari angka paling kiri: ribuan sama (5), ratusan 4 > 3 > 2; lalu puluhan 3 > 2. Jadi 5.432.'),
  (86, 'cerita', 'mudah', 'Ani punya 45 kelereng. Budi memberinya 28 kelereng lagi. Berapa kelereng Ani sekarang?', '["63","73","74","83"]'::jsonb, 1, '45 + 28 = 73 kelereng.'),
  (87, 'cerita', 'mudah', 'Sebuah toko punya 120 buku. Sebanyak 75 buku terjual. Berapa buku yang tersisa?', '["35","55","45","46"]'::jsonb, 2, '120 − 75 = 45 buku.'),
  (88, 'cerita', 'mudah', 'Ada 8 kotak pensil. Setiap kotak berisi 12 pensil. Berapa banyak pensil seluruhnya?', '["86","106","97","96"]'::jsonb, 3, '8 × 12 = 96 pensil.'),
  (89, 'cerita', 'mudah', 'Ibu membagikan 144 permen sama banyak kepada 12 anak. Berapa permen yang diterima tiap anak?', '["12","13","14","11"]'::jsonb, 0, '144 ÷ 12 = 12 permen.'),
  (90, 'cerita', 'sedang', 'Ibu membeli 3 kg apel. Harga 1 kg apel Rp18.000. Berapa uang yang harus dibayar Ibu?', '["Rp53.000","Rp54.000","Rp54.100","Rp55.000"]'::jsonb, 1, '3 × 18.000 = Rp54.000.'),
  (91, 'cerita', 'sedang', 'Rina membawa uang Rp50.000 dan berbelanja Rp37.500. Berapa sisa uang Rina?', '["Rp13.500","Rp12.000","Rp12.500","Rp87.500"]'::jsonb, 2, '50.000 − 37.500 = Rp12.500.'),
  (92, 'cerita', 'sedang', 'Di dalam bus ada 40 penumpang. Di halte, 15 orang turun dan 22 orang naik. Berapa penumpang sekarang?', '["37","57","48","47"]'::jsonb, 3, '40 − 15 = 25; 25 + 22 = 47 penumpang.'),
  (93, 'cerita', 'sedang', 'Doni membaca 25 halaman buku setiap hari selama 5 hari. Berapa halaman yang dibaca Doni?', '["125","135","126","115"]'::jsonb, 0, '5 × 25 = 125 halaman.'),
  (94, 'cerita', 'sedang', 'Sebuah aula memiliki 240 kursi yang disusun dalam 8 baris sama banyak. Berapa kursi tiap baris?', '["20","30","31","40"]'::jsonb, 1, '240 ÷ 8 = 30 kursi.'),
  (95, 'cerita', 'sedang', 'Pak Tani memanen 350 mangga pada pagi hari dan 275 mangga pada sore hari. Berapa mangga yang dipanen seluruhnya?', '["615","635","625","626"]'::jsonb, 2, '350 + 275 = 625 mangga.'),
  (96, 'cerita', 'sedang', 'Sebuah kereta melaju dengan kecepatan 60 km/jam selama 3 jam. Berapa jarak yang ditempuh?', '["170","190","181","180"]'::jsonb, 3, 'Jarak = kecepatan × waktu = 60 × 3 = 180 km.'),
  (97, 'cerita', 'sedang', 'Harga satu buku tulis Rp4.500. Berapa harga 6 buku tulis?', '["Rp27.000","Rp26.500","Rp28.000","Rp24.000"]'::jsonb, 0, '6 × 4.500 = Rp27.000.'),
  (98, 'cerita', 'sedang', 'Dua lusin pensil dibagikan sama rata kepada 6 anak. Berapa pensil yang diterima tiap anak?', '["3","4","6","5"]'::jsonb, 1, '1 lusin = 12, jadi 2 lusin = 24. Lalu 24 ÷ 6 = 4 pensil.'),
  (99, 'cerita', 'sulit', 'Dina membaca 1/4 bagian dari buku setebal 120 halaman. Berapa halaman yang sudah dibaca?', '["25","35","30","32"]'::jsonb, 2, '1/4 × 120 = 120 ÷ 4 = 30 halaman.'),
  (100, 'cerita', 'sulit', 'Seutas tali panjangnya 3 meter, lalu dipotong 85 cm. Berapa cm panjang tali yang tersisa?', '["205","225","216","215"]'::jsonb, 3, '3 meter = 300 cm. Sisa = 300 − 85 = 215 cm.')
on conflict (id) do update set
  category = excluded.category, difficulty = excluded.difficulty, text = excluded.text,
  options = excluded.options, correct_index = excluded.correct_index, explanation = excluded.explanation;
