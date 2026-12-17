import type { Player } from './types';

export interface Ranked extends Player { rank: number }

/** Urutan: skor tertinggi, lalu nyawa terbanyak, lalu jawaban benar terbanyak. Yang sama persis berbagi peringkat. */
export function rankPlayers(players: Player[]): Ranked[] {
  const sorted = [...players].sort(
    (a, b) => b.score - a.score || b.lives - a.lives || b.correct_count - a.correct_count || a.name.localeCompare(b.name, 'id'),
  );
  const out: Ranked[] = [];
  sorted.forEach((p, i) => {
    const prev = out[i - 1];
    const tie = prev && prev.score === p.score && prev.lives === p.lives && prev.correct_count === p.correct_count;
    out.push({ ...p, rank: tie ? prev.rank : i + 1 });
  });
  return out;
}
