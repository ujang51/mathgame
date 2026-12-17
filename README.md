# Math Survival – Kuis Matematika Multiplayer

React + TypeScript + Tailwind + Supabase (Postgres, Realtime, Anonymous Auth) + Vercel.
Hingga 30 pemain per room, 15 soal acak dari bank 100 soal, 15 detik per soal, nyawa 5, bonus streak.
Host **tidak ikut bermain**: hanya menonton dan mengatur permainan.

## 1. Konfigurasi Supabase (±10 menit)
1. Buat project di https://supabase.com.
2. **SQL Editor** → tempel seluruh isi `supabase/setup_all.sql` lalu **Run** (sama dengan menjalankan 001, 002, 003 berurutan; aman dijalankan ulang).
3. **Authentication → Sign In / Providers** → aktifkan **Allow anonymous sign-ins** (pemain tanpa akun).
4. **Project Settings → API** → salin *Project URL* dan kunci **anon public**.
5. Salin `.env.example` menjadi `.env.local`, isi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`.
   Jangan pernah memakai kunci `service_role`/Secret di aplikasi ini. Nama alternatif untuk kunci: `VITE_SUPABASE_PUBLISHABLE` (berguna bila Vercel memperingatkan nama berisi "KEY").

## 2. Jalankan lokal
```bash
npm install
npm run dev
```

## 3. Deploy ke Vercel
Import repo → Framework: Vite → tambahkan dua Environment Variables di atas → Deploy.

## Cara kerja & keamanan
- Semua logika (skor, nyawa, streak, timer, pemilihan soal) ada di fungsi Postgres (`002_functions.sql`). Klien hanya memanggil RPC.
- Tabel `questions`, `answers`, `room_questions`, `player_private` tertutup RLS: kunci jawaban tidak pernah dikirim ke klien sebelum soal ditutup.
- Timer memakai jam server (`phase_ends_at`). Semua klien memanggil `advance_if_due` saat waktu habis; server hanya memproses sekali, sehingga Host yang terputus tidak menghentikan permainan.
- Pemain masuk kembali otomatis (sesi anonim tersimpan di browser). Data room disimpan 7 hari.
- Durasi/jumlah soal dapat diubah di tabel `game_config` (mis. `question_seconds`).

## Pengujian
```bash
npm run questions:validate   # validasi 100 soal
npm run typecheck
```
Uji backend/e2e memakai Postgres + PostgREST lokal (`tests/local/`), lihat `tests/`.
