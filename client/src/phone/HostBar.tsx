/** The host's buttons for the game as a whole: TV mode, starting over, and ending it. */
import type { Live } from '../live.ts';
import { useSure } from '../ui/hooks.ts';
import type { TvSwitch } from './TvMode.tsx';

type What = 'restart' | 'end';

const WHAT: Record<What, { button: string; costs: string }> = {
  restart: { button: 'RESTART GAME', costs: 'Same players and photo choices. Everyone goes back to 0 points.' },
  end: { button: 'END GAME', costs: 'Starts from scratch: set up a new game, and everyone joins again.' },
};

/** What a second tap costs someone who plays alone. `going`: a score is being made. */
function soloCosts(what: What, going: boolean) {
  if (what === 'restart') return 'Starts over at 0 points, with other photos.';
  return going ? 'Back to the first page. This score doesn’t count.' : 'Back to the first page.';
}

/** Far from the other host buttons, since both throw everyone's points away. `restart` is off where there is nothing to restart. */
export function HostBar({
  live,
  restart,
  tv,
  solo = false,
  host = true,
}: {
  live: Live;
  restart: boolean;
  solo?: boolean;
  tv: TvSwitch;
  /** False on a device in TV mode whose player isn't the host now. */
  host?: boolean;
}) {
  const [sure, setSure] = useSure<What>();
  const tap = (what: What) => {
    if (sure !== what) return setSure(what);
    setSure(null);
    live.clearProblem();
    live.send(what === 'end' ? { type: 'end-game' } : { type: 'host', action: 'restart' });
  };
  // Alone, or with no game going on, ending it is simply the way back, in the corner where that is everywhere.
  const back = !tv.on && (solo || !restart);
  const offered: What[] = !host ? [] : restart ? ['restart', 'end'] : ['end'];
  const nameOf = (what: What) => {
    if (sure === what) return 'SURE? TAP AGAIN';
    if (what === 'end' && back) return '< BACK';
    return what === 'end' && solo ? 'LEAVE' : WHAT[what].button;
  };
  return (
    <div className="host-bar">
      <button type="button" aria-pressed={tv.on} className="tv-switch" onClick={() => tv.set(!tv.on)}>
        {tv.on ? 'TV MODE OFF' : 'TV MODE'}
      </button>
      {offered.map((what) => (
        <button
          key={what}
          type="button"
          disabled={!live.connected}
          className={`${sure === what ? 'sure' : ''} ${what === 'end' && back ? 'bar-back' : ''}`}
          onClick={() => tap(what)}
        >
          {nameOf(what)}
        </button>
      ))}
      {sure && <p role="status">{solo ? soloCosts(sure, restart) : WHAT[sure].costs}</p>}
    </div>
  );
}
