export type Phase = 'lobby' | 'countdown' | 'question' | 'reveal' | 'finished';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  score: number;
  lives: number;
  streak: number;
  best_streak: number;
  correct_count: number;
  wrong_count: number;
  eliminated: boolean;
  answered_q: number;
  last_result: 'correct' | 'wrong' | null;
  last_delta: number;
  last_auto: boolean;
}

export interface Question {
  idx: number;
  total: number;
  category: string;
  difficulty: 'mudah' | 'sedang' | 'sulit';
  text: string;
  options: string[];
}

export interface Reveal {
  idx: number;
  correct_pos: number;
  correct_text: string;
  explanation: string;
}

export interface Room {
  id: string;
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  phase: Phase;
  game_no: number;
  q_index: number;
  total_questions: number;
  phase_started_at: string | null;
  phase_ends_at: string | null;
  question: Question | null;
  reveal: Reveal | null;
}

export interface Me {
  role: 'host' | 'player';
  player_id?: string;
  last_choice?: number | null;
  answer?: { choice: number | null; is_auto: boolean; is_correct: boolean | null } | null;
}

export interface RoomState {
  server_now: string;
  room: Room;
  players: Player[];
  me: Me;
  config: { question_seconds: number; reveal_seconds: number; countdown_seconds: number; max_players: number };
}
