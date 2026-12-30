/** A game for one: setting it up, getting in, and the best score. The game itself is the phone's pages, which know it by `game.solo`. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PERFECT_PHOTO, RULES } from '../../../shared/rules.ts';
import type { GameView } from '../../../shared/types.ts';
import '../host/host.css';
import { HOST_TOKEN, useNewGame } from '../host/new-game.ts';
import { demoName, type Live } from '../live.ts';
import { BackHome, Leave } from '../phone/Back.tsx';
import { HostBar } from '../phone/HostBar.tsx';
import { KeepOrToss } from '../phone/KeepOrToss.tsx';
import { PhoneCub, Refusal, type PhoneProps } from '../phone/parts.tsx';
import '../phone/phone.css';
import { BigButton, OptionCard, PhotoFrame, points, TimerBar } from '../ui/index.tsx';
import './solo.css';

const BEST = 'where-and-when-solo-best';

/** By number of photos. Only on this device. */
export function bests(): Record<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(BEST) ?? '{}') as Record<string, number> | null;
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

/** The best score before this game, and keeps the new one when it is over. Null when there is none yet. */
export function useBest(game: GameView | null, score: number | undefined): number | null {
  const over = !!game?.solo && game.phase === 'winner';
  const photos = game?.maxPhotos ?? 0;
  const [before, setBefore] = useState<number | null>(null);
  useEffect(() => {
    if (game?.solo && !over) setBefore(bests()[photos] ?? null);
  }, [game?.solo, over, photos]);
  useEffect(() => {
    if (!over || score === undefined || demoName()) return;
    const saved = bests();
    if (score > (saved[photos] ?? 0)) localStorage.setItem(BEST, JSON.stringify({ ...saved, [photos]: score }));
    // After a reload this game's own score is the saved one, which reads fine as "your best".
    else setBefore((b) => b ?? saved[photos] ?? null);
  }, [over, photos, score]);
  return before;
}

/** The line under the final score. */
export function soloEnd(game: GameView, score: number, best: number | null): string {
  const of = `Out of ${points(game.target)}.`;
  if (best === null) return of;
  return score > best ? `${of} A new best! It was ${points(best)}.` : `${of} Your best is ${points(best)}.`;
}

/** "/solo": sets up a game for one. */
export function SoloSetup() {
  const [photos, setPhotos] = useState<number>(RULES.soloPhotos[0]);
  const { opening, refused, open } = useNewGame();
  const [best] = useState(bests);
  return (
    <main className="phone host">
      <div className="leave-row">
        <BackHome />
        <div className="kicker">On your own</div>
      </div>
      <h1>How many photos?</h1>
      <div className="options" role="radiogroup" aria-label="Number of photos">
        {RULES.soloPhotos.map((n) => (
          <OptionCard
            key={n}
            title={`${n} photos`}
            note={best[n] ? `your best: ${points(best[n])}` : `up to ${points(n * PERFECT_PHOTO)} points`}
            picked={n === photos}
            onPick={() => setPhotos(n)}
          />
        ))}
      </div>
      <div className="say">
        Two tries for each photo, {RULES.turnSeconds} seconds each. The second try comes with hints.
      </div>
      <a className="solo-link" href="/host">
        Playing with others?
      </a>
      {refused && (
        <div className="say red" role="alert">
          {refused}
        </div>
      )}
      <div className="foot">
        <BigButton disabled={opening} onClick={() => void open({ target: 0, solo: photos })}>
          {opening ? 'GETTING PHOTOS…' : 'START'}
        </BigButton>
      </div>
    </main>
  );
}

/** Someone who hasn't joined, while there is a game for one. The device that set it up goes straight in; for others it is taken. */
export function SoloDoor({
  live,
  game,
  free,
}: {
  live: Live;
  game: GameView;
  /** The first page: a game that is over or that its player left may be replaced (`Room.replaceable`). */
  free: ReactNode;
}) {
  const code = new URLSearchParams(location.search).get('code');
  const hostToken = localStorage.getItem(HOST_TOKEN);
  const asked = useRef(false);
  const { connected, problem, send } = live;
  // Kept, because the problem itself is cleared as soon as the other player's game moves on.
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (problem) setRefused(true);
  }, [problem]);
  const mine = !!code && !!hostToken && !problem && !refused;
  useEffect(() => {
    if (!connected) {
      asked.current = false;
      return;
    }
    if (!mine || asked.current || demoName()) return;
    asked.current = true;
    send({ type: 'join', code, name: 'You', hat: 'yellow', hostToken, personId: null });
  }, [connected, mine]);
  if (mine)
    return (
      <main className="phone">
        <PhoneCub hat="yellow" />
        <h1>Getting your photos…</h1>
      </main>
    );
  if (game.phase === 'winner' || !game.players.some((p) => p.connected)) return free;
  return (
    <main className="phone">
      <PhoneCub hat="white" />
      <h1>Someone is playing</h1>
      <div className="say">
        They are playing on their own, and there can only be one game at a time. This page moves on by itself when they
        end it.
      </div>
      <div className="foot">
        <a className="big link" href="/host">
          SET UP A GAME
        </a>
      </div>
    </main>
  );
}

/** Only seen when too few photos were kept before, or while they load. */
export function SoloCheck({ game, you, me, live, tv }: PhoneProps) {
  const photo = you.checkPhoto;
  const { check } = me;
  const lobby = game.lobby;
  if (!photo || !check)
    return (
      <main className="phone">
        <PhoneCub hat={me.hat} glow short>
          <HostBar live={live} tv={tv} solo restart={false} />
        </PhoneCub>
        <h1>{lobby?.canStart ? 'Ready!' : 'Getting your photos…'}</h1>
        {lobby?.note && <div className="say">{lobby.note}</div>}
        <Refusal live={live} />
        <div className="foot">
          <BigButton
            disabled={!lobby?.canStart || !live.connected}
            onClick={() => {
              live.clearProblem();
              live.send({ type: 'host', action: 'start' });
            }}
          >
            START
          </BigButton>
        </div>
      </main>
    );
  return (
    <main className="phone check">
      <Leave game={game} you={you} live={live}>
        <div className="kicker">
          Photo {check.done + 1} of {check.total}
        </div>
      </Leave>
      <h1>OK to play with?</h1>
      <TimerBar share={check.done / check.total} label="Photos checked" />
      <PhotoFrame key={photo.id} photo={photo} height={315} alt="The photo to check" />
      <div className="say">No kept photos are left that you haven’t played, so pick some new ones first.</div>
      <Refusal live={live} />
      <KeepOrToss photoId={photo.id} live={live} />
    </main>
  );
}
