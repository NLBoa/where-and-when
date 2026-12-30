/** The setup page once Immich is connected: how far the photos are, and where to go next. */
import type { LibraryStatus } from '../../../shared/types.ts';
import { BigButton, TimerBar } from '../ui/index.tsx';
import { progressOf, type Progress } from './words.ts';

export function Connected({ status }: { status: LibraryStatus }) {
  const { title, line, next } = progressOf(status);
  return (
    <>
      <h1>{title}</h1>
      <div className="say" role="status">
        {line}
      </div>
      <Checked sorting={status.sorting} />
      {next === 'play' && <PhonesNeedAddress />}
      {next !== 'library' && (
        <p>
          See or change what gets played in the <a href="/library">photo library</a>.
        </p>
      )}
      <div className="foot">
        <Next next={next} />
      </div>
    </>
  );
}

/** How many photos the game has looked at, until it has seen them all. */
function Checked({ sorting: { checked, total, state } }: { sorting: LibraryStatus['sorting'] }) {
  if (total === 0 || state === 'done') return null;
  return (
    <>
      <TimerBar share={checked / total} label="Photos checked" />
      <p>
        {checked.toLocaleString('en-US')} of {total.toLocaleString('en-US')} checked. You can close this page, it goes
        on by itself.
      </p>
    </>
  );
}

/** The game's links copy the address of the page, and on a phone localhost means the phone itself. */
function PhonesNeedAddress() {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return null;
  return (
    <p>
      To play with others, open the game by this computer’s network address instead of {location.hostname}, so their
      phones can find it.
    </p>
  );
}

function Next({ next }: { next: Progress['next'] }) {
  if (next === 'wait') return <BigButton disabled>PLAY</BigButton>;
  if (next === 'library') return <LibraryLink />;
  return (
    <a className="big link" href="/">
      PLAY
    </a>
  );
}

export const LibraryLink = () => (
  <a className="big link" href="/library">
    OPEN THE LIBRARY
  </a>
);
