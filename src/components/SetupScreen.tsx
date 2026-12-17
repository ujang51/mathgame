import { Logo, Page } from './ui';

export function SetupScreen() {
  return (
    <Page>
      <div className="card p-6 sm:p-8">
        <Logo size="sm" />
        <h1 className="mt-3 text-3xl font-bold">Supabase belum terhubung 🔌</h1>
        <p className="mt-2">Game ini butuh Supabase agar bisa dimainkan bersama. Ikuti langkah berikut (±10 menit):</p>
        <ol className="mt-4 list-decimal space-y-3 pl-6 text-lg">
          <li>Buat project gratis di <b>supabase.com</b>.</li>
          <li>Buka <b>SQL Editor</b>, lalu jalankan isi file <code>supabase/migrations/001_schema.sql</code>, <code>002_functions.sql</code>, dan <code>003_seed_questions.sql</code> <i>berurutan</i>.</li>
          <li>Buka <b>Authentication → Sign In / Providers</b>, aktifkan <b>Allow anonymous sign-ins</b> (pemain tidak perlu akun).</li>
          <li>Buka <b>Database → Replication</b> (atau Publications), pastikan tabel <code>rooms</code> dan <code>players</code> aktif di <code>supabase_realtime</code>. File 001 sudah melakukannya otomatis.</li>
          <li>Salin <b>Project URL</b> dan kunci <b>anon public</b> dari <b>Project Settings → API</b>.</li>
          <li>Buat file <code>.env.local</code> (lihat <code>.env.example</code>) atau isi <i>Environment Variables</i> di Vercel: <code>VITE_SUPABASE_URL</code> dan <code>VITE_SUPABASE_ANON_KEY</code>. Deploy ulang.</li>
        </ol>
        <p className="mt-4 rounded-xl bg-sun/60 p-3 font-semibold">Jangan pernah memasukkan kunci <code>service_role</code> ke aplikasi ini.</p>
      </div>
    </Page>
  );
}
