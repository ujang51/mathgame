// Tes integrasi backend (SQL + RLS) lewat API yang sama dengan yang dipakai klien.
// Prasyarat: tests/local/start-db.sh, PostgREST, dan tests/local/dev-server.mjs sedang berjalan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const BASE = 'http://127.0.0.1:54321';
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '54329', '-U', 'postgres', '-d', 'ms', '-Atc', q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newUser() {
  const s = await (await fetch(BASE + '/auth/v1/signup', { method: 'POST', body: '{}' })).json();
  return { id: s.user.id, token: s.access_token };
}
async function api(u, path, init = {}) {
  const r = await fetch(BASE + '/rest/v1/' + path, { ...init, headers: { authorization: 'Bearer ' + u.token, apikey: 'x', 'content-type': 'application/json', ...(init.headers || {}) } });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
async function rpc(u, fn, args = {}) {
  const r = await api(u, 'rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });
  if (r.status >= 300) { const e = new Error(r.body?.message || JSON.stringify(r.body)); e.code = r.body?.message; throw e; }
  return r.body;
}
const expectErr = async (p, code) => { await assert.rejects(p, (e) => e.code === code, `harus gagal dengan ${code}`); };

async function makeRoom(nPlayers, prefix = 'P') {
  const host = await newUser();
  const room = await rpc(host, 'create_room');
  const players = [];
  for (let i = 0; i < nPlayers; i++) {
    const u = await newUser();
    u.name = `${prefix}${i + 1}`;
    u.pid = (await rpc(u, 'join_room', { p_code: room.code, p_name: u.name, p_avatar: 'a' + ((i % 12) + 1) })).player_id;
    players.push(u);
  }
  return { host, room, players };
}
const state = (u, code) => rpc(u, 'get_room_state', { p_code: code });
const correctPos = (roomId, game, idx) => Number(sql(`select array_position(rq.option_order, q.correct_index)-1 from room_questions rq join questions q on q.id=rq.question_id where rq.room_id='${roomId}' and rq.game_no=${game} and rq.idx=${idx}`));

// Model referensi independen untuk aturan skor/nyawa/streak/warisan jawaban.
function model(correct, picks) {
  const s = { score: 0, lives: 5, streak: 0, best: 0, ok: 0, bad: 0, elim: false, last: null };
  correct.forEach((c, i) => {
    if (s.elim) return;
    let choice = s.last;
    if (picks[i] !== undefined) { choice = picks[i]; s.last = picks[i]; }
    if (choice === c) {
      s.streak++; s.best = Math.max(s.best, s.streak); s.ok++;
      s.score += 100 + (s.streak >= 2 ? 5 * s.streak : 0);
    } else { s.lives--; s.streak = 0; s.bad++; if (s.lives <= 0) s.elim = true; }
  });
  return s;
}

test.before(() => {
  sql(`update game_config set value=2 where key='question_seconds'; update game_config set value=1 where key in ('reveal_seconds','countdown_seconds'); update game_config set value=30 where key='max_players'`);
  sql('delete from rooms');
});

test('bank soal: 100 soal, komposisi tepat, tidak bisa dibaca klien', async () => {
  assert.equal(sql('select count(*) from questions'), '100');
  assert.equal(sql("select string_agg(category||':'||n, ',' order by category) from (select category, count(*) n from questions group by 1) t"),
    'cerita:15,kali_bagi:20,nilai_tempat:15,pecahan:15,tambah_kurang:20,campuran:15'.split(',').sort().join(','));
  const u = await newUser();
  for (const t of ['questions', 'answers', 'player_private', 'room_questions', 'game_config']) {
    const r = await api(u, t + '?select=*');
    assert.ok([401, 403].includes(r.status), `${t} harus tertutup, status ${r.status}`);
  }
  // tidak bisa menulis langsung ke tabel mana pun
  for (const t of ['rooms', 'players']) {
    const r = await api(u, t, { method: 'POST', body: JSON.stringify({}) });
    assert.ok([401, 403].includes(r.status), `tulis ${t} harus ditolak`);
  }
});

test('lobby: nama unik, batas pemain, host tidak bermain, mulai butuh 2 pemain', async () => {
  const { host, room, players } = await makeRoom(1);
  await expectErr(rpc(await newUser(), 'join_room', { p_code: room.code, p_name: ' p1 ', p_avatar: 'a2' }), 'NAME_TAKEN');
  await expectErr(rpc(await newUser(), 'join_room', { p_code: room.code, p_name: 'x', p_avatar: 'a2' }), 'NAME_INVALID');
  await expectErr(rpc(await newUser(), 'join_room', { p_code: room.code, p_name: 'Budi', p_avatar: 'zzz' }), 'AVATAR_INVALID');
  await expectErr(rpc(await newUser(), 'join_room', { p_code: 'XXXXX', p_name: 'Budi', p_avatar: 'a1' }), 'ROOM_NOT_FOUND');
  await expectErr(rpc(host, 'join_room', { p_code: room.code, p_name: 'Guru', p_avatar: 'a1' }), 'HOST_CANNOT_JOIN');
  await expectErr(rpc(host, 'start_game', { p_room: room.room_id }), 'NEED_MORE_PLAYERS');
  const p2 = await newUser();
  await rpc(p2, 'join_room', { p_code: room.code, p_name: 'Budi', p_avatar: 'a3' });
  await expectErr(rpc(p2, 'start_game', { p_room: room.room_id }), 'NOT_HOST');
  // masuk kembali dengan sesi yang sama = reconnect
  assert.equal((await rpc(p2, 'join_room', { p_code: room.code, p_name: 'Budi', p_avatar: 'a3' })).rejoined, true);
  // orang luar tidak boleh melihat room
  const outsider = await newUser();
  await expectErr(state(outsider, room.code), 'NOT_MEMBER');
  assert.deepEqual((await api(outsider, 'rooms?select=*')).body, []);
  assert.equal((await api(host, 'rooms?select=id')).body.length, 1);
  const st = await state(host, room.code);
  assert.equal(st.me.role, 'host'); assert.equal(st.players.length, 2);
  assert.ok(!('user_id' in st.players[0]), 'user_id pemain tidak boleh bocor');
});

test('lobby: 35 pemain bergabung bersamaan -> tepat 30 diterima; nama kembar bersamaan -> 1 diterima', async () => {
  const host = await newUser();
  const room = await rpc(host, 'create_room');
  const users = await Promise.all(Array.from({ length: 35 }, newUser));
  const res = await Promise.allSettled(users.map((u, i) => rpc(u, 'join_room', { p_code: room.code, p_name: 'Anak' + i, p_avatar: 'a1' })));
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 30);
  assert.ok(res.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'ROOM_FULL'));
  const h2 = await newUser(); const room2 = await rpc(h2, 'create_room');
  const us = await Promise.all(Array.from({ length: 6 }, newUser));
  const r2 = await Promise.allSettled(us.map((u) => rpc(u, 'join_room', { p_code: room2.code, p_name: 'Sama', p_avatar: 'a1' })));
  assert.equal(r2.filter((r) => r.status === 'fulfilled').length, 1);
  assert.ok(r2.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'NAME_TAKEN'));
});

