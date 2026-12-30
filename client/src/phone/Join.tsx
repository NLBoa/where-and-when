/** The join page: the code, a name, your own face and a hat. Also the way back in for someone who dropped off. */
import { useEffect, useState, type FormEvent } from 'react';
import { HAT_IDS, HATS, RULES } from '../../../shared/rules.ts';
import type { GameView, HatId } from '../../../shared/types.ts';
import { HOST_TOKEN, SET_UP } from '../host/new-game.ts';
import type { Live } from '../live.ts';
import { BigButton, HatPicker, points, TextBox } from '../ui/index.tsx';
import { Leave } from './Back.tsx';
import { SameFace, WhoAreYou } from './Who.tsx';
import { forgetMe, remember, rememberedMe, shortName, type Me } from './me.ts';
import { PhoneCub } from './parts.tsx';
import { tidyCode } from './words.ts';

const codeInAddress = () => new URLSearchParams(location.search).get('code') ?? '';

/** The host token, when the game in the address is the one this tab set up. */
function tokenIfSetUpHere() {
  const code = codeInAddress();
  return code && sessionStorage.getItem(SET_UP) === code ? (localStorage.getItem(HOST_TOKEN) ?? undefined) : undefined;
}

export function Join({ live, game }: { live: Live; game: GameView }) {
  const [code, setCode] = useState(() => tidyCode(codeInAddress()));
  const [name, setName] = useState('');
  /** The hat they tapped. Someone else may take it first, so `hat` is what they get. */
  const [picked, setPicked] = useState<HatId | null>(null);
  const [me, setMe] = useState(rememberedMe);
  const [choosing, setChoosing] = useState(false);
  const taken = game.players.map((p) => p.hat);
  // The same name as someone who dropped off takes that seat, hat and score back.
  const back = game.players.find((p) => !p.connected && p.name.toLowerCase() === name.trim().toLowerCase());
  const free = HAT_IDS.filter((h) => !taken.includes(h));
  const hat = back?.hat ?? (picked && free.includes(picked) ? picked : (free[0] ?? null));
  const gone = game.phase === 'lobby' ? [] : game.players.filter((p) => !p.connected);
  const p = live.problem;
  // Another photo library was connected since this phone picked a face.
  const lost = p?.problem === 'unknown-person';
  useEffect(() => {
    if (lost) {
      forgetMe();
      setMe(undefined);
    }
  }, [lost]);
  // Whoever set it up can still go back, and then others can set one up.
  const [setUp] = useState(tokenIfSetUpHere);
  const full = game.players.length >= RULES.maxPlayers;

  if (full && game.players.every((x) => x.connected))
    return (
      <main className="phone">
        <PhoneCub hat="white" />
        <h1>The game is full</h1>
        <div className="say">{RULES.maxPlayers} players is the most. You can still watch over someone’s shoulder.</div>
      </main>
    );
  const send = (samePerson = false) =>
    live.send({
      type: 'join',
      code,
      name: name.trim(),
      hat: hat ?? 'white',
      hostToken: localStorage.getItem(HOST_TOKEN) ?? undefined,
      personId: me?.id ?? null,
      samePerson,
    });
  const join = (e: FormEvent) => {
    e.preventDefault();
    if (asks && me === undefined) setChoosing(true);
    else send();
  };
  const pick = (who: Me | null) => {
    remember(who);
    setMe(who);
    setChoosing(false);
    live.clearProblem();
    if (who && !name.trim()) setName(shortName(who.name));
  };
  // Each problem is shown where it can be solved: at its box, as a question about the face, or else at the end.
  const same = !back && p?.problem === 'person-taken' ? p : null;
  const badCode = p?.problem === 'wrong-code' || p?.problem === 'no-game';
  const badName = p?.problem === 'name-taken' || p?.problem === 'bad-name';
  const other = p && !same && !badCode && !badName;
  // Everyone new says who they are. Someone who comes back is still who they were.
  const asks = !back && !full && !(gone.length && !name);
  if (choosing) return <WhoAreYou me={me} name={name} onPick={pick} onBack={() => setChoosing(false)} />;
  return (
    <form className="phone" onSubmit={join}>
      {/* A message needs the room, or it ends up under the button. */}
      <PhoneCub hat={hat ?? 'white'} glow short tiny={asks}>
        {setUp && <Leave game={game} you={null} hostToken={setUp} live={live} />}
      </PhoneCub>
      <h1>{back ? 'Welcome back!' : 'Join the game'}</h1>
      <TextBox
        label="Room code"
        value={code}
        autoCapitalize="characters"
        style={{ letterSpacing: 14 }}
        onChange={(e) => {
          setCode(tidyCode(e.target.value));
          live.clearProblem();
        }}
        error={badCode ? p.message : null}
      />
      <TextBox
        label="Your name"
        value={name}
        maxLength={10}
        onChange={(e) => {
          setName(e.target.value);
          live.clearProblem();
        }}
        error={badName ? p.message : null}
      />
      {asks && !same && (
        <div className="field">
          You in the photos
          <button type="button" className={`box me ${me ? 'found' : ''}`} onClick={() => setChoosing(true)}>
            {me === undefined ? (
              <>
                <span>Find your face</span>
                <em>search</em>
              </>
            ) : (
              <>
                {me && <FacePicture key={me.id} id={me.id} />}
                <span>{me ? me.name : 'Not in them'}</span>
                <em>change</em>
              </>
            )}
          </button>
        </div>
      )}
      {back ? (
        <div className="say">
          {back.name}'s hat{back.score > 0 && ` and ${points(back.score)} points`} will be waiting.
        </div>
      ) : gone.length && !name ? (
        <div className="field">
          Dropped off? Tap your name
          <div className="gone">
            {gone.map((x) => (
              <button
                key={x.id}
                type="button"
                style={{ borderColor: HATS[x.hat] }}
                onClick={() => {
                  setName(x.name);
                  live.clearProblem();
                }}
              >
                {x.name}
              </button>
            ))}
          </div>
        </div>
      ) : full ? (
        !other && (
          <div className="say">
            All {RULES.maxPlayers} seats are taken. To get back in, type the name you played with.
          </div>
        )
      ) : (
        <div className="field">
          <div className="spread" style={{ marginBottom: 6 }}>
            Your hat<span style={{ letterSpacing: 0, textTransform: 'none' }}>Faded hats are taken</span>
          </div>
          <HatPicker
            value={hat}
            taken={taken}
            onPick={(h) => {
              setPicked(h);
              live.clearProblem();
            }}
          />
        </div>
      )}
      {same && (
        <SameFace
          problem={same}
          onOther={() => {
            live.clearProblem();
            setChoosing(true);
          }}
          onKeep={() => send(true)}
        />
      )}
      {other && (
        <div className="say red" role="alert">
          {p.message}
        </div>
      )}
      {!same && (
        <div className="foot">
          <BigButton type="submit" disabled={code.trim().length < 4 || !name.trim() || !live.connected}>
            {back ? 'REJOIN' : asks && me === undefined ? 'NEXT: YOUR FACE' : 'JOIN'}
          </BigButton>
        </div>
      )}
    </form>
  );
}

/** The face Immich has for them, or nothing when it doesn't load. */
function FacePicture({ id }: { id: string }) {
  const [gone, setGone] = useState(false);
  return gone ? null : <img src={`/api/people/${encodeURIComponent(id)}/face`} alt="" onError={() => setGone(true)} />;
}
