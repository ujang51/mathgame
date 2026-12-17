export class GameError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

const MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: 'Sesi belum siap. Muat ulang halaman lalu coba lagi.',
  AUTH_FAILED: 'Gagal masuk sebagai tamu. Pastikan "Anonymous sign-ins" aktif di Supabase.',
  ROOM_NOT_FOUND: 'Room tidak ditemukan. Periksa kembali kodenya.',
  NOT_MEMBER: 'Kamu belum bergabung di room ini.',
  HOST_CANNOT_JOIN: 'Kamu adalah Host room ini. Host tidak ikut bermain.',
  GAME_ALREADY_STARTED: 'Permainan sudah dimulai, room sudah terkunci.',
  NAME_INVALID: 'Nama harus 2–15 karakter.',
  NAME_TAKEN: 'Nama itu sudah dipakai di room ini. Pilih nama lain.',
  AVATAR_INVALID: 'Pilih avatar terlebih dahulu.',
  ROOM_FULL: 'Room sudah penuh (maksimal 30 pemain).',
  NEED_MORE_PLAYERS: 'Minimal 2 pemain untuk memulai permainan.',
  NOT_HOST: 'Hanya Host yang bisa melakukan ini.',
  ALREADY_STARTED: 'Permainan sudah berjalan.',
  TOO_MANY_ROOMS: 'Terlalu banyak room dibuat. Tunggu beberapa menit.',
  TIME_UP: 'Waktu sudah habis.',
  NOT_ACCEPTING: 'Soal ini sudah ditutup.',
  ALREADY_ANSWERED: 'Kamu sudah menjawab soal ini.',
  ELIMINATED: 'Kamu sudah tereliminasi dan hanya bisa menonton.',
  NOT_PLAYER: 'Kamu bukan pemain di room ini.',
  BAD_CHOICE: 'Pilihan tidak valid.',
  NETWORK: 'Koneksi bermasalah. Mencoba lagi…',
};

export function friendly(code: string | undefined, raw?: string): string {
  const base = (code && MESSAGES[code]) || 'Terjadi kesalahan. Coba lagi.';
  // Untuk masalah konfigurasi, sertakan alasan asli dari Supabase agar mudah didiagnosis.
  return code === 'AUTH_FAILED' && raw ? `${base} (Detail: ${raw})` : base;
}
