// Uji ujung-ke-ujung: Host + 2 pemain (desktop & HP) di konteks browser terpisah, permainan 15 soal penuh.
// Prasyarat: stack lokal (Postgres, PostgREST, tests/local/dev-server.mjs) dan aplikasi di http://127.0.0.1:4173
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const APP = 'http://127.0.0.1:4173/';
const SHOTS = process.env.SHOTS || '/tmp/ms-shots';
mkdirSync(SHOTS, { recursive: true });
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '54329', '-U', 'postgres', '-d', 'ms', '-Atc', q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('•', ...a);

sql(`update game_config set value=6 where key='question_seconds'; update game_config set value=3 where key in ('reveal_seconds','countdown_seconds'); update game_config set value=15 where key='total_questions'`);
sql('delete from rooms');

const consoleErrors = [];
const browser = await chromium.launch();
const mk = async (opts, name) => {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|realtime|net::ERR|Failed to load resource|fonts/i.test(m.text())) consoleErrors.push(`${name}: ${m.text()}`); });
  return { ctx, page };
};
const host = await mk({ viewport: { width: 1280, height: 800 } }, 'host');
const budi = await mk({ ...devices['Pixel 7'] }, 'budi');          // HP
const sari = await mk({ viewport: { width: 1100, height: 760 } }, 'sari');

// ───── 1. Beranda ─────
await host.page.goto(APP);
await host.page.getByRole('heading', { name: 'Cara Bermain' }).waitFor();
await host.page.screenshot({ path: `${SHOTS}/01-home-desktop.png`, fullPage: true });
await budi.page.goto(APP);
await budi.page.screenshot({ path: `${SHOTS}/02-home-mobile.png`, fullPage: true });
assert.ok(await host.page.getByRole('button', { name: /Buat Room/ }).isVisible());
assert.ok(await host.page.getByRole('button', { name: /Gabung Room/ }).isVisible());
log('beranda OK');

// ───── 2. Buat room + gabung ─────
await host.page.getByRole('button', { name: /Buat Room/ }).click();
const code = (await host.page.getByTestId('room-code').innerText()).trim();
assert.match(code, /^[A-Z2-9]{5}$/);
log('kode room', code);
const roomId = sql(`select id from rooms where code='${code}'`);

async function join(p, name, avatarIdx, codeToUse = code) {
  await p.goto(APP + '#/gabung');
  await p.getByLabel('Nama kamu').fill(name);
  await p.getByLabel('Kode room').fill(codeToUse);
  await p.getByRole('radio').nth(avatarIdx).click();
  await p.getByRole('button', { name: /Masuk ke Room/ }).click();
}
await join(budi.page, 'Budi', 0);
await budi.page.getByTestId('room-code').waitFor();
await budi.page.screenshot({ path: `${SHOTS}/03-lobby-mobile.png`, fullPage: true });

// nama kembar ditolak (huruf besar/kecil tidak dibedakan)
const dup = await mk({ viewport: { width: 800, height: 700 } }, 'dup');
await join(dup.page, 'bUDi ', 3);
await dup.page.getByText('sudah dipakai').waitFor();
log('nama kembar ditolak OK');
await dup.ctx.close();

// Host belum bisa mulai dengan 1 pemain; Host melihat perubahan tanpa reload
await host.page.waitForFunction(() => document.querySelector('[data-testid=player-count]')?.textContent?.startsWith('1/'));
assert.ok(await host.page.getByRole('button', { name: /Mulai Permainan/ }).isDisabled(), 'tombol mulai harus nonaktif untuk 1 pemain');
await join(sari.page, 'Sari', 8);
await sari.page.getByTestId('room-code').waitFor();
await host.page.waitForFunction(() => document.querySelector('[data-testid=player-count]')?.textContent?.startsWith('2/'));
// pemain biasa tidak punya tombol mulai
assert.equal(await budi.page.getByRole('button', { name: /Mulai Permainan/ }).count(), 0);
await budi.page.waitForFunction(() => document.querySelector('[data-testid=player-count]')?.textContent?.startsWith('2/'));
await host.page.screenshot({ path: `${SHOTS}/04-lobby-host.png`, fullPage: true });
log('lobby realtime OK (host & pemain melihat 2 pemain)');

// ───── 3. Mulai & mainkan 15 soal ─────
await host.page.getByRole('button', { name: /Mulai Permainan/ }).click();
await budi.page.getByTestId('countdown').waitFor();
await budi.page.screenshot({ path: `${SHOTS}/05-countdown-mobile.png` });

