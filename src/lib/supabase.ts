import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && anon && !url.includes('xxxxxxxx'));

// Hanya kunci "anon" yang dipakai di browser. Kunci jawaban tidak pernah dikirim ke klien.
export const supabase = createClient(url || 'http://localhost:54321', anon || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'math-survival-auth' },
  realtime: { params: { eventsPerSecond: 10 } },
});
