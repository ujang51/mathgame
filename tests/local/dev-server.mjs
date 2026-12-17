// Server uji lokal yang meniru API Supabase: /rest/v1 (PostgREST) + /auth/v1 (login anonim).
// Realtime (WebSocket) TIDAK ditiru; aplikasi otomatis memakai polling cadangan.
import http from 'node:http';
import crypto from 'node:crypto';

const SECRET = 'test-secret-test-secret-test-secret-123456';
const PORT = Number(process.env.PORT || 54321);
const PGRST = 'http://127.0.0.1:54322';
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export function mint(sub, ttl = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64({ alg: 'HS256', typ: 'JWT' });
  const p = b64({ sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + ttl, is_anonymous: true });
  const s = crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url');
  return `${h}.${p}.${s}`;
}
const session = (uid) => {
  const t = mint(uid);
  return { access_token: t, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'r-' + uid, user: { id: uid, aud: 'authenticated', role: 'authenticated', is_anonymous: true,
    app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
};
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const url = new URL(req.url, 'http://x');
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const json = (code, o) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };

  if (url.pathname === '/auth/v1/signup') return json(200, session(crypto.randomUUID()));
  if (url.pathname === '/auth/v1/token') {
    const rt = JSON.parse(body.toString() || '{}').refresh_token || '';
    return json(200, session(rt.replace(/^r-/, '')));
  }
  if (url.pathname === '/auth/v1/user') {
    const tok = (req.headers.authorization || '').replace('Bearer ', '');
    const sub = JSON.parse(Buffer.from(tok.split('.')[1] || 'e30', 'base64url').toString()).sub;
    return json(200, session(sub).user);
  }
  if (url.pathname.startsWith('/rest/v1/')) {
    const headers = { ...req.headers, host: '127.0.0.1:54322' };
    delete headers['content-length'];
    const r = await fetch(PGRST + url.pathname.replace('/rest/v1', '') + url.search, {
      method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
    const out = Buffer.from(await r.arrayBuffer());
    const h = Object.fromEntries([...r.headers].filter(([k]) => !['content-encoding', 'transfer-encoding', 'content-length'].includes(k)));
    res.writeHead(r.status, { ...h, ...cors }); return res.end(out);
  }
  json(404, { error: 'not found (realtime tidak ditiru di server uji)' });
});
server.on('upgrade', (req, sock) => sock.destroy());
server.listen(PORT, () => console.log('dev-server di :' + PORT));
