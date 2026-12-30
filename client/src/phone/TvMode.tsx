/** The big picture on the device the host plays on, to AirPlay or for a laptop on the table. It is the same connection and the same seat, drawn as the TV. */
import { useState } from 'react';
import type { YouView } from '../../../shared/types.ts';
import { demoName, type Live } from '../live.ts';
import { TvPicture } from '../tv/Tv.tsx';
import { useAwake } from '../ui/hooks.ts';
import { HostBar } from './HostBar.tsx';
import type { PhoneProps } from './parts.tsx';

const KEY = 'where-and-when-tv-mode';
/** How long the buttons stay after the screen was last touched. */
const BAR_MS = 6000;

export interface TvSwitch {
  on: boolean;
  set(on: boolean): void;
}

/** Belongs to this seat in this game: it outlives a reload and "play again", but a new game starts on the normal page. */
export function useTvMode(you: YouView | null): TvSwitch {
  const demo = demoName();
  const [seat, setSeat] = useState(() => {
    if (!demo) return localStorage.getItem(KEY);
    return demo.startsWith('phone-tv') && you ? you.id : null;
  });
  return {
    on: !!you && seat === you.id,
    set: (on) => {
      const next = on && you ? you.id : null;
      setSeat(next);
      if (demo) return;
      if (next) localStorage.setItem(KEY, next);
      else localStorage.removeItem(KEY);
    },
  };
}

export function TvMode({ game, you, me, live, tv }: PhoneProps) {
  // The host's buttons come along only while this player is the host.
  const here: Live = {
    ...live,
    seat: you.id,
    screen: you.isHost ? { checkPhoto: you.checkPhoto, check: me.check, people: {} } : null,
  };
  const shown = useAwake(BAR_MS, { atFirst: true });
  return (
    <TvPicture live={here}>
      <div className={`tv-bar ${shown ? '' : 'hidden'}`}>
        <HostBar
          live={live}
          tv={tv}
          solo={game.solo}
          host={you.isHost}
          restart={game.phase !== 'lobby' && game.phase !== 'winner'}
        />
        <p className="sideways">Turn this device sideways to fill the screen.</p>
      </div>
    </TvPicture>
  );
}
