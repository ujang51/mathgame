const KEY = 'math-survival-last-room';
export const rememberRoom = (code: string) => { try { localStorage.setItem(KEY, code); } catch { /* abaikan */ } };
export const forgetRoom = () => { try { localStorage.removeItem(KEY); } catch { /* abaikan */ } };
export const lastRoom = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
