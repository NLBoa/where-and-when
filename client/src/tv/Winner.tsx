/** The end of a game: the podium first, and then the photos once more (LookBack.tsx). */
import { list } from '../phone/words.ts';
import { points, Panel } from '../ui/index.tsx';
import { CheeringMama, PlayerCub, Sprite } from '../ui/scene.tsx';
import { fit } from './fit.ts';
import { LookBack, useLookBack } from './LookBack.tsx';
import type { TvProps } from './Tv.tsx';
import './winner.css';

/** Where feet go on the three ice blocks, and where the numbers go under them. */
const BLOCKS = [
  { x: 960, feet: 672, digit: 715, size: 110 },
  { x: 717, feet: 750, digit: 775, size: 86 },
  { x: 1203, feet: 768, digit: 790, size: 86 },
] as const;

/** Two winners stand side by side on the top block. */
const PAIR = [
  { x: 893, y: 672, faces: 'right' },
  { x: 1027, y: 672, faces: 'left' },
] as const;

/** Floes for everyone below the podium, best first. One player gets the big floe from the mockup. The many are just far enough apart for "3rd" under a tied name. */
const FLOES = [
  [1603, 820],
  [1770, 640],
] as const;

const MANY_FLOES = [
  [1482, 862],
  [1764, 721],
  [1482, 580],
  [1764, 439],
  [1482, 298],
] as const;

const ORDINAL = ['', '1st', '2nd', '3rd'];

export function Winner({ game, live, onSheet }: TvProps) {
  const { winner, players } = game;
  const memory = useLookBack(winner?.memories ?? []);
  if (!winner) return null;
  // The screen that has the host's buttons can start the next game itself.
  const again = live.screen ? <Again game={game} live={live} onSheet={onSheet} /> : undefined;
  if (memory)
    return (
      <LookBack {...memory} total={winner.memories.length}>
        {again}
      </LookBack>
    );
  const ranked = winner.ranking.flatMap((r) => {
    const p = players.find((x) => x.id === r.playerId);
    return p ? [{ ...r, p }] : [];
  });
  const names = ranked.filter((r) => winner.winnerIds.includes(r.playerId)).map((r) => r.p.name);
  const pair = names.length === 2;
  // Who stands on each block of the podium, and who is left to stand on the floes.
  const top = pair ? 2 : 1;
  const blocks = [ranked.slice(0, top), ranked.slice(top, top + 1), ranked.slice(top + 1, top + 2)].filter(
    (block) => block.length,
  );
  const rest = ranked.slice(top + 2);
  const floes = rest.length > 2 ? MANY_FLOES : FLOES;
  // An empty block is left out of the picture, with ice under mama bear in its place.
  const cut = ['', 'top-only', 'two-blocks', ''][blocks.length];
  return (
    <>
      <CheeringMama />
      <Sprite name="podium-rings" className={cut && 'no-specks'} />
      {blocks.length < 3 && <Sprite name="floe" x={147} y={117} />}
      {blocks.length < 2 && <Sprite name="floe" x={122} y={117} />}
      <Sprite name="podium" className={cut} />
      {blocks.map((on, i) => {
        const b = BLOCKS[i]!;
        return (
          <div key={on[0]!.playerId}>
            {on.map(({ p, rank }, n) => (
              <PlayerCub
                key={p.id}
                {...(on.length > 1
                  ? { ...PAIR[n]!, small: true }
                  : { x: b.x, y: b.feet, faces: i === 2 ? ('left' as const) : ('right' as const) })}
                hat={p.hat}
                floe={false}
                pose={rank === 1 ? 'champ' : 'cheer'}
              />
            ))}
            <div className="block-number" style={{ left: b.x, top: b.digit, fontSize: b.size }}>
              {on[0]!.rank}
            </div>
            <div className={`block-name ${on.length > 1 ? 'shared' : ''}`} style={{ left: b.x }}>
              {on.length > 1 ? (
                on.map(({ p }) => (
                  <div key={p.id}>
                    {p.name} <span className="ice">{points(p.score)}</span>
                  </div>
                ))
              ) : (
                <>
                  {on[0]!.p.name}
                  <br />
                  <span className="ice">{points(on[0]!.p.score)}</span>
                </>
              )}
            </div>
          </div>
        );
      })}
      {rest.map(({ p, rank }, i) => (
        <PlayerCub
          key={p.id}
          x={floes[i]![0]}
          y={rest.length > 1 ? floes[i]![1] : 805}
          small={rest.length > 1}
          hat={p.hat}
          pose={rank === 1 ? 'cheer' : 'clap'}
          faces="left"
          name={p.name}
          score={points(p.score)}
          bubble={ORDINAL[rank]}
        />
      ))}
      <div className="scan" />
      {game.solo ? (
        <Panel label={`Out of ${points(game.target)}`} style={{ left: 36, top: 28 }}>
          <div className="green" style={{ fontSize: 92, whiteSpace: 'nowrap' }}>
            {points(players[0]?.score ?? 0)} points
          </div>
        </Panel>
      ) : (
        <Headline names={names} />
      )}
      {again ?? (
        <Panel style={{ right: 36, top: 28, fontSize: 40, textAlign: 'right' }}>
          Play again?
          <div className="ice" style={{ fontSize: 32, marginTop: 6 }}>
            {game.oneScreen ? 'On the screen you play on' : 'Host, tap your phone'}
          </div>
        </Panel>
      )}
      {winner.highlights.length > 0 && (
        <Panel label="Highlights" className="highlights">
          {winner.highlights.map((h) => (
            <div key={h.title}>
              <span className="gold">{h.title}</span>
              <br />
              {h.text}
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

/** Stops short of mama bear's hat and paw. */
function Headline({ names }: { names: string[] }) {
  const all = list(names);
  const tie = all.length > 26 ? `${names.length} players tie!` : `${all} tie!`;
  const text = names.length < 2 ? `${all} wins!` : tie;
  return (
    <Panel label={names.length > 1 ? 'Winners' : 'Winner'} style={{ left: 36, top: 28 }}>
      <div className="green" style={{ fontSize: fit(text.length, 770, 92), whiteSpace: 'nowrap' }}>
        {text}
      </div>
    </Panel>
  );
}

/** On the screen that everyone plays on: what a phone has after a game. */
function Again({ game, live, onSheet }: TvProps) {
  return (
    <Panel className="again" title="Play again?">
      <div className="again-row">
        <button
          type="button"
          className="main"
          disabled={!live.connected}
          onClick={() => live.send({ type: 'host', action: 'play-again' })}
        >
          {game.solo ? 'PLAY AGAIN' : 'SAME PLAYERS'}
        </button>
        <button type="button" disabled={!live.connected} onClick={() => live.send({ type: 'end-game' })}>
          NEW GAME
        </button>
        {game.winner!.memories.length > 0 && (
          <button type="button" onClick={() => onSheet?.('lane')}>
            SAVE PHOTOS
          </button>
        )}
      </div>
    </Panel>
  );
}
