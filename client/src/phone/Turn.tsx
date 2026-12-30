/** The page of whoever is up: the photo, the clock and the four boxes. */
import type { GameView, PlayerView, YouView } from '../../../shared/types.ts';
import type { Live } from '../live.ts';
import { SuggestBox } from '../ui/SuggestBox.tsx';
import { BigButton, PhotoFrame, Picker } from '../ui/index.tsx';
import { Leave } from './Back.tsx';
import { Clock } from './Clock.tsx';
import { useGuess } from './useGuess.ts';

function titleOf(
  game: GameView,
  me: PlayerView,
  { judging, late }: Pick<ReturnType<typeof useGuess>, 'judging' | 'late'>,
) {
  if (judging) return 'Guess sent!';
  if (late) return "Time's up!";
  return game.solo ? `Photo ${game.photoNumber}, try ${game.lap}` : `You're up, ${me.name}!`;
}

/** On a shared screen, `as` says whose guess it is, and there is no `you`. */
export function Turn({
  game,
  me,
  live,
  as,
  you,
}: {
  you?: YouView;
  game: GameView;
  me: PlayerView;
  live: Live;
  as?: string;
}) {
  const g = useGuess(game, live, as);
  const { judging, time } = g;
  const place = g.part('place');
  const title = titleOf(game, me, g);
  return (
    <form className={`phone turn ${judging ? 'locked' : ''}`} onSubmit={g.send}>
      {/* VT323 letters are 0.4 as wide as they are tall. A long name gets smaller instead of wrapping. */}
      <Clock
        title={
          game.solo && you ? (
            <Leave game={game} you={you} live={live}>
              <h1 className="green" style={{ fontSize: 32 }}>
                {title}
              </h1>
            </Leave>
          ) : (
            <h1 className="green" style={{ fontSize: Math.min(46, 315 / title.length / 0.4) }}>
              {title}
            </h1>
          )
        }
        left={time.left}
        share={time.share}
        stopped={judging}
      />
      {game.photo && <PhotoFrame photo={game.photo} height={210} enlarge />}
      <SuggestBox
        label={place.label}
        kind={place.label === 'STATE' ? 'state' : 'country'}
        {...g.look('place')}
        value={g.text('place')}
        onText={(v) => g.change({ place: v })}
        disabled={judging}
        error={g.twoCountries ? g.line : null}
      />
      <SuggestBox
        label="City"
        kind="city"
        within={g.text('place')}
        {...g.look('city')}
        value={g.text('city')}
        onText={(v) => g.change({ city: v })}
        disabled={judging}
      />
      <fieldset className="row" disabled={judging}>
        <Picker {...g.year} />
        <Picker {...g.month} />
      </fieldset>
      {!g.twoCountries && (
        <div className={g.color} role={g.color === 'red' ? 'alert' : 'status'} style={{ fontSize: 26 }}>
          {g.line}
        </div>
      )}
      <div className="foot">
        <BigButton type="submit" disabled={!g.ready}>
          {judging ? 'JUDGING…' : 'SEND GUESS'}
        </BigButton>
      </div>
    </form>
  );
}
