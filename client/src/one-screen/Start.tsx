/** On the first screen: set up a game that everyone plays right here, without phones. */
import { useState } from 'react';
import { RULES } from '../../../shared/rules.ts';
import { makeGame } from '../host/new-game.ts';
import { demoName, SCREEN_TOKEN, type Live } from '../live.ts';
import { Panel, points } from '../ui/index.tsx';
import './one-screen.css';

export function OneScreenStart({ live }: { live: Live }) {
  const [asked, setAsked] = useState(false);
  const [opening, setOpening] = useState(false);
  const [refused, setRefused] = useState('');
  const open = async (target: number) => {
    if (opening || demoName()) return;
    setOpening(true);
    setRefused('');
    try {
      const made = await makeGame({
        target,
        oneScreen: true,
        hostToken: localStorage.getItem(SCREEN_TOKEN) ?? undefined,
      });
      live.claim(made.hostToken);
    } catch (e) {
      setRefused((e as Error).message);
    }
    setOpening(false);
  };
  if (!asked)
    return (
      <>
        <a className="panel one-start one-host" href="/host">
          <span className="label">Everyone on their own device</span>
          <span className="title">Host and play here</span>
        </a>
        <button type="button" className="panel one-start" onClick={() => setAsked(true)}>
          <span className="label">One device for everyone</span>
          <span className="title">Share this screen</span>
        </button>
      </>
    );
  return (
    <Panel className="one-ask" title="Play to how many points?">
      <p>Everyone takes turns right here. {RULES.maxPhotos} photos at most.</p>
      <div className="one-row">
        {RULES.targets.map((t) => (
          <button
            key={t}
            type="button"
            autoFocus={t === RULES.defaultTarget}
            className={t === RULES.defaultTarget ? 'main' : ''}
            disabled={opening}
            onClick={() => void open(t)}
          >
            {points(t)}
          </button>
        ))}
      </div>
      {refused && (
        <p className="red" role="alert">
          {refused}
        </p>
      )}
      <button type="button" className="one-back" onClick={() => setAsked(false)}>
        BACK
      </button>
    </Panel>
  );
}
