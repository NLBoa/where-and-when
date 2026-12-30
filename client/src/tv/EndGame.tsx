/** END GAME in a corner of the TV. */
import { useEffect, useState } from 'react';
import type { Live } from '../live.ts';
import { useAwake } from '../ui/hooks.ts';
import { Panel } from '../ui/index.tsx';
import './end-game.css';

/** How long the button stays after the mouse or a key was last used, and the question if nobody answers it. */
const BUTTON_MS = 5000;
const QUESTION_MS = 20_000;

/**
 * Ends the game from the TV, for when the host's phone is gone. It only shows while someone uses the TV's mouse or
 * keyboard, so it never covers a photo, and it asks first in the middle of the screen, away from the button.
 */
export function EndGame({ live }: { live: Live }) {
  const playing = !!live.screen;
  // On a screen that people type their guesses on, keys say nothing.
  const shown = useAwake(BUTTON_MS, { keys: !playing });
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setAsked(false), QUESTION_MS);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAsked(false);
    };
    addEventListener('keydown', escape);
    return () => {
      clearTimeout(t);
      removeEventListener('keydown', escape);
    };
  }, [asked]);
  if (asked)
    return (
      <Panel className="end-ask" title="End this game?">
        <div role="alertdialog" aria-label="End this game?">
          <p>
            {playing
              ? 'Everyone’s points are gone. Restart keeps the players. End starts from scratch.'
              : 'Everyone’s points are gone, and everyone joins again. Someone sets up the next game on their phone.'}
          </p>
          <div className="end-row">
            <button type="button" autoFocus onClick={() => setAsked(false)}>
              KEEP PLAYING
            </button>
            {playing && (
              <button
                type="button"
                className="end-again"
                disabled={!live.connected}
                onClick={() => {
                  setAsked(false);
                  live.send({ type: 'host', action: 'restart' });
                }}
              >
                RESTART
              </button>
            )}
            <button
              type="button"
              className="end-yes"
              disabled={!live.connected}
              onClick={() => {
                setAsked(false);
                live.send({ type: 'end-game' });
              }}
            >
              END GAME
            </button>
          </div>
        </div>
      </Panel>
    );
  return shown ? (
    <button type="button" className="end-game" onClick={() => setAsked(true)}>
      END GAME
    </button>
  ) : null;
}