test('permainan penuh: skor/nyawa/streak/warisan jawaban cocok dengan model; host terputus; 1 jawaban; telat ditolak; rematch', { timeout: 150000 }, async () => {
  const { host, room, players } = await makeRoom(6);
  const [P1, P2, P3, P4, P5, P6] = players;
  await rpc(host, 'start_game', { p_room: room.room_id });
  await expectErr(rpc(await newUser(), 'join_room', { p_code: room.code, p_name: 'Telat', p_avatar: 'a1' }), 'GAME_ALREADY_STARTED');
  await expectErr(rpc(host, 'start_game', { p_room: room.room_id }), 'ALREADY_STARTED');
  // Mulai sini HOST TIDAK MENYENTUH room lagi (simulasi terputus).

  const picks = new Map(players.map((p) => [p.id, {}]));
  const handled = new Set();
  const correct = [];
  let eliminatedRejects = 0;
  const t0 = Date.now();
  let st;
  while (Date.now() - t0 < 120000) {
    st = await state(P1, room.code);
    if (st.room.phase === 'reveal' && st.room.q_index === 0) {
      assert.equal(st.room.reveal.correct_pos, correct[0]);
      assert.ok(st.room.reveal.explanation.length > 5);
      await expectErr(rpc(P1, 'submit_answer', { p_room: room.room_id, p_choice: 0 }), 'NOT_ACCEPTING');
    }
    // semua pemain memanggil advance (ala klien); hanya satu yang efektif
    await Promise.all(players.map((p) => rpc(p, 'advance_if_due', { p_room: room.room_id }).catch(() => {})));
    if (st.room.phase === 'finished') break;
    if (st.room.phase === 'question' && !handled.has(st.room.q_index)) {
      const i = st.room.q_index; handled.add(i);
      const c = correctPos(room.room_id, 1, i); correct[i] = c;
      if (i === 0) {
        // rahasia: tidak ada kunci/penjelasan di payload saat soal berjalan
        const raw = JSON.stringify(st);
        assert.equal(st.room.reveal, null);
        assert.ok(!raw.includes('correct_pos') && !raw.includes('explanation') && !raw.includes('correct_index'));
        assert.equal(st.room.question.options.length, 4);
      }
      const act = async (p, ch) => {
        try { await rpc(p, 'submit_answer', { p_room: room.room_id, p_choice: ch }); picks.get(p.id)[i] = ch; }
        catch (e) { if (e.code !== 'ELIMINATED') throw e; eliminatedRejects++; }   // server menolak pemain tereliminasi
      };
      const jobs = [act(P1, c), act(P2, (c + 1) % 4)];
      if (i === 0) jobs.push(act(P4, 0));             // P4 hanya menjawab sekali, lalu mewarisi
      if (i % 2 === 0) jobs.push(act(P5, (i * 7 + 1) % 4)); // P5 menjawab soal genap saja
      if (i === 3) jobs.push(act(P6, c));              // P6 baru menjawab di soal ke-4
      await Promise.all(jobs.map((j) => j.catch((e) => { throw e; })));
      // satu jawaban saja
      if (i === 1) await expectErr(rpc(P1, 'submit_answer', { p_room: room.room_id, p_choice: (c + 1) % 4 }), 'ALREADY_ANSWERED');
      // P3 tidak menjawab. Jawaban tidak diterima setelah waktu habis:
      if (i === 0) {
        await sleep(Math.max(0, new Date(st.room.phase_ends_at) - Date.now()) + 150);
        await expectErr(rpc(P3, 'submit_answer', { p_room: room.room_id, p_choice: c }), 'TIME_UP');
      }
    }
    await sleep(120);
  }
  st = await state(P1, room.code);
  assert.equal(st.room.phase, 'finished', 'permainan harus selesai tanpa Host');
  assert.equal(st.room.status, 'finished');

  // dibandingkan dengan model referensi
  const byName = Object.fromEntries(st.players.map((p) => [p.name, p]));
  for (const p of players) {
    const m = model(correct, picks.get(p.id));
    const got = byName[p.name];
    assert.deepEqual(
      { score: got.score, lives: got.lives, streak: got.streak, best: got.best_streak, ok: got.correct_count, bad: got.wrong_count, elim: got.eliminated },
      { score: m.score, lives: m.lives, streak: m.streak, best: m.best, ok: m.ok, bad: m.bad, elim: m.elim }, `pemain ${p.name}`);
  }
  assert.ok(eliminatedRejects > 0, 'server harus menolak jawaban pemain tereliminasi');
  assert.equal(byName.P1.score, 2095, 'P1 benar semua: 1500 + bonus streak 595');
  assert.equal(byName.P1.best_streak, 15);
  assert.equal(byName.P2.eliminated, true); assert.equal(byName.P2.lives, 0); assert.equal(byName.P2.correct_count, 0);
  assert.equal(byName.P3.eliminated, true, 'tidak pernah menjawab -> salah terus -> tereliminasi');
  assert.equal(byName.P3.wrong_count, 5, 'berhenti dihitung setelah tereliminasi');
  assert.equal(sql(`select count(*) from answers where room_id='${room.room_id}' and game_no=1 and idx=0`), '6', 'semua 6 pemain hidup punya 1 baris jawaban di soal 1 (yang tidak menjawab dicatat otomatis)');
  assert.equal(sql(`select count(*) from answers where room_id='${room.room_id}' and game_no=1 and idx=0 and is_auto`), '2', 'P3 dan P6 tidak menjawab -> baris otomatis');
  assert.equal(sql(`select count(*) from (select player_id from answers where room_id='${room.room_id}' group by game_no, idx, player_id having count(*)>1) t`), '0', 'tidak ada jawaban ganda');
  console.log('   skor akhir:', st.players.map((p) => `${p.name}=${p.score}/${p.lives}♥`).join(' '));

  // eliminasi: pemain tereliminasi tidak boleh menjawab (diuji di game 2 di bawah) — rematch
  const g1 = sql(`select string_agg(question_id::text, ',') from room_questions where room_id='${room.room_id}' and game_no=1`).split(',');
  assert.equal(g1.length, 15); assert.equal(new Set(g1).size, 15, 'tidak ada soal ganda dalam satu permainan');
  await expectErr(rpc(P1, 'start_game', { p_room: room.room_id }), 'NOT_HOST');
  await rpc(host, 'start_game', { p_room: room.room_id });
  const st2 = await state(host, room.code);
  assert.equal(st2.room.game_no, 2); assert.equal(st2.room.phase, 'countdown');
  assert.ok(st2.players.every((p) => p.score === 0 && p.lives === 5 && !p.eliminated && p.streak === 0), 'statistik direset');
  const g2 = sql(`select string_agg(question_id::text, ',') from room_questions where room_id='${room.room_id}' and game_no=2`).split(',');
  assert.equal(g2.filter((x) => g1.includes(x)).length, 0, 'soal rematch tidak mengulang game sebelumnya');
  // last_choice direset: pemain P4 yang tadinya mewarisi pilihan lama tidak membawa pilihan ke game baru
  assert.equal(sql(`select count(*) from player_private where room_id='${room.room_id}' and last_choice is not null`), '0');
  // urutan kesulitan naik & kategori beragam
  assert.equal(sql(`select count(distinct q.category) from room_questions rq join questions q on q.id=rq.question_id where rq.room_id='${room.room_id}' and rq.game_no=2`), '6');
});

