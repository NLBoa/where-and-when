/** What a player sees when they aren't up: who is, what just happened, the answer, and how the game ended. */
import { useState } from 'react';
import { RULES } from '../../../shared/rules.ts';
import { useSettled, useSure } from '../ui/hooks.ts';
import { BigButton, PhotoFrame, useCountdown } from '../ui/index.tsx';
import { Leave } from './Back.tsx';
import { Clock } from './Clock.tsx';
import { MemoryLane } from './MemoryLane.tsx';
import { HostBar } from './HostBar.tsx';
import { PhoneCub, Refusal, type PhoneProps } from './parts.tsx';
import { Players } from './Players.tsx';
import { whyLast } from '../tv/order.ts';
import { soloEnd } from '../solo/Solo.tsx';
import { headline, news, boxNote, nextTurn } from './words.ts';

export function Waiting({ game, you, me, live, tv, best }: PhoneProps) {
  const over = game.phase === 'winner';
  const memories = game.winner?.memories ?? [];
  const [lookingBack, setLookingBack] = useState(false);
  const up = game.players.find((p) => p.id === (game.turn?.playerId ?? game.firstPlayerId));
  const turn = game.phase === 'guessing' && game.turn?.status === 'typing' ? game.turn : null;
  const time = useCountdown(turn && live.local(turn.endsAt), turn?.seconds ?? 0);
  // Two phases end by themselves: the first look at a photo, and its answer.
  const looking = game.phase === 'reveal';
  const soon = looking ? game.revealEndsAt : game.phase === 'answer' ? (game.answer?.endsAt ?? null) : null;
  const next = useCountdown(
    soon === null ? null : live.local(soon),
    looking ? RULES.revealSeconds : RULES.answerSeconds,
  );
  const typing = turn ? up?.typing : null;
  const title = headline(game, me.id);
  const said = news(game, me.id);
  // A long answer gets smaller, so the boxes under it stay in sight.
  const heading = (
    <h1 style={game.phase === 'answer' && title.text.length > 20 ? { fontSize: 34 } : undefined}>
      <span className="green">{title.green}</span>
      {title.text}
    </h1>
  );
  if (lookingBack && memories.length) return <MemoryLane memories={memories} onBack={() => setLookingBack(false)} />;
  return (
    <main className={`phone waiting ${over ? 'over' : ''}`}>
      <PhoneCub hat={over || game.phase === 'answer' ? me.hat : (up?.hat ?? me.hat)} short={you.isHost && !over}>
        {you.isHost && <HostBar live={live} tv={tv} solo={game.solo} restart={!over} />}
        {!you.isHost && <Leave game={game} you={you} live={live} />}
        {!over && !game.solo && <span className="code-tag">Code {game.code}</span>}
      </PhoneCub>
      {turn ? <Clock title={heading} left={time.left} share={time.share} /> : heading}
      <div aria-live="polite">
        {typing && !said?.loud ? (
          <div className="say typed">
            {up!.name} types: <b>{typing}</b>
          </div>
        ) : said?.loud ? (
          <div className="note">
            {said.title}
            {said.more && <div>{said.more}</div>}
          </div>
        ) : (
          said && (
            <div className="say">
              {said.title}
              {game.phase === 'answer' && ` Next in ${next.left}s.`}
            </div>
          )
        )}
      </div>
      {over && game.solo && <div className="say">{soloEnd(game, me.score, best)}</div>}
      {looking && (
        <div className="say">
          Take a good look: {next.left}s{whyLast(game) && `. ${whyLast(game)}.`}
        </div>
      )}
      <Players game={game} me={me.id} />
      {game.photo && !over && (
        <PhotoFrame
          photo={game.photo}
          // The host has buttons under the answer, which need the room.
          height={looking ? 420 : you.isHost && game.phase === 'answer' ? 160 : 195}
          enlarge
        />
      )}
      {(game.phase === 'guessing' || game.phase === 'answer') && <Boxes game={game} />}
      {game.phase === 'guessing' && <div className="say">{nextTurn(game, you)}</div>}
      {memories.length > 0 && (
        <button type="button" className="lane-door" onClick={() => setLookingBack(true)}>
          <img src={memories[0]!.photo.url} alt="" />
          <span>
            Memory Lane<small>see and save the photos</small>
          </span>
          <b aria-hidden="true">&gt;</b>
        </button>
      )}
      {over && !you.isHost && (
        <div className="say">{game.players.find((p) => p.isHost)?.name ?? 'The host'} can start another game.</div>
      )}
      <Refusal live={live} />
      {/* Nothing to tap while a question is on: it can't be skipped. */}
      {you.isHost && (over || game.phase === 'answer') && <HostButtons key={game.photo?.id} game={game} live={live} />}
    </main>
  );
}

/** What is solved and by whom, as on the TV. */
function Boxes({ game }: Pick<PhoneProps, 'game'>) {
  return (
    <div className="boxes">
      {game.parts.map((p) => (
        <div key={p.key} className={`part ${p.state}`}>
          {p.label}
          <i>{boxNote(game, p)}</i>
          {p.value === null && p.hint ? <b className="hint">{p.hint}</b> : <b>{p.value ?? '?'}</b>}
        </div>
      ))}
    </div>
  );
}

/** Going on to the next photo or game, and taking a photo out for good. */
function HostButtons({ game, live }: Pick<PhoneProps, 'game' | 'live'>) {
  // Removing a photo is for good.
  const [sure, setSure] = useSure();
  // The buttons change meaning with the photo, so a double tap must not reach the new ones.
  const photoId = game.photo?.id;
  const settled = useSettled(`${photoId} ${game.phase === 'winner'}`);
  const host = (action: 'next' | 'never-again' | 'play-again') => {
    live.clearProblem();
    live.send({ type: 'host', action, ...(photoId && { on: { photoId } }) });
  };
  const off = !settled || !live.connected;
  if (game.phase === 'winner')
    return (
      <div className="foot">
        <BigButton disabled={off} onClick={() => host('play-again')}>
          PLAY AGAIN
        </BigButton>
      </div>
    );
  return (
    <div className="foot">
      <BigButton quiet disabled={off} style={{ fontSize: 30, flex: 0.55 }} onClick={() => host('next')}>
        NEXT
      </BigButton>
      <BigButton
        quiet
        disabled={off}
        style={{ fontSize: 30 }}
        className={sure ? 'red' : ''}
        onClick={() => (sure ? host('never-again') : setSure(true))}
      >
        {sure ? 'SURE? TAP AGAIN' : 'NEVER SHOW AGAIN'}
      </BigButton>
    </div>
  );
}
