import { useState } from 'react';
import { api } from '../lib/api';
import { friendly, GameError } from '../lib/errors';
import { lastRoom, rememberRoom } from '../lib/session';
import { Banner, Logo, Page } from '../components/ui';

const STEPS = [
  { e: '🏠', t: 'Host membuat room', d: 'Guru atau teman membuat room dan membagikan kode 5 huruf.' },
  { e: '🧑‍🤝‍🧑', t: 'Pemain bergabung', d: 'Masukkan nama, kode room, dan pilih avatar. Maksimal 30 pemain.' },
  { e: '⏱️', t: '15 soal, 15 detik', d: 'Semua pemain mendapat soal dan waktu yang sama. Pilih A, B, C, atau D — jawaban langsung terkunci.' },
  { e: '⭐', t: 'Kumpulkan poin', d: 'Benar = 100 poin + bonus streak. Makin panjang streak, makin besar bonusnya.' },
  { e: '❤️', t: 'Jaga nyawamu', d: 'Mulai dengan 5 nyawa. Salah = nyawa −1. Nyawa habis, kamu hanya bisa menonton.' },
  { e: '🏆', t: 'Jadi juara!', d: 'Peringkat: skor tertinggi, lalu nyawa terbanyak, lalu jawaban benar terbanyak.' },
];

export function Home({ go }: { go: (to: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const resume = lastRoom();

  const create = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.createRoom();
      rememberRoom(r.code);
      go('/room/' + r.code);
    } catch (e) {
      setErr(friendly(e instanceof GameError ? e.code : 'NETWORK', e instanceof Error ? e.message : undefined));
      setBusy(false);
    }
  };

  return (
    <Page>
      <header className="animate-rise pt-4 text-center sm:pt-8">
        <div className="animate-float mb-3 text-7xl sm:text-8xl" aria-hidden>🧮</div>
        <h1 className="sr-only">Math Survival</h1>
        <div className="flex justify-center"><Logo /></div>
        <p className="mx-auto mt-4 max-w-md text-xl font-medium sm:text-2xl">
          Kuis matematika seru bareng teman sekelas! Jawab cepat, jaga nyawa, dan jadilah <b className="text-grape">juara</b>.
        </p>
      </header>

      <div className="mt-7 space-y-4">
        {err && <Banner tone="bad">{err}</Banner>}
        {resume && (
          <button className="btn btn-sun w-full" onClick={() => go('/room/' + resume)}>↩️ Lanjutkan room {resume}</button>
        )}
        <button className="btn btn-sun w-full !min-h-[4.5rem] text-2xl sm:text-3xl" onClick={create} disabled={busy}>
          {busy ? 'Membuat room…' : '🏠 Buat Room'}
        </button>
        <button className="btn btn-sky w-full !min-h-[4.5rem] text-2xl sm:text-3xl" onClick={() => go('/gabung')}>
          🎮 Gabung Room
        </button>
      </div>

      <section className="card mt-8 p-5 sm:p-7" aria-labelledby="cara">
        <h2 id="cara" className="mb-4 text-3xl font-bold">Cara Bermain</h2>
        <ol className="space-y-4">
          {STEPS.map((s, i) => (
            <li key={s.t} className="flex gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-[3px] border-ink bg-sun text-2xl" aria-hidden>{s.e}</span>
              <div>
                <p className="text-xl font-bold">{i + 1}. {s.t}</p>
                <p className="text-lg leading-snug text-ink/80">{s.d}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-5 rounded-xl bg-grape/10 p-3 text-base font-medium">
          💡 <b>Tips:</b> Kalau waktu habis dan kamu belum menjawab, pilihan terakhirmu otomatis dipakai. Hati-hati — kalau salah, nyawamu berkurang!
        </p>
        <p className="mt-3 text-base text-ink/70">Host (pembuat room) tidak ikut bermain — Host hanya menonton dan mengatur permainan.</p>
      </section>
    </Page>
  );
}
