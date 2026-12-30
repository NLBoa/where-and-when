/** Loads the people to pick a face from. */
import { useEffect, useState } from 'react';
import type { PersonTile } from '../../../shared/types.ts';
import { ask } from '../host/ask.ts';

/** Everyone with a name in Immich, most photos first. `sample` is shown instead on the demo pages. */
export function usePeople(sample: { people: PersonTile[] | null; failed: boolean } | null) {
  const [people, setPeople] = useState<PersonTile[] | null>(sample?.people ?? null);
  const [problem, setProblem] = useState(sample?.failed ? 'The game isn’t answering.' : '');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (sample) return;
    const stop = new AbortController();
    ask<{ people: PersonTile[] }>('/api/people', { signal: stop.signal }).then(
      (r) => {
        if (!stop.signal.aborted) setPeople(r.people.toSorted((a, b) => b.photos - a.photos));
      },
      (e: Error) => {
        if (!stop.signal.aborted) setProblem(e.message);
      },
    );
    return () => stop.abort();
  }, [sample, tries]);
  return {
    people,
    problem,
    retry: () => {
      if (!sample) {
        setProblem('');
        setTries((n) => n + 1);
      }
    },
  };
}
