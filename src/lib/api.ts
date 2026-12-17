import { supabase } from './supabase';
import { GameError } from './errors';
import type { RoomState } from './types';

export async function ensureSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session;
  const { data: d, error } = await supabase.auth.signInAnonymously();
  if (error || !d.session) throw new GameError('AUTH_FAILED', error?.message);
  return d.session;
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  await ensureSession();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    // Pesan dari fungsi server berbentuk kode (mis. ROOM_FULL); selain itu dianggap masalah jaringan.
    const code = /^[A-Z_]{4,}$/.test(error.message) ? error.message : 'NETWORK';
    throw new GameError(code, error.message);
  }
  return data as T;
}

export const api = {
  createRoom: () => rpc<{ room_id: string; code: string }>('create_room'),
  joinRoom: (code: string, name: string, avatar: string) =>
    rpc<{ room_id: string; player_id: string; rejoined: boolean }>('join_room', { p_code: code, p_name: name, p_avatar: avatar }),
  leaveRoom: (room: string) => rpc<void>('leave_room', { p_room: room }),
  kick: (room: string, player: string) => rpc<void>('kick_player', { p_room: room, p_player: player }),
  startGame: (room: string) => rpc<{ ok: boolean }>('start_game', { p_room: room }),
  submit: (room: string, choice: number) => rpc<{ ok: boolean }>('submit_answer', { p_room: room, p_choice: choice }),
  advance: (room: string) => rpc<{ advanced: boolean }>('advance_if_due', { p_room: room }),
  state: (code: string) => rpc<RoomState>('get_room_state', { p_code: code }),
};
