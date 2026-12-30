/** Making a new game, for the three pages that can: with a group, alone, and on one shared screen. */
import { useEffect, useRef, useState } from 'react';
import type { NewGame } from '../../../shared/types.ts';
import { demoName, TOKEN, useLive } from '../live.ts';
import { ask } from './ask.ts';

/** Where this device keeps what proves that it set up the game. */
export const HOST_TOKEN = 'where-and-when-host';
/** The code of the group game that this tab set up. */
export const SET_UP = 'where-and-when-set-up';

export const makeGame = (game: NewGame) =>
  ask<{ code: string; hostToken: string }>('/api/games', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(game),
  });

/** Makes a game to play on this device and goes to its join page. `refused` says why that didn't work. */
export function useNewGame() {
  const [opening, setOpening] = useState(false);
  const [refused, setRefused] = useState('');
  const sending = useRef(false);
  // A phone's back button leads from a game to this page, where one tap would end that game for everyone. "/" shows the game again.
  const seat = useLive('phone').you?.id;
  useEffect(() => {
    if (seat && !demoName()) location.replace('/');
  }, [seat]);
  const settle = () => {
    sending.current = false;
    setOpening(false);
  };
  // Coming back from the join page, a phone may show this page just as it was left.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) settle();
    };
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);

  const open = async (game: Pick<NewGame, 'target' | 'solo'>) => {
    if (sending.current) return;
    sending.current = true;
    setOpening(true);
    setRefused('');
    try {
      // The tokens show that a game which is still there may be replaced: this device runs it.
      const made = await makeGame({
        ...game,
        hostToken: localStorage.getItem(HOST_TOKEN) ?? undefined,
        playerToken: localStorage.getItem(TOKEN) ?? undefined,
      });
      localStorage.setItem(HOST_TOKEN, made.hostToken);
      if (!game.solo) sessionStorage.setItem(SET_UP, made.code);
      location.href = `/join?code=${encodeURIComponent(made.code)}`;
    } catch (e) {
      setRefused((e as Error).message);
      settle();
    }
  };
  return { opening, refused, open };
}
