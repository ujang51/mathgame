import { useState } from 'react';
import { api } from '../lib/api';
import { friendly, GameError } from '../lib/errors';
import { forgetRoom } from '../lib/session';
import type { RoomState } from '../lib/types';
import { Avatar, Banner, Logo, Page } from '../components/ui';

export function Lobby({ state, refetch, go }: { state: RoomState; refetch: () => Promise<void>; go: (to: string) => void }) {
  const { room, players, me, config } = state;
  const isHost = me.role === 'host';
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}${window.location.pathname}#/gabung/${room.code}`;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(friendly(e instanceof GameError ? e.code : 'NETWORK')); }
    await refetch();
    setBusy(false);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { window.prompt('Salin tautan ini:', link); }
  };
  const leave = async () => {
    try { await api.leaveRoom(room.id); } catch { /* abaikan */ }
    forgetRoom(); go('/');
  };

  const canStart = players.length >= 2;
  return (
    <Page wide>
      <div className="mb-4 flex items-center justify-between"><Logo size="sm" />
        <span className="rounded-full border-[3px] border-ink bg-white px-3 py-1 font-semibold">{isHost ? '👑 Host' : '🎮 Pemain'}</span>
      </div>
      {err && <Banner tone="bad">{err}</Banner>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
        <section className="card animate-rise p-5 text-center" aria-label="Kode room">
          <p className="text-lg font-semibold">Kode Room</p>
          <p className="my-2 select-all text-6xl font-bold tracking-[0.2em] text-grape sm:text-7xl" data-testid="room-code" aria-label={`Kode room ${room.code.split('').join(' ')}`}>{room.code}</p>
          {isHost ? (
            <>
              <p className="mb-4 text-lg">Bagikan kode ini ke para pemain.</p>
              <button className="btn btn-ghost mb-4 w-full" onClick={copy}>{copied ? '✅ Tautan disalin!' : '🔗 Salin tautan gabung'}</button>
              <button className="btn btn-lime w-full !min-h-[4.5rem] text-2xl" disabled={!canStart || busy} onClick={() => act(() => api.startGame(room.id))}>
                ▶️ Mulai Permainan
              </button>
              {!canStart && <p className="mt-3 font-semibold text-coral" role="status">Menunggu minimal 2 pemain (sekarang {players.length}).</p>}
              <p className="mt-3 text-sm text-ink/70">Host hanya menonton dan mengatur permainan, tidak ikut menjawab.</p>
            </>
          ) : (
            <>
              <p className="my-3 text-xl font-semibold" role="status"><span className="inline-block animate-pulse-fast">⏳</span> Menunggu Host memulai…</p>
              <button className="btn btn-ghost w-full" onClick={leave}>Keluar dari room</button>
            </>
          )}
        </section>

        <section className="card p-5" aria-label="Daftar pemain">
          <h2 className="mb-3 text-2xl font-bold">Pemain <span data-testid="player-count" className="rounded-full bg-sun px-3 py-0.5 text-xl">{players.length}/{config.max_players}</span></h2>
          {players.length === 0 && <p className="py-8 text-center text-lg text-ink/60">Belum ada pemain. Bagikan kodenya! 📣</p>}
          <ul className="grid gap-2 sm:grid-cols-2">
            {players.map((p) => (
              <li key={p.id} className="animate-pop flex items-center gap-3 rounded-2xl border-[3px] border-ink bg-cream px-3 py-2">
                <Avatar id={p.avatar} size={44} />
                <span className="min-w-0 flex-1 truncate text-lg font-bold">{p.name}{p.id === me.player_id ? ' (kamu)' : ''}</span>
                {isHost && (
                  <button aria-label={`Keluarkan ${p.name}`} className="grid h-9 w-9 place-items-center rounded-full border-2 border-ink bg-white font-bold hover:bg-coral hover:text-white"
                    onClick={() => act(() => api.kick(room.id, p.id))}>✕</button>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Page>
  );
}
