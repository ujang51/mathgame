import { rankPlayers } from '../lib/rank';
import type { Player } from '../lib/types';
import { Avatar } from './ui';

const medal = (r: number) => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : String(r));

export function Leaderboard({ players, meId, answeredIdx, title = 'Papan Peringkat', tall = false }: {
  players: Player[]; meId?: string; answeredIdx?: number; title?: string; tall?: boolean;
}) {
  const ranked = rankPlayers(players);
  return (
    <section className="card p-3 sm:p-4" aria-label={title}>
      <h2 className="mb-2 text-xl font-bold">🏅 {title}</h2>
      <ol className={`scroll-thin space-y-1.5 overflow-y-auto pr-1 ${tall ? 'max-h-[70vh]' : 'max-h-[42vh] lg:max-h-[58vh]'}`}>
        {ranked.map((p) => (
          <li
            key={p.id}
            className={`flex items-center gap-2 rounded-xl border-2 px-2 py-1.5 ${p.id === meId ? 'border-ink bg-sun/60' : 'border-ink/15 bg-white'} ${p.eliminated ? 'opacity-50' : ''}`}
          >
            <span className="w-8 text-center text-lg font-bold">{medal(p.rank)}</span>
            <Avatar id={p.avatar} size={34} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {p.name}{p.id === meId ? ' (kamu)' : ''}
              {answeredIdx !== undefined && !p.eliminated && p.answered_q === answeredIdx ? ' ✅' : ''}
            </span>
            <span className="whitespace-nowrap text-sm" title="Nyawa">{p.eliminated ? '💀' : `❤️${p.lives}`}</span>
            {p.streak >= 2 && <span className="whitespace-nowrap text-sm" title="Streak">🔥{p.streak}</span>}
            <span className="w-14 text-right font-bold tabular-nums">{p.score}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