test('eliminasi: pemain tereliminasi tidak bisa menjawab; semua tereliminasi -> game berakhir lebih awal', { timeout: 90000 }, async () => {
  const { host, room, players } = await makeRoom(2, 'Q');
  await rpc(host, 'start_game', { p_room: room.room_id });
  const handled = new Set(); const t0 = Date.now(); let st; let triedElim = false;
  while (Date.now() - t0 < 80000) {
    st = await state(players[0], room.code);
    await Promise.all(players.map((p) => rpc(p, 'advance_if_due', { p_room: room.room_id }).catch(() => {})));
    if (st.room.phase === 'finished') break;
    if (st.room.phase === 'question' && !handled.has(st.room.q_index)) {
      const i = st.room.q_index; handled.add(i);
      const c = correctPos(room.room_id, 1, i);
      const me = st.players.find((p) => p.id === players[0].pid);
      if (me.eliminated) { await expectErr(rpc(players[0], 'submit_answer', { p_room: room.room_id, p_choice: c }), 'ELIMINATED'); triedElim = true; }
      else await Promise.all(players.map((p) => rpc(p, 'submit_answer', { p_room: room.room_id, p_choice: (c + 1) % 4 })));
    }
    await sleep(120);
  }
  st = await state(host, room.code);
  assert.equal(st.room.phase, 'finished');
  assert.equal(st.room.q_index, 4, 'berakhir setelah soal ke-5 karena semua tereliminasi');
  assert.ok(st.players.every((p) => p.eliminated && p.lives === 0 && p.wrong_count === 5));
  assert.equal(triedElim, false);
});

