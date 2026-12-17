import { isConfigured } from './lib/supabase';
import { useHashRoute, useRoom } from './lib/useRoom';
import { friendly } from './lib/errors';
import { SetupScreen } from './components/SetupScreen';
import { Banner, Page } from './components/ui';
import { Home } from './pages/Home';
import { JoinForm } from './pages/JoinForm';
import { Lobby } from './pages/Lobby';
import { Game } from './pages/Game';
import { Results } from './pages/Results';
import { forgetRoom } from './lib/session';

function RoomPage({ code, go }: { code: string; go: (to: string) => void }) {
  const { state, fatal, online, refetch, serverNow } = useRoom(code);

  if (fatal === 'NOT_MEMBER') {
    return <JoinForm initialCode={code} note="Kamu belum terdaftar di room ini. Masukkan nama dan pilih avatar untuk bergabung." onBack={() => go('/')} onJoined={() => void refetch()} />;
  }
  if (fatal) {
    return (
      <Page><div className="card mt-16 p-8 text-center">
        <p className="text-5xl">😕</p>
        <p className="my-3 text-2xl font-bold">{friendly(fatal)}</p>
        <button className="btn btn-sun" onClick={() => { forgetRoom(); go('/'); }}>Kembali ke Beranda</button>
      </div></Page>
    );
  }
  if (!state) return <Page><p className="mt-24 animate-pulse-fast text-center text-3xl font-bold">Memuat room…</p></Page>;

  const { phase } = state.room;
  return (
    <>
      {!online && <div className="sticky top-0 z-40 mx-auto max-w-xl px-4 pt-2"><Banner>📡 Koneksi terputus. Mencoba tersambung kembali…</Banner></div>}
      {phase === 'lobby' && <Lobby state={state} refetch={refetch} go={go} />}
      {(phase === 'countdown' || phase === 'question' || phase === 'reveal') && <Game state={state} refetch={refetch} serverNow={serverNow} />}
      {phase === 'finished' && <Results state={state} refetch={refetch} go={go} />}
    </>
  );
}

export default function App() {
  const { route, go } = useHashRoute();
  if (!isConfigured) return <SetupScreen />;

  const room = route.match(/^\/room\/([A-Za-z0-9]{5})$/);
  if (room) return <RoomPage key={room[1].toUpperCase()} code={room[1].toUpperCase()} go={go} />;
  const join = route.match(/^\/gabung(?:\/([A-Za-z0-9]{0,5}))?$/);
  if (join) return <JoinForm initialCode={(join[1] ?? '').toUpperCase()} onBack={() => go('/')} onJoined={(c) => go('/room/' + c)} />;
  return <Home go={go} />;
}
