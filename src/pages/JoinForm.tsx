import { useState } from 'react';
import { api } from '../lib/api';
import { AVATARS } from '../lib/avatars';
import { friendly, GameError } from '../lib/errors';
import { rememberRoom } from '../lib/session';
import { Banner, Logo, Page } from '../components/ui';

export function JoinForm({ initialCode = '', note, onJoined, onBack }: {
  initialCode?: string; note?: string; onJoined: (code: string) => void; onBack: () => void;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState(initialCode);
  const [avatar, setAvatar] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    if (name.trim().length < 2) return setErr(friendly('NAME_INVALID'));
    if (code.trim().length < 5) return setErr('Kode room terdiri dari 5 huruf/angka.');
    if (!avatar) return setErr(friendly('AVATAR_INVALID'));
    setBusy(true);
    try {
      await api.joinRoom(code.trim(), name.trim(), avatar);
      rememberRoom(code.trim().toUpperCase());
      onJoined(code.trim().toUpperCase());
    } catch (x) {
      setErr(friendly(x instanceof GameError ? x.code : 'NETWORK', x instanceof Error ? x.message : undefined));
      setBusy(false);
    }
  };

  return (
    <Page>
      <div className="mb-4 flex items-center justify-between">
        <Logo size="sm" />
        <button className="btn btn-ghost !min-h-11 !px-4 !text-base" onClick={onBack} type="button">← Beranda</button>
      </div>
      <form onSubmit={submit} className="card animate-rise space-y-5 p-5 sm:p-7" aria-label="Gabung room">
        <h1 className="text-3xl font-bold">Gabung Room 🎮</h1>
        {note && <Banner>{note}</Banner>}
        {err && <Banner tone="bad">{err}</Banner>}
        <label className="block">
          <span className="mb-1 block text-lg font-semibold">Nama kamu</span>
          <input className="input" value={name} maxLength={15} autoComplete="off" placeholder="mis. Budi" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-lg font-semibold">Kode room</span>
          <input
            className="input text-center text-3xl font-bold uppercase tracking-[0.4em]" value={code} maxLength={5}
            autoCapitalize="characters" autoComplete="off" inputMode="text" placeholder="ABCDE" aria-label="Kode room"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
        </label>
        <fieldset>
          <legend className="mb-2 text-lg font-semibold">Pilih avatar</legend>
          <div role="radiogroup" aria-label="Avatar" className="grid grid-cols-4 gap-3 sm:grid-cols-6">
            {AVATARS.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={avatar === a.id} aria-label={`Avatar ${a.emoji}`}
                className="chip" style={{ background: a.bg }} onClick={() => setAvatar(a.id)}>
                {a.emoji}
              </button>
            ))}
          </div>
        </fieldset>
        <button className="btn btn-lime w-full text-2xl" disabled={busy}>{busy ? 'Masuk…' : 'Masuk ke Room 🚀'}</button>
      </form>
    </Page>
  );
}
