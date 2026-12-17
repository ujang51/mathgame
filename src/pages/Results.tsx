import { useState } from 'react';
import { api } from '../lib/api';
import { friendly, GameError } from '../lib/errors';
import { rankPlayers } from '../lib/rank';
import { forgetRoom } from '../lib/session';
import type { RoomState } from '../lib/types';
import { Avatar, Banner, Logo, Page } from '../components/ui';

export function Results({ state, refetch, go }: { state: RoomState; refetch: () => Promise<void>; go: (to: string) => void }) {
  const { room, players, me } = state;
  const isHost = me.role === 'host';
  const ranked = rankPlayers(players);
  const winners = ranked.filter((p) => p.rank === 1);
  const podium = ranked.slice(0, 3);
  const mine = ranked.find((p) => p.id === me.player_id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const again = async () => {
    setBusy(true); setErr(null);
    try { await api.startGame(room.id); } catch (e) { setErr(friendly(e instanceof GameError ? e.code : 'NETWORK')); }
    await refetch(); setBusy(false);
  };
  const home = () => { forgetRoom(); go('/'); };
  const order = [1, 0, 2]; // tampilan podium: 2 - 1 - 3
  const heights = ['h-32', 'h-24', 'h-20'];
  const colors = ['bg-sun', 'bg-[#dfe6ee]', 'bg-[#ffb88a]'];

  return (
    <Page wide>
      <div className="mb-4"><Logo size="sm" /></div>
      {err && <Banner tone="bad">{err}</Banner>}
      <section className="card animate-rise p-5 text-center sm:p-8" aria-label="Pemenang">
        <div className="animate-float text-7xl" aria-hidden>🏆</div>
        <h1 className="mt-2 text-3xl font-bold sm:text-5xl" data-testid="winner">
          {winners.length > 1 ? 'Juara bersama: ' : 'Pemenangnya: '}<span className="text-coral">{winners.map((w) => w.name).join(' & ')}</span>!
        </h1>
        <p className="mt-1 text-xl">dengan {winners[0]?.score ?? 0} poin 🎉</p>

        <ol className="mx-auto mt-8 flex max-w-md items-end justify-center gap-3" aria-label="Juara 1, 2, dan 3">
          {order.filter((i) => podium[i]).map((i) => {
            const p = podium[i];
            return (
              <li key={p.id} className="flex flex-1 flex-col items-center" data-testid={`podium-${p.rank}`}>
                <Avatar id={p.avatar} size={i === 0 ? 72 : 56} />
                <p className="mt-1 max-w-full truncate text-lg font-bold">{p.name}</p>
                <p className="text-base font-semibold">{p.score} poin</p>
                <div className={`mt-2 grid w-full place-items-center rounded-t-2xl border-[3px] border-ink text-4xl ${heights[i]} ${colors[i]}`}>
                  {p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : '🥉'}
                </div>
              </li>
            );
          })}
        </ol>
        {mine && <p className="mt-6 rounded-2xl bg-sun/50 p-3 text-xl font-bold">Peringkatmu: #{mine.rank} dari {ranked.length} · {mine.score} poin</p>}
      </section>

      <section className="card mt-5 p-3 sm:p-5" aria-label="Peringkat lengkap">
        <h2 className="mb-3 text-2xl font-bold">Peringkat Lengkap</h2>
        <table className="w-full table-fixed text-left text-sm sm:text-lg" data-testid="ranking">
          <thead>
            <tr className="border-b-[3px] border-ink">
              <th className="w-8 p-1.5 sm:p-2">#</th><th className="p-1.5 sm:p-2">Pemain</th>
              <th className="w-14 p-1.5 text-right sm:w-20 sm:p-2">Skor</th>
              <th className="w-10 p-1 text-center sm:w-24 sm:p-2" title="Sisa nyawa"><span aria-hidden>❤️</span><span className="sr-only sm:not-sr-only"> Nyawa</span></th>
              <th className="w-9 p-1 text-center sm:w-24 sm:p-2" title="Jawaban benar"><span aria-hidden>✅</span><span className="sr-only sm:not-sr-only"> Benar</span></th>
              <th className="w-9 p-1 text-center sm:w-24 sm:p-2" title="Jawaban salah"><span aria-hidden>❌</span><span className="sr-only sm:not-sr-only"> Salah</span></th>
              <th className="w-10 p-1 text-center sm:w-36 sm:p-2" title="Streak terbaik"><span aria-hidden>🔥</span><span className="sr-only sm:not-sr-only"> Streak terbaik</span></th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((p) => (
              <tr key={p.id} className={`border-b border-ink/10 ${p.id === me.player_id ? 'bg-sun/50 font-bold' : ''}`}>
                <td className="p-1.5 font-bold sm:p-2">{p.rank}</td>
                <td className="p-1.5 sm:p-2"><span className="flex items-center gap-1.5"><Avatar id={p.avatar} size={26} /><span className="truncate">{p.name}</span>{p.eliminated && <span title="Tereliminasi">💀</span>}</span></td>
                <td className="p-1.5 text-right font-bold tabular-nums sm:p-2">{p.score}</td>
                <td className="p-1 text-center sm:p-2">{p.lives}</td>
                <td className="p-1 text-center sm:p-2">{p.correct_count}</td>
                <td className="p-1 text-center sm:p-2">{p.wrong_count}</td>
                <td className="p-1 text-center sm:p-2">{p.best_streak}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink/70 sm:hidden">❤️ sisa nyawa · ✅ benar · ❌ salah · 🔥 streak terbaik</p>
      </section>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button className="btn btn-ghost" onClick={home}>🏠 Kembali ke Beranda</button>
        {isHost ? (
          <button className="btn btn-lime" onClick={again} disabled={busy || players.length < 2}>🔄 Main Lagi (15 soal baru)</button>
        ) : (
          <p className="grid place-items-center rounded-2xl border-[3px] border-dashed border-ink p-3 text-center text-lg font-semibold" role="status">⏳ Menunggu Host untuk Main Lagi…</p>
        )}
      </div>
    </Page>
  );
}
