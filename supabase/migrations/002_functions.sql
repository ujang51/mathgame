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
