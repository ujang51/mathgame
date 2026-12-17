import { createClient } from '@supabase/supabase-js';

// Nama variabel yang diterima (Vercel kadang memperingatkan nama yang mengandung "KEY";
// gunakan VITE_SUPABASE_PUBLISHABLE atau VITE_SUPABASE_ANON bila perlu). Semuanya kunci PUBLIK.
const env = import.meta.env as Record<string, string | undefined>;
const rawUrl = env.VITE_SUPABASE_URL;
const anon =
  env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE ?? env.VITE_SUPABASE_ANON;

/** Membersihkan URL: buang spasi, kutip, garis miring akhir, dan akhiran /rest/v1 atau /auth/v1 yang sering ikut tersalin. */
export function normalizeUrl(u: string | undefined): string | undefined {
  if (!u) return u;
  return u.trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '').replace(/\/(rest|auth|realtime)\/v1(\/.*)?$/i, '').replace(/\/+$/, '');
}
const url = normalizeUrl(rawUrl);

export const isConfigured = Boolean(url && anon && !url.includes('xxxxxxxx'));

// Hanya kunci publik (anon/publishable) yang dipakai di browser. Kunci jawaban tidak pernah dikirim ke klien.
export const supabase = createClient(url || 'http://localhost:54321', (anon || 'missing').trim(), {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'math-survival-auth' },
  realtime: { params: { eventsPerSecond: 10 } },
});
