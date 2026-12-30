/** Picking your own face: the search, and what to do when someone else has it already. */
import { useEffect, useState } from 'react';
import type { ToClient } from '../../../shared/types.ts';
import { demoFaces } from '../demo.ts';
import { demoName } from '../live.ts';
import { BigButton, FaceTile, TextBox } from '../ui/index.tsx';
import { findPeople, likelyFirst, type Me } from './me.ts';
import { usePeople } from './people.ts';

/** More would only make the page long. Typing finds the rest. */
const MOST = 30;

/** The whole screen: search for your own face. `name` is what they typed on the join page: faces called that come first. */
export function WhoAreYou({
  me,
  name = '',
  onPick,
  onBack,
}: {
  me: Me | null | undefined;
  name?: string;
  onPick(me: Me | null): void;
  onBack(): void;
}) {
  const [sample] = useState(() => {
    const demo = demoName();
    return demo ? demoFaces(demo) : null;
  });
  const { people, problem, retry } = usePeople(sample);
  const [text, setText] = useState('');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  const found = people && (text.trim() ? findPeople(people, text) : likelyFirst(people, name));
  const more = found ? found.length - MOST : 0;
  return (
    <main className="phone who">
      <h1>Find your face</h1>
      <div className="say">The game plays photos with the players in them. When you’re in one, you guess last.</div>
      {people && people.length > 0 && (
        <TextBox
          label="Search by name"
          type="search"
          enterKeyHint="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      )}
      {problem ? (
        <div className="say" role="alert">
          <span className="red">The faces didn’t load.</span>
          <br />
          {problem}
          <button type="button" className="again" onClick={retry}>
            TRY AGAIN
          </button>
        </div>
      ) : !found ? (
        <div className="say" role="status">
          Loading faces…
        </div>
      ) : !people!.length ? (
        <div className="say">Nobody has a name in Immich yet.</div>
      ) : !found.length ? (
        <div className="say" role="status">
          Nobody by that name. Names come from Immich.
        </div>
      ) : (
        <div className="faces" role="group" aria-label="Faces">
          {found.slice(0, MOST).map((p) => (
            <FaceTile
              key={p.id}
              name={p.name}
              src={p.faceUrl}
              picked={me?.id === p.id}
              onToggle={() => onPick({ id: p.id, name: p.name })}
            />
          ))}
        </div>
      )}
      {more > 0 && <div className="say">And {more} more. Search to find them.</div>}
      <div className="foot">
        <BigButton quiet className="back" onClick={onBack}>
          BACK
        </BigButton>
        <BigButton quiet className="none" onClick={() => onPick(null)}>
          I’M NOT IN THE PHOTOS
        </BigButton>
      </div>
    </main>
  );
}

/** Someone else picked the same face. That may be a mistake, or two people Immich can't tell apart. */
export function SameFace({
  problem,
  onOther,
  onKeep,
}: {
  problem: Extract<ToClient, { type: 'problem' }>;
  onOther(): void;
  onKeep(): void;
}) {
  return (
    <div className="note same" role="alert">
      {problem.message}
      <div>Is that really you too?</div>
      <span>
        <button type="button" onClick={onOther}>
          PICK AGAIN
        </button>
        <button type="button" onClick={onKeep}>
          YES, IT’S ME
        </button>
      </span>
    </div>
  );
}