const correctPos = (idx) => Number(sql(`select array_position(rq.option_order, q.correct_index)-1 from room_questions rq join questions q on q.id=rq.question_id where rq.room_id='${roomId}' and rq.game_no=1 and rq.idx=${idx}`));
const L = 'ABCD';
let hostClosed = false, reloaded = false, shotsDone = new Set();
const handled = new Set();
const t0 = Date.now();
let timerSeen = [];

while (Date.now() - t0 < 170000) {
  const [phase, idxStr] = sql(`select phase||'|'||q_index from rooms where id='${roomId}'`).split('|');   // satu query = konsisten
  if (phase === 'finished') break;
  const idx = Number(idxStr);
  if (phase === 'question' && !handled.has(idx)) {
    handled.add(idx);
    const c = correctPos(idx);
    await budi.page.getByTestId('q-number').filter({ hasText: `Soal ${idx + 1}/15` }).waitFor({ timeout: 8000 });
    // timer tersinkron: bandingkan angka timer di 3 perangkat
    const tv = await Promise.all([host.page, budi.page, sari.page].map((p) => p.getByTestId('timer').innerText().catch(() => '?')));
    timerSeen.push(tv.join('/'));

    // Budi (HP) selalu benar
    await budi.page.getByTestId(`opt-${L[c]}`).click();
    // Sari hanya menjawab soal pertama (salah), sesudah itu mewarisi pilihan terakhir
    if (idx === 0) await sari.page.getByTestId(`opt-${L[(c + 1) % 4]}`).click();

    // jawaban terkunci: tombol lain nonaktif & petunjuk terkunci muncul
    await budi.page.getByTestId('hint').filter({ hasText: 'terkunci' }).waitFor({ timeout: 3000 });
    assert.equal(await budi.page.getByTestId(`opt-${L[(c + 1) % 4]}`).isDisabled(), true, 'pilihan lain harus nonaktif setelah menjawab');
    if (idx === 0) {
      await sari.page.getByTestId('hint').filter({ hasText: 'terkunci' }).waitFor();
      // Host melihat jumlah yang sudah menjawab
      await host.page.getByTestId('answered-count').filter({ hasText: '2/2' }).waitFor({ timeout: 3000 });
      await budi.page.screenshot({ path: `${SHOTS}/06-question-mobile.png` });
      await host.page.screenshot({ path: `${SHOTS}/07-question-host.png` });
      // tidak ada kunci jawaban di DOM / jaringan sebelum waktu habis
      const html = await budi.page.content();
      assert.ok(!/Jawaban benar/.test(html), 'kunci tidak boleh tampil sebelum waktu habis');
    }
    if (idx === 1) {  // Sari tidak menjawab -> petunjuk warisan
      await sari.page.getByTestId('hint').filter({ hasText: 'pilihan terakhirmu' }).waitFor();
    }
    if (idx === 3 && !hostClosed) { await host.page.close(); hostClosed = true; log('Host ditutup di soal 4 (simulasi terputus)'); }
    if (idx === 5 && !reloaded) { await budi.page.reload(); await budi.page.getByTestId('q-number').waitFor(); reloaded = true; log('Budi reload di soal 6 -> masuk kembali OK'); }
  }
  if (phase === 'reveal' && !shotsDone.has(idx)) {
    shotsDone.add(idx);
    try { await budi.page.getByTestId('explanation').waitFor({ timeout: 4000 }); }
    catch (e) {
      console.error(`GAGAL menunggu penjelasan di soal ${idx + 1}. DB phase=${sql(`select phase||' q='||q_index from rooms where id='${roomId}'`)}`);
      console.error('DB waktu:', sql(`select phase||' q='||q_index||' mulai='||phase_started_at||' akhir='||phase_ends_at||' sekarang='||clock_timestamp() from rooms where id='${roomId}'`));
      console.error('Aktivitas DB:', sql(`select coalesce(string_agg(state||'/'||coalesce(wait_event_type,'-')||'/'||(now()-query_start)::text||'/'||left(query,60), E'\n'),'(kosong)') from pg_stat_activity where datname='ms' and state<>'idle' and pid<>pg_backend_pid()`));
      console.error('Layar Sari:', (await sari.page.innerText('body')).replace(/\n+/g, ' | ').slice(0, 300));
      console.error('Layar Budi:', (await budi.page.innerText('body')).replace(/\n+/g, ' | ').slice(0, 400));
      await budi.page.screenshot({ path: `${SHOTS}/FAIL.png`, fullPage: true });
      throw e;
    }
    const box = await budi.page.getByTestId('result-box').innerText();
    assert.match(box, /Benar|Salah|tereliminasi|menonton/);
    // teks hasil harus terbaca: warna teks != warna latar (bug sebelumnya: putih di atas putih)
    const [fg, bg] = await budi.page.getByTestId('result-box').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
    assert.notEqual(fg, bg, `teks hasil tak terbaca di soal ${idx + 1}: fg=${fg} bg=${bg} teks=${box}`);
    if (/Salah/.test(box)) assert.notEqual(bg, 'rgb(255, 255, 255)', 'kotak salah harus berwarna');
    if (idx === 0) {
      assert.match(box, /Benar!/);
      await budi.page.screenshot({ path: `${SHOTS}/08-reveal-mobile.png`, fullPage: true });
      await sari.page.screenshot({ path: `${SHOTS}/09-reveal-sari.png`, fullPage: true });
      assert.match(await sari.page.getByTestId('result-box').innerText(), /Salah/);
      const [sfg, sbg] = await sari.page.getByTestId('result-box').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
      assert.equal(sbg, 'rgb(255, 93, 115)', `kotak salah harus berlatar coral, dapat ${sbg}`);
      assert.equal(sfg, 'rgb(255, 255, 255)', 'teks kotak salah harus putih');
    }
    if (idx === 1) assert.match(await sari.page.getByTestId('result-box').innerText(), /pilihan terakhirmu|Benar|Salah/);
  }
  await sleep(150);
}
const final = sql(`select phase from rooms where id='${roomId}'`);
assert.equal(final, 'finished', 'game harus selesai walau Host ditutup');
log('15 soal selesai. Timer terbaca (host/budi/sari) contoh:', timerSeen.slice(0, 4).join(' | '));

