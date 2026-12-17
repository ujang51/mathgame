import type { ReactNode } from 'react';
import { avatarOf } from '../lib/avatars';

export function Avatar({ id, size = 48, className = '' }: { id: string; size?: number; className?: string }) {
  const a = avatarOf(id);
  return (
    <span
      aria-hidden
      className={`inline-grid place-items-center shrink-0 rounded-full border-[3px] border-ink ${className}`}
      style={{ width: size, height: size, background: a.bg, fontSize: size * 0.55, lineHeight: 1 }}
    >
      {a.emoji}
    </span>
  );
}

export function Hearts({ lives, max = 5, small = false }: { lives: number; max?: number; small?: boolean }) {
  return (
    <span role="img" aria-label={`${lives} nyawa`} className={`inline-flex gap-0.5 ${small ? 'text-sm' : 'text-2xl'}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={i < lives ? '' : 'grayscale opacity-30'}>❤️</span>
      ))}
    </span>
  );
}

export function Logo({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  return (
    <div className={`font-bold leading-none tracking-tight ${size === 'lg' ? 'text-5xl sm:text-7xl' : 'text-2xl'}`}>
      <span className="text-grape">Math</span>{' '}
      <span className="text-coral inline-block -rotate-2">Survival</span>
    </div>
  );
}

export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <main className={`mx-auto w-full px-4 py-5 sm:py-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${wide ? 'max-w-6xl' : 'max-w-xl'}`}>
      {children}
    </main>
  );
}

export function Banner({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'bad' }) {
  return (
    <div role="status" className={`mb-3 rounded-2xl border-[3px] border-ink px-4 py-2 font-semibold ${tone === 'bad' ? 'bg-coral text-white' : 'bg-sun'}`}>
      {children}
    </div>
  );
}
