/** One player's answer about the photo they are checking, for the three pages that check photos: in a group, alone, and on one screen. */
import { useEffect, useState } from 'react';
import type { Live } from '../live.ts';
import { BigButton } from '../ui/index.tsx';

export function KeepOrToss({ photoId, live }: { photoId: string; live: Live }) {
  // Each photo gets one answer, so a double tap can't decide the next photo unseen.
  const [answered, setAnswered] = useState<string | null>(null);
  useEffect(() => setAnswered(null), [live.connected, live.problem]);
  const answer = (keep: boolean) => {
    setAnswered(photoId);
    live.clearProblem();
    live.send({ type: 'check', photoId, keep });
  };
  const busy = answered === photoId || !live.connected;
  return (
    <div className="foot">
      <BigButton quiet disabled={busy} onClick={() => answer(false)}>
        TOSS
      </BigButton>
      <BigButton disabled={busy} onClick={() => answer(true)}>
        KEEP
      </BigButton>
    </div>
  );
}
