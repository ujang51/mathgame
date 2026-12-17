import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { GameError } from './errors';
import { supabase } from './supabase';
import type { RoomState } from './types';

const FATAL = new Set(['ROOM_NOT_FOUND', 'NOT_MEMBER', 'AUTH_FAILED']);

/**
 * Sumber kebenaran: kondisi room di server (get_room_state).
 * - Realtime hanya sebagai "pemicu" agar klien segera mengambil ulang kondisi terbaru.
 * - Polling cadangan menjaga permainan tetap sinkron bila Realtime terputus.
 * - Timer dihitung dari jam server (offset), bukan jam perangkat, dan fase dimajukan oleh server
 *   lewat advance_if_due yang dipanggil semua klien (Host terputus tidak menghentikan permainan).
 */
export function useRoom(code: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const offset = useRef(0);
  const seq = useRef(0);
  const applied = useRef(0);
  const inflight = useRef(false);
  const pending = useRef(false);
  const rtOk = useRef(false);
  const alive = useRef(true);
  const lastFetch = useRef(0);

  const refetch = useCallback(async () => {
    if (inflight.current) { pending.current = true; return; }
    inflight.current = true;
    try {
      do {
        pending.current = false;
        lastFetch.current = Date.now();
        const mine = ++seq.current;
        const t0 = Date.now();
        try {
          const s = await api.state(code);
          const t1 = Date.now();
          if (!alive.current) return;
          if (mine >= applied.current) {
            applied.current = mine;
            offset.current = Date.parse(s.server_now) - (t0 + t1) / 2;
            setState(s);
            setFatal(null);
          }
          setOnline(true);
        } catch (e) {
          if (!alive.current) return;
          const c = e instanceof GameError ? e.code : 'NETWORK';
          if (FATAL.has(c)) setFatal(c); else setOnline(false);
        }
      } while (pending.current && alive.current);
    } finally {
      inflight.current = false;
    }
  }, [code]);

  useEffect(() => {
    alive.current = true;
    setState(null); setFatal(null);
    void refetch();
    return () => { alive.current = false; };
  }, [code, refetch]);

  const roomId = state?.room.id;

  // Realtime: perubahan pada room / pemain memicu pengambilan ulang kondisi (dengan debounce).
  useEffect(() => {
    if (!roomId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const kick = () => { clearTimeout(t); t = setTimeout(() => void refetch(), 80); };
    const ch = supabase
      .channel('room-' + roomId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` }, kick)
      .subscribe((status) => {
        rtOk.current = status === 'SUBSCRIBED';
        if (rtOk.current) void refetch();
      });
    return () => { clearTimeout(t); rtOk.current = false; void supabase.removeChannel(ch); };
  }, [roomId, refetch]);

  // Polling cadangan + saat tab kembali aktif / jaringan pulih (reconnect).
  useEffect(() => {
    if (!roomId) return;
    const id = setInterval(() => { if (!rtOk.current || Date.now() - lastFetch.current > 5000) void refetch(); }, 1500);
    const wake = () => { if (document.visibilityState !== 'hidden') void refetch(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); window.removeEventListener('focus', wake); };
  }, [roomId, refetch, online]);

  // Majukan fase begitu waktunya habis. Semua klien ikut memanggil; server hanya memproses sekali.
  const phase = state?.room.phase;
  const endsAt = state?.room.phase_ends_at;
  const role = state?.me.role;
  useEffect(() => {
    if (!roomId || !endsAt || !(phase === 'countdown' || phase === 'question' || phase === 'reveal')) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = async () => {
      if (cancelled) return;
      try { await api.advance(roomId); } catch { /* jaringan: coba lagi */ }
      await refetch();
      if (!cancelled) timer = setTimeout(attempt, 600);
    };
    const jitter = role === 'host' ? 30 : 250 + Math.random() * 700;
    timer = setTimeout(attempt, Math.max(0, Date.parse(endsAt) - (Date.now() + offset.current)) + jitter);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [roomId, phase, endsAt, role, refetch]);

  const serverNow = useCallback(() => Date.now() + offset.current, []);
  return { state, fatal, online, refetch, serverNow };
}

/** Memicu render ulang tiap `ms` milidetik (untuk timer). */
export function useTick(ms = 100) {
  const [, set] = useState(0);
  useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]);
}

export function useHashRoute() {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((to: string) => { window.location.hash = to; }, []);
  return { route, go };
}
