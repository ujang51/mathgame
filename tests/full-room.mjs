// Tampilan dengan 30 pemain penuh (lobby, papan peringkat, hasil) di HP & desktop. Pemain dibuat via API.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const BASE = 'http://127.0.0.1:54321', APP = 'http://127.0.0.1:4173/', SHOTS = process.env.SHOTS || '/tmp/ms-shots';
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '54329', '-U', 'postgres', '-d', 'ms', '-Atc', q]).toString().trim();
sql(`update game_config set value=6 where key='question_seconds'; update game_config set value=3 where key in ('reveal_seconds','countdown_seconds')`);
const user = async () => { const s = await (await fetch(BASE + '/auth/v1/signup', { method: 'POST', body: '{}' })).json(); return { id: s.user.id, token: s.access_token }; };
const rpc = async (u, fn, args = {}) => { const r = await fetch(`${BASE}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { authorization: 'Bearer ' + u.token, apikey: 'x', 'content-type': 'application/json' }, body: JSON.stringify(args) }); const t = await r.json(); if (!r.ok) throw new Error(t.message); return t; };
const names = ['Aditya','Bunga','Citra','Dimas','Eka','Fajar','Gita','Hana','Indra','Joko','Kirana','Lintang','Maya','Nanda','Olivia','Putra','Qori','Rafi','Sekar','Tegar','Umar','Vina','Wahyu','Xena','Yusuf','Zahra','Alfian Putra','Bagas','Cindy','Dewi'];
const host = await user();
const room = await rpc(host, 'create_room');
const ps = [];
for (let i = 0; i < 30; i++) { const u = await user(); await rpc(u, 'join_room', { p_code: room.code, p_name: names[i], p_avatar: 'a' + ((i % 12) + 1) }); ps.push(u); }
const b = await chromium.launch();
const mobile = await b.newContext({ ...devices['iPhone SE'] }); const mp = await mobile.newPage();
const injectSession = async (ctx, u) => ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), ['math-survival-auth', JSON.stringify({ access_token: u.token, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r-' + u.id, user: { id: u.id, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString(), is_anonymous: true } })]);
await injectSession(mobile, host);
await mp.goto(`${APP}#/room/${room.code}`);
await mp.getByTestId('player-count').waitFor();
console.log('lobby 30 pemain:', await mp.getByTestId('player-count').innerText());
await mp.screenshot({ path: `${SHOTS}/20-lobby30-mobile.png`, fullPage: true });
// start & ambil layar host selama soal berlangsung
const hostDesktop = await b.newContext({ viewport: { width: 1366, height: 768 } }); const hp = await hostDesktop.newPage();
await injectSession(hostDesktop, host);
await hp.goto(`${APP}#/room/${room.code}`); await hp.getByRole('button', { name: /Mulai Permainan/ }).click();
await hp.getByTestId('q-number').waitFor({ timeout: 10000 });
// 20 pemain menjawab, 10 tidak
const rid = room.room_id;
await Promise.all(ps.slice(0, 20).map((u, i) => rpc(u, 'submit_answer', { p_room: rid, p_choice: i % 4 }).catch(() => {})));
await hp.getByTestId('answered-count').filter({ hasText: '20/30' }).waitFor({ timeout: 8000 });
console.log('host:', await hp.getByTestId('answered-count').innerText());
await hp.screenshot({ path: `${SHOTS}/21-question30-host.png` });
await hp.getByTestId('explanation').waitFor({ timeout: 12000 });
await hp.screenshot({ path: `${SHOTS}/22-reveal30-host.png` });
await b.close();
