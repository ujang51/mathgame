import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { friendly, GameError } from '../lib/errors';
import { useTick } from '../lib/useRoom';
import type { RoomState } from '../lib/types';
import { Hearts, Logo, Page } from '../components/ui';
import { Leaderboard } from '../components/Leaderboard';

const LETTERS = ['A', 'B', 'C', 'D'];
const COLORS = ['#ff8a9b', '#6fd6f5', '#ffd23f', '#6fe8a6'];
const DIFF: Record<string, string> = { mudah: '🟢 Mudah', sedang: '🟡 Sedang', sulit: '🔴 Sulit' };

export function Game({ state, refetch, serverNow }: { state: RoomState; refetch: () => Promise<void>; serverNow: () => number }) {
  useTick(100);
  const { room, players, me, config } = state;
  const isHost = me.role === 'host';
  const mePlayer = players.find((p) => p.id === me.player_id);
  const eliminated = Boolean(mePlayer?.eliminated);
  const q = room.question;
  const rev = room.reveal;
  const msLeft = Math.max(0, (room.phase_ends_at ? Date.parse(room.phase_ends_at) : 0) - serverNow());
  const secs = Math.ceil(msLeft / 1000);

  const [pending, setPending] = useState<{ idx: number; choice: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Pilihan terkunci: dari server (utama) atau sementara dari klik terbaru
  const serverChoice = me.answer && !me.answer.is_auto ? me.answer.choice : null;
  const myChoice = serverChoice ?? (pending && q && pending.idx === q.idx ? pending.choice : null);
  const locked = myChoice !== null;
  const canAnswer = room.phase === 'question' && !isHost && !eliminated && !locked && msLeft > 0;

  const choose = async (c: number) => {
    if (!canAnswer || !q) return;
    setPending({ idx: q.idx, choice: c });
    try {
      await api.submit(room.id, c);
    } catch (e) {
      const code = e instanceof GameError ? e.code : 'NETWORK';
      if (code !== 'ALREADY_ANSWERED') setPending(null);
      setToast(friendly(code)); setTimeout(() => setToast(null), 2500);
    }
    await refetch();
  };

  useEffect(() => {
    const on = (ev: KeyboardEvent) => {
      const k = ev.key.toLowerCase();
      const i = 'abcd'.indexOf(k) >= 0 && k.length === 1 ? 'abcd'.indexOf(k) : '1234'.indexOf(k) >= 0 && k.length === 1 ? '1234'.indexOf(k) : -1;
      if (i >= 0 && !ev.metaKey && !ev.ctrlKey) void choose(i);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  // Layar tetap menyala selama bermain (HP)
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { void lock?.release(); };
  }, []);

  if (room.phase === 'countdown') {
    return (
      <Page>
        <div className="card animate-rise mt-16 p-10 text-center" role="status" aria-live="assertive">
          <p className="text-3xl font-bold">Bersiap… 🚀</p>
          <p key={secs} className="animate-pop my-6 text-[9rem] font-bold leading-none text-coral" data-testid="countdown">{Math.max(secs, 1)}</p>
          <p className="text-xl">{isHost ? 'Permainan segera dimulai!' : 'Siapkan jarimu! 15 soal menantimu.'}</p>
        </div>
      </Page>
    );
  }
  if (!q) return <Page><p className="mt-20 text-center text-2xl font-bold">Memuat soal…</p></Page>;

  const total = room.phase === 'question' ? config.question_seconds : config.reveal_seconds;
  const pct = Math.min(100, (msLeft / (total * 1000)) * 100);
  const urgent = room.phase === 'question' && secs <= 5;
  const alive = players.filter((p) => !p.eliminated);
  const answered = alive.filter((p) => p.answered_q === q.idx).length;
  const lastChoice = me.last_choice ?? null;

  // ───── Hasil untuk pemain (fase reveal) ─────
  let resultBox: { tone: string; title: string; detail?: string } | null = null;
  if (room.phase === 'reveal' && mePlayer && me.answer) {
    const a = me.answer;
    const bonus = Math.max(0, mePlayer.last_delta - 100);
    if (mePlayer.last_result === 'correct') {
      resultBox = { tone: 'bg-lime', title: `✅ Benar! +${mePlayer.last_delta} poin`, detail: [bonus > 0 ? `Bonus streak +${bonus} 🔥${mePlayer.streak}` : '', a.is_auto ? `Waktu habis — pilihan terakhirmu (${LETTERS[a.choice ?? 0]}) dipakai.` : ''].filter(Boolean).join(' · ') };
    } else {
      const base = mePlayer.eliminated ? '💀 Nyawa habis — kamu tereliminasi, sekarang jadi penonton.' : '💔 Salah. Nyawa −1, streak kembali 0.';
      const why = a.is_auto ? (a.choice === null ? ' Kamu belum pernah memilih, jadi dianggap salah.' : ` Waktu habis — pilihan terakhirmu (${LETTERS[a.choice]}) dipakai.`) : '';
      resultBox = { tone: 'bg-coral text-white', title: base, detail: why.trim() };
    }
  } else if (room.phase === 'reveal' && eliminated && !isHost) {
    resultBox = { tone: 'bg-white', title: '👀 Kamu sedang menonton' };
  }

  return (
    <Page wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Logo size="sm" />
        <span className="rounded-full border-[3px] border-ink bg-sun px-3 py-1 font-bold" data-testid="q-number">Soal {q.idx + 1}/{q.total}</span>
        <span className="hidden rounded-full border-[3px] border-ink bg-white px-3 py-1 font-semibold sm:inline">{categoryName(q.category)} · {DIFF[q.difficulty]}</span>
        {isHost && <span className="ml-auto rounded-full border-[3px] border-ink bg-white px-3 py-1 font-semibold">👑 Host (menonton)</span>}
      </div>
      {toast && <div role="alert" className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md rounded-2xl border-[3px] border-ink bg-coral p-3 text-center font-bold text-white shadow-lg">{toast}</div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          {/* Timer */}
          <div className="card flex items-center gap-4 p-3" aria-label="Timer">
            <span className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl border-[3px] border-ink text-4xl font-bold tabular-nums ${urgent ? 'animate-pulse-fast bg-coral text-white' : 'bg-sky'}`} data-testid="timer" role="timer" aria-live="off">
              {room.phase === 'question' ? secs : '⏸'}
            </span>
            <div className="h-5 flex-1 overflow-hidden rounded-full border-[3px] border-ink bg-cream">
              <div className={`h-full ${room.phase === 'question' ? (urgent ? 'bg-coral' : 'bg-lime') : 'bg-grape'}`} style={{ width: `${pct}%`, transition: 'width 120ms linear' }} />
            </div>
            <span className="hidden text-lg font-semibold sm:block">{room.phase === 'question' ? 'detik' : `Lanjut ${secs}…`}</span>
          </div>

          {/* Soal */}
          <div className="card p-5 sm:p-7">
            <p className="text-2xl font-bold leading-snug sm:text-4xl" data-testid="question-text">{q.text}</p>
          </div>

          {/* Pilihan jawaban */}
          <div className="grid gap-3 md:grid-cols-2" role="group" aria-label="Pilihan jawaban">
            {q.options.map((opt, i) => {
              const isMine = myChoice === i || (room.phase === 'reveal' && me.answer?.choice === i);
              const isCorrect = rev?.correct_pos === i;
              let cls = '';
              let badge = '';
              if (room.phase === 'reveal') {
                cls = isCorrect ? 'ring-4 ring-ink scale-[1.02]' : 'opacity-40';
                badge = isCorrect ? '✔' : isMine ? '✖' : '';
              } else if (locked && !isMine) cls = 'opacity-40';
              else if (isMine) cls = 'ring-4 ring-ink';
              return (
                <button key={i} data-testid={`opt-${LETTERS[i]}`} className={`ans ${cls}`} style={{ background: COLORS[i] }}
                  disabled={!canAnswer} aria-pressed={isMine} onClick={() => choose(i)}
                  aria-label={`${LETTERS[i]}. ${opt}${isMine ? ' (pilihanmu)' : ''}${room.phase === 'reveal' && isCorrect ? ' (jawaban benar)' : ''}`}>
                  <span className="letter">{LETTERS[i]}</span>
                  <span className="flex-1">{opt}</span>
                  {badge && <span className="text-3xl" aria-hidden>{badge}</span>}
                  {room.phase === 'question' && isMine && <span className="text-xl" aria-hidden>🔒</span>}
                </button>
              );
            })}
          </div>

          {/* Status di bawah pilihan */}
          {room.phase === 'question' && !isHost && !eliminated && (
            <p className="rounded-2xl border-[3px] border-ink bg-white p-3 text-center text-lg font-semibold" role="status" data-testid="hint">
              {locked ? `🔒 Jawaban ${LETTERS[myChoice!]} terkunci. Menunggu waktu habis…`
                : lastChoice !== null ? `Kalau waktu habis, pilihan terakhirmu (${LETTERS[lastChoice]}) otomatis dipakai.`
                : 'Kamu belum pernah memilih. Jika waktu habis, dianggap salah dan nyawa berkurang!'}
            </p>
          )}
          {room.phase === 'question' && !isHost && eliminated && (
            <p className="rounded-2xl border-[3px] border-ink bg-white p-3 text-center text-lg font-semibold" role="status">💀 Kamu tereliminasi — nikmati permainan sebagai penonton!</p>
          )}
          {room.phase === 'question' && isHost && (
            <div className="card p-4">
              <p className="mb-2 text-xl font-bold" data-testid="answered-count">✍️ {answered}/{alive.length} pemain sudah menjawab</p>
              <div className="h-4 overflow-hidden rounded-full border-[3px] border-ink bg-cream"><div className="h-full bg-lime transition-all" style={{ width: `${alive.length ? (answered / alive.length) * 100 : 0}%` }} /></div>
            </div>
          )}

          {room.phase === 'reveal' && rev && (
            <div className="animate-rise space-y-3">
              {resultBox && (
                <div className={`card p-4 ${resultBox.tone}`} role="status" data-testid="result-box">
                  <p className="text-2xl font-bold">{resultBox.title}</p>
                  {resultBox.detail && <p className="mt-1 text-lg font-medium">{resultBox.detail}</p>}
                </div>
              )}
              <div className="card bg-sun/40 p-4" data-testid="explanation">
                <p className="text-lg font-bold">💡 Jawaban benar: {LETTERS[rev.correct_pos]}. {rev.correct_text}</p>
                <p className="mt-1 text-lg">{rev.explanation}</p>
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          {mePlayer && (
            <div className="card grid grid-cols-3 gap-2 p-3 text-center" aria-label="Statusmu">
              <div><p className="text-sm font-semibold">Skor</p><p className="text-3xl font-bold tabular-nums" data-testid="my-score">{mePlayer.score}</p></div>
              <div><p className="text-sm font-semibold">Nyawa</p><div className="flex justify-center pt-1"><Hearts lives={mePlayer.lives} small /></div></div>
              <div><p className="text-sm font-semibold">Streak</p><p className="text-3xl font-bold" data-testid="my-streak">🔥{mePlayer.streak}</p></div>
            </div>
          )}
          <Leaderboard players={players} meId={me.player_id} answeredIdx={isHost && room.phase === 'question' ? q.idx : undefined} tall={isHost} />
        </aside>
      </div>
    </Page>
  );
}

const CATS: Record<string, string> = {
  tambah_kurang: 'Penjumlahan & Pengurangan', kali_bagi: 'Perkalian & Pembagian', pecahan: 'Pecahan Dasar',
  campuran: 'Operasi Hitung Campuran', nilai_tempat: 'Bilangan & Nilai Tempat', cerita: 'Soal Cerita',
};
const categoryName = (c: string) => CATS[c] ?? c;