// ───── 4. Hasil akhir ─────
await budi.page.getByTestId('winner').waitFor({ timeout: 6000 });
await sleep(800);
await budi.page.screenshot({ path: `${SHOTS}/10-results-mobile.png`, fullPage: true });
await sari.page.getByTestId('winner').waitFor();
await sari.page.screenshot({ path: `${SHOTS}/11-results-desktop.png`, fullPage: true });
assert.match(await budi.page.getByTestId('winner').innerText(), /Budi/);
assert.ok(await budi.page.getByTestId('podium-1').isVisible());
const dbRows = sql(`select name||':'||score||':'||lives||':'||correct_count||':'||wrong_count||':'||best_streak from players where room_id='${roomId}' order by score desc`).split('\n');
log('DB:', dbRows.join('  '));
const [budiRow] = dbRows;
assert.equal(budiRow.split(':')[1], '2095', 'Budi benar semua = 2095');
const tableText = await sari.page.getByTestId('ranking').innerText();
assert.ok(tableText.includes('2095') && tableText.includes('Sari'));
// pemain tidak punya tombol Main Lagi, tapi punya Kembali ke Beranda
assert.equal(await budi.page.getByRole('button', { name: /Main Lagi/ }).count(), 0);
assert.ok(await budi.page.getByRole('button', { name: /Kembali ke Beranda/ }).isVisible());

// ───── 5. Host kembali (sesi sama) lalu Main Lagi ─────
const host2 = await host.ctx.newPage();
await host2.goto(APP + '#/room/' + code);
await host2.getByRole('button', { name: /Main Lagi/ }).click();
await budi.page.getByTestId('countdown').waitFor({ timeout: 6000 });
await budi.page.getByTestId('q-number').waitFor({ timeout: 8000 });
assert.equal((await budi.page.getByTestId('my-score').innerText()).trim(), '0', 'skor direset di game baru');
const g2 = sql(`select count(distinct question_id) from room_questions where room_id='${roomId}' and game_no=2`);
const overlap = sql(`select count(*) from room_questions a join room_questions b on a.question_id=b.question_id and a.game_no=1 and b.game_no=2 and a.room_id=b.room_id where a.room_id='${roomId}'`);
assert.equal(g2, '15'); assert.equal(overlap, '0', 'Main Lagi memakai 15 soal baru');
log('Main Lagi OK: game 2 dimulai, 15 soal baru, 0 soal ulang');

console.log('\nError konsol tak terduga:', consoleErrors.length ? consoleErrors : 'tidak ada');
await browser.close();
console.log('\nE2E LULUS ✔  Screenshot di', SHOTS);
