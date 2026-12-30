/** The lobby of a one-screen game: add players, check photos together, start. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { HAT_IDS, RULES } from '../../../shared/rules.ts';
import type { GameView, HatId, ScreenView } from '../../../shared/types.ts';
import type { Live } from '../live.ts';
import { KeepOrToss } from '../phone/KeepOrToss.tsx';
import { shortName, type Me } from '../phone/me.ts';
import '../phone/phone.css';
import '../phone/wide.css';
import { SameFace, WhoAreYou } from '../phone/Who.tsx';
import { BigButton, HatPicker, Panel, PhotoFrame, TextBox, TimerBar } from '../ui/index.tsx';
import './one-screen.css';

interface Props {
  game: GameView;
  live: Live;
  screen: ScreenView;
}

/** In real pixels over the TV picture, so it can be tapped and typed in on any screen. */
export const Sheet = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="sheet" role="dialog" aria-modal="true" aria-label={label}>
    {children}
  </div>
);

const tooFew = (game: GameView) => !game.solo && game.players.length < RULES.minPlayers;

/** What the lobby is waiting for. `own`: the host's own device in TV mode. `more`: there are photos left to check. */
function lobbyLine(game: GameView, own: boolean, more: boolean) {
  const { needed, approved, everyoneReady } = game.lobby!;
  const ready = `${approved} of ${needed} good photos ready`;
  const enough = approved >= needed;
  if (own) {
    if (tooFew(game)) return 'Waiting for one more player';
    if (!enough) return ready;
    return everyoneReady ? 'Everyone is ready' : 'Enough good photos. Start when everyone is in';
  }
  if (!game.players.length) return `Add everyone who is playing, ${RULES.minPlayers} to ${RULES.maxPlayers} people`;
  if (tooFew(game)) return 'Add one more player';
  if (!enough) return `${ready}. Check some more`;
  return more ? 'Enough good photos. Check some new ones, or start' : 'Everything is ready';
}

/** The buttons on the ice. `onOpen` puts a sheet over the scene. */
export function SeatDock({ game, live, screen, onOpen }: Props & { onOpen(sheet: 'add' | 'check'): void }) {
  const lobby = game.lobby!;
  const { players } = game;
  const { check, checkPhoto } = screen;
  const few = tooFew(game);
  // On the host's own device everybody else brings theirs, so there is nobody to add.
  const own = !!live.seat;
  const next = few && !own ? 'add' : checkPhoto ? 'check' : 'start';
  const line = live.problem?.message ?? lobby.note ?? lobbyLine(game, own, !!checkPhoto);
  /** The one that brings the game on stands out. */
  const main = (what: typeof next) => (next === what ? 'main' : '');
  return (
    <Panel className="seat-dock">
      <div className={live.problem ? 'red' : 'ice'} role="status" style={{ fontSize: line.length > 60 ? 28 : 36 }}>
        {line}
      </div>
      <div className="one-row">
        {!own && (
          <button
            type="button"
            className={main('add')}
            disabled={!live.connected || players.length >= RULES.maxPlayers}
            onClick={() => onOpen('add')}
          >
            ADD PLAYER
          </button>
        )}
        {lobby.canAddOthers ? (
          <button
            type="button"
            className="long"
            disabled={!live.connected}
            onClick={() => live.send({ type: 'host', action: 'other-photos' })}
          >
            ADD OTHER PHOTOS
          </button>
        ) : (
          <button
            type="button"
            className={main('check')}
            disabled={!live.connected || !checkPhoto}
            onClick={() => onOpen('check')}
          >
            {own ? 'CHECK PHOTOS' : 'PHOTOS'}
            {check && check.total > 0 && ` ${check.done}/${check.total}`}
          </button>
        )}
        <button
          type="button"
          className={main('start')}
          disabled={!live.connected || !lobby.canStart}
          onClick={() => {
            live.clearProblem();
            live.send({ type: 'host', action: 'start' });
          }}
        >
          START
        </button>
      </div>
    </Panel>
  );
}

/** Under each cub, for a name that was typed wrong or someone who isn't playing after all. */
export const SeatNote = ({ id, live, screen }: { id: string; live: Live; screen: ScreenView }) => (
  <>
    <span className="seat-face">{screen.people[id] ? `in photos: ${screen.people[id].name}` : 'not in photos'}</span>
    <button
      type="button"
      className="seat-out"
      disabled={!live.connected}
      onClick={() => live.send({ type: 'leave', as: id })}
    >
      remove
    </button>
  </>
);