test('eliminasi: pemain tereliminasi ditolak submit_answer saat sisa pemain masih hidup', { timeout: 90000 }, async () => {
  const { host, room, players } = await makeRoom(2, 'R');
  await rpc(host, 'start_game', { p_room: room.room_id });
  const handled = new Set(); const t0 = Date.now(); let st; let checked = false;
  while (Date.now() - t0 < 80000 && !checked) {
    st = await state(players[0], room.code);
    await Promise.all(players.map((p) => rpc(p, 'advance_if_due', { p_room: room.room_id }).catch(() => {})));
    if (st.room.phase === 'question' && !handled.has(st.room.q_index)) {
      const i = st.room.q_index; handled.add(i);
      const c = correctPos(room.room_id, 1, i);
      const me = st.players.find((p) => p.id === players[1].pid);
      if (me.eliminated) { await expectErr(rpc(players[1], 'submit_answer', { p_room: room.room_id, p_choice: c }), 'ELIMINATED'); checked = true; }
      else { await rpc(players[0], 'submit_answer', { p_room: room.room_id, p_choice: c }); await rpc(players[1], 'submit_answer', { p_room: room.room_id, p_choice: (c + 1) % 4 }); }
    }
    await sleep(120);
  }
  assert.ok(checked, 'harus sempat menguji pemain tereliminasi');
});

test('balapan: 30 pemain menjawab & 30 advance bersamaan tetap konsisten', { timeout: 60000 }, async () => {
  const { host, room, players } = await makeRoom(30, 'C');
  await rpc(host, 'start_game', { p_room: room.room_id });
  let st;
  for (let k = 0; k < 100; k++) { await Promise.all(players.map((p) => rpc(p, 'advance_if_due', { p_room: room.room_id }))); st = await state(host, room.code); if (st.room.phase === 'question') break; await sleep(100); }
  assert.equal(st.room.phase, 'question');
  const c = correctPos(room.room_id, 1, 0);
  const res = await Promise.allSettled([...players, ...players].map((p) => rpc(p, 'submit_answer', { p_room: room.room_id, p_choice: c })));
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 30, 'tiap pemain tepat 1 jawaban diterima');
  await sleep(2300);
  await Promise.all(players.flatMap((p) => [rpc(p, 'advance_if_due', { p_room: room.room_id }), rpc(p, 'advance_if_due', { p_room: room.room_id })]));
  st = await state(host, room.code);
  assert.equal(st.room.phase, 'reveal');
  assert.ok(st.players.every((p) => p.score === 100 && p.streak === 1 && p.lives === 5), 'skor tepat 100, tidak dobel');
  assert.equal(sql(`select count(*) from answers where room_id='${room.room_id}' and idx=0`), '30');
});
