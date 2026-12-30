/** Where the four boxes are during a game, but to type in: for a computer, which has a keyboard of its own. */
import { useEffect, useRef } from 'react';
import type { GameView, PlayerView } from '../../../shared/types.ts';
import type { Live } from '../live.ts';
import { useGuess } from '../phone/useGuess.ts';
import { Panel, Picker, TimerBar } from '../ui/index.tsx';
import { SuggestBox } from '../ui/SuggestBox.tsx';
import './one-screen.css';

/** A touch screen's keyboard would cover the ice, and in a small window the boxes are too small. There, whoever is up gets the phone's page. */
export const typesOnPage = () => matchMedia('(pointer: coarse), (max-width: 899px)').matches;

/** Whether this player types their guess on this TV picture. */
export const playsHere = (live: Live, id: string) => (live.seat ? live.seat === id : !!live.screen);

/** Give it a key per turn, so every turn starts with empty boxes. */
export function TurnDock({ game, live, up }: { game: GameView; live: Live; up: PlayerView }) {
  const g = useGuess(game, live, up.id);
  const place = g.part('place');
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input:not([readonly]), select:not(:disabled)')?.focus();
  }, []);
  // Little room over the boxes: who solved one is left to its lock, and a hint is known by its color.
  const look = (key: 'place' | 'city') => ({ ...g.look(key), who: undefined, hint: g.part(key).hint ?? undefined });
  const note = g.color === 'red' || g.judging;
  return (
    <Panel className="dock turn-dock">
      <form ref={form} onSubmit={g.send} className={g.judging ? 'locked' : ''}>
        <div className="turn-boxes">
          <SuggestBox
            label={place.label}
            kind={place.label === 'STATE' ? 'state' : 'country'}
            {...look('place')}
            value={g.text('place')}
            onText={(v) => g.change({ place: v })}
            disabled={g.judging}
          />
          <SuggestBox
            label="City"
            kind="city"
            within={g.text('place')}
            {...look('city')}
            value={g.text('city')}
            onText={(v) => g.change({ city: v })}
            disabled={g.judging}
          />
          <fieldset disabled={g.judging}>
            <Picker {...g.year} who={undefined} />
            <Picker {...g.month} who={undefined} />
          </fieldset>
        </div>
        <div className="dock-bar">
          {note ? (
            <>
              <span
                className={`turn-line ${g.color}`}
                role={g.color === 'red' ? 'alert' : 'status'}
                style={{ fontSize: Math.min(36, 640 / g.line.length / 0.4) }}
              >
                {g.line}
              </span>
              {!g.judging && <span>{g.time.left}s</span>}
            </>
          ) : (
            <>
              <span>
                <span className="green">{up.name}</span> {game.solo ? 'can guess' : 'is up'}
              </span>
              <TimerBar share={g.time.share} ending={g.time.left <= 5} label="Time left" />
              <span className={g.time.left <= 5 ? 'gold' : ''}>{g.time.left}s</span>
            </>
          )}
          <button type="submit" className="turn-send" disabled={!g.ready}>
            GUESS
          </button>
        </div>
      </form>
    </Panel>
  );
}