/** The sheet to join on, handed from player to player. */
export function AddPlayer({ game, live, onClose }: Omit<Props, 'screen'> & { onClose(): void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<HatId | null>(null);
  const [me, setMe] = useState<Me | null>();
  const [choosing, setChoosing] = useState(false);
  const [before] = useState(game.players.length);
  // It worked when they are on the ice.
  useEffect(() => {
    if (game.players.length > before) onClose();
  }, [game.players.length]);
  const taken = game.players.map((p) => p.hat);
  const hat = picked && !taken.includes(picked) ? picked : (HAT_IDS.find((h) => !taken.includes(h)) ?? 'white');
  const p = live.problem;
  const same = p?.problem === 'person-taken' ? p : null;
  const badName = p?.problem === 'name-taken' || p?.problem === 'bad-name';
  const send = (samePerson = false) =>
    live.send({ type: 'join', code: '', name: name.trim(), hat, personId: me?.id ?? null, samePerson });
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (me === undefined) setChoosing(true);
    else send();
  };
  const pick = (who: Me | null) => {
    setMe(who);
    setChoosing(false);
    live.clearProblem();
    if (who && !name.trim()) setName(shortName(who.name));
  };
  if (choosing)
    return (
      <Sheet label="Find your face">
        <WhoAreYou me={me} name={name} onPick={pick} onBack={() => setChoosing(false)} />
      </Sheet>
    );
  return (
    <Sheet label="Add a player">
      <form className="phone" onSubmit={add}>
        <h1>Add a player</h1>
        <TextBox
          label="Your name"
          value={name}
          maxLength={10}
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            live.clearProblem();
          }}
          error={badName ? p!.message : null}
        />
        {!same && (
          <div className="field">
            You in the photos
            <button type="button" className="box me" onClick={() => setChoosing(true)}>
              <span>{me === undefined ? 'Find your face' : me ? me.name : 'Not in them'}</span>
              <em>{me === undefined ? 'search' : 'change'}</em>
            </button>
          </div>
        )}
        <div className="field">
          <div style={{ marginBottom: 6 }}>Your hat</div>
          <HatPicker
            value={hat}
            taken={taken}
            onPick={(h) => {
              setPicked(h);
              live.clearProblem();
            }}
          />
        </div>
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
        {p && !same && !badName && (
          <div className="say red" role="alert">
            {p.message}
          </div>
        )}
        <div className="foot">
          <BigButton quiet onClick={onClose}>
            BACK
          </BigButton>
          {!same && (
            <BigButton type="submit" disabled={!name.trim() || !live.connected}>
              {me === undefined ? 'NEXT' : 'ADD'}
            </BigButton>
          )}
        </div>
      </form>
    </Sheet>
  );
}

/** Nobody has said yes to these photos yet, so one person looks first and nothing shows until they say so. */
export function CheckPhotos({
  live,
  screen,
  own,
  onClose,
}: Omit<Props, 'game'> & {
  /** Only the host's share, on their own device in TV mode. */
  own: boolean;
  onClose(): void;
}) {
  const [looking, setLooking] = useState(false);
  const { checkPhoto: photo, check } = screen;
  useEffect(() => {
    if (!photo) onClose();
  }, [!photo]);
  if (!photo || !check) return null;
  if (!looking)
    return (
      <Sheet label="Check photos">
        <main className="phone">
          <h1>{own ? 'Only you should look' : 'One of you checks'}</h1>
          <div className="say">
            These photos may come up in the game, and nobody has checked them yet.{' '}
            {own
              ? 'If this device is on the TV, the others see them too. Turn that off for a moment.'
              : 'Everyone else, look away! If this screen is on the TV, turn that off for a moment.'}
          </div>
          <div className="foot">
            <BigButton quiet onClick={onClose}>
              BACK
            </BigButton>
            <BigButton onClick={() => setLooking(true)}>LOOK</BigButton>
          </div>
        </main>
      </Sheet>
    );
  return (
    <Sheet label="Check photos">
      <main className="phone check">
        <div className="spread">
          <div className="kicker">
            Photo {check.done + 1} of {check.total}
          </div>
          <button type="button" className="who-now" onClick={onClose}>
            STOP
          </button>
        </div>
        <h1>OK to play with?</h1>
        <TimerBar share={check.done / check.total} label="Photos checked" />
        <PhotoFrame key={photo.id} photo={photo} height={340} alt="The photo to check" />
        <div className="say">
          {live.problem ? (
            <span className="red" role="alert">
              {live.problem.message}
            </span>
          ) : (
            'Toss anything blurry, private or embarrassing.'
          )}
        </div>
        <KeepOrToss photoId={photo.id} live={live} />
      </main>
    </Sheet>
  );
}
