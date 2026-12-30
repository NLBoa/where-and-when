/** The lobby: each player says which photos may come up, and then waits here until the host starts. */
import { useEffect, useState } from 'react';
import { RULES } from '../../../shared/rules.ts';
import type { GameView } from '../../../shared/types.ts';
import { useSettled } from '../ui/hooks.ts';
import { BigButton, PhotoFrame, TimerBar } from '../ui/index.tsx';
import { demoName, type Live } from '../live.ts';
import { Leave } from './Back.tsx';
import { HostBar } from './HostBar.tsx';
import { Invite, InviteCard } from './Invite.tsx';
import { KeepOrToss } from './KeepOrToss.tsx';
import { Players } from './Players.tsx';
import { PhoneCub, Refusal, type PhoneProps } from './parts.tsx';
import { SameFace, WhoAreYou } from './Who.tsx';
import { remember, type Me } from './me.ts';

export function Check({ game, you, me, live, tv }: PhoneProps) {
  const photo = you.checkPhoto;
  const check = me.check;
  const lobby = game.lobby;
  const [choosing, setChoosing] = useState(false);
  const [inviting, setInviting] = useState(false);
  /** The face they picked last, to send again when someone else has it too and they say it is right. */
  const [asked, setAsked] = useState<Me | null>(null);
  const pick = (who: Me | null, samePerson = false) => {
    setAsked(who);
    setChoosing(false);
    live.clearProblem();
    live.send({ type: 'person', personId: who?.id ?? null, samePerson });
  };
  const same = live.problem?.problem === 'person-taken' ? live.problem : null;
  // For the next game on this phone. Only what the server took.
  useEffect(() => {
    if (!demoName()) remember(you.person);
  }, [you.person?.id]);
  const others = (
    <div className="spread ice" style={{ fontSize: 28 }}>
      <span>
        {you.playersDone} of {game.players.length} players done
      </span>
      <button type="button" className="who-now" disabled={!live.connected} onClick={() => setChoosing(true)}>
        <span>{you.person ? `You: ${you.person.name}` : 'Not in photos'}</span>
      </button>
    </div>
  );
  if (choosing) return <WhoAreYou me={you.person} onPick={pick} onBack={() => setChoosing(false)} />;
  if (inviting) return <Invite game={game} onBack={() => setInviting(false)} />;
  const wrong = same ? (
    <SameFace
      problem={same}
      onOther={() => {
        live.clearProblem();
        setChoosing(true);
      }}
      onKeep={() => pick(asked, true)}
    />
  ) : (
    <Refusal live={live} />
  );

  if (!photo || !check) {
    return (
      <main className="phone">
        <PhoneCub hat={me.hat} glow short tiny>
          {you.isHost && <HostBar live={live} tv={tv} restart={false} />}
          {!you.isHost && <Leave game={game} you={you} live={live} />}
        </PhoneCub>
        <h1>{lobby?.everyoneReady ? 'Everyone is ready!' : check?.total ? 'All done!' : 'No photos to check'}</h1>
        <div className="say">{lobby?.note ?? waitingFor(game, you.isHost)}</div>
        <InviteCard game={game} />
        <Players game={game} me={me.id} />
        {others}
        {wrong}
        {you.isHost && <Start live={live} ready={!!lobby?.canStart} others={!!lobby?.canAddOthers} />}
      </main>
    );
  }
  return (
    <main className="phone check">
      <Leave game={game} you={you} live={live}>
        <div className="kicker">
          {check.done + 1} of {check.total}
        </div>
        <button type="button" className="who-now invite-door" onClick={() => setInviting(true)}>
          INVITE: {game.code}
        </button>
      </Leave>
      <h1>OK to play with?</h1>
      <TimerBar share={check.done / check.total} label="Photos checked" />
      <PhotoFrame key={photo.id} photo={photo} height={315} alt="The photo to check" />
      <div className="say">Toss anything blurry, private or embarrassing.</div>
      {others}
      {wrong}
      <KeepOrToss photoId={photo.id} live={live} />
    </main>
  );
}

/** For when the server has nothing of its own to say about the lobby. */
function waitingFor({ lobby, players }: GameView, host: boolean) {
  if (lobby && !lobby.canStart)
    return players.filter((p) => p.connected).length < RULES.minPlayers
      ? 'Waiting for one more player.'
      : `${lobby.approved} approved photos so far. A full game needs ${lobby.needed}.`;
  return host ? 'Start when everyone is in.' : 'The host starts the game when everyone is in.';
}

/** It comes up right where PLAY AGAIN or the last KEEP was, so a double tap there must not start the game. */
function Start({
  live,
  ready,
  others,
}: {
  live: Live;
  ready: boolean;
  /** There are too few photos of the players, so the host may add some of other people. */
  others: boolean;
}) {
  const settled = useSettled();
  const add = (
    <BigButton
      quiet={ready}
      style={{ fontSize: ready ? 30 : 40 }}
      disabled={!settled || !live.connected}
      onClick={() => live.send({ type: 'host', action: 'other-photos' })}
    >
      ADD OTHER PHOTOS
    </BigButton>
  );
  if (others && !ready) return <div className="foot">{add}</div>;
  return (
    <div className="foot">
      {others && add}
      <BigButton
        style={{ fontSize: others ? 30 : 40 }}
        disabled={!settled || !ready || !live.connected}
        onClick={() => live.send({ type: 'host', action: 'start' })}
      >
        START THE GAME
      </BigButton>
    </div>
  );
}
