/** From a new game to the owner's own photos, on one page: a password, Immich's address and a key, then how far the photos are. */
import { useCallback, useEffect, useState } from 'react';
import type { LibraryStatus } from '../../../shared/types.ts';
import '../host/host.css';
import { asProblem, httpApi, type LibraryApi } from '../library/api.ts';
import { sampleApi } from '../library/sample.ts';
import { demoName } from '../live.ts';
import { BackHome } from '../phone/Back.tsx';
import '../phone/phone.css';
import '../phone/wide.css';
import { Connected, LibraryLink } from './Connected.tsx';
import { ConnectForm, type PasswordBox } from './ConnectForm.tsx';
import './setup.css';

/** How often the page asks how far the photos are. */
const LOOK_AGAIN_MS = 2000;

type Step =
  | { at: 'loading' }
  | { at: 'form'; password: PasswordBox }
  /** Connected, but this browser hasn't signed in, so it learns nothing more. */
  | { at: 'closed' }
  | { at: 'connected'; status: LibraryStatus };

export function SetupPage() {
  const [api] = useState<LibraryApi>(() => {
    const demo = demoName();
    return demo ? sampleApi(demo) : httpApi;
  });
  const { step, setStep, problem } = useStep(api);

  return (
    <main className="phone host setup">
      <div className="leave-row">
        <BackHome />
        <div className="kicker">Set up</div>
      </div>
      {step.at === 'loading' && !problem && <h1>Looking…</h1>}
      {step.at === 'form' && (
        <ConnectForm
          api={api}
          password={step.password}
          onSignedIn={() => setStep({ at: 'form', password: 'none' })}
          onConnected={(status) => setStep({ at: 'connected', status })}
        />
      )}
      {step.at === 'closed' && <Closed />}
      {step.at === 'connected' && <Connected status={step.status} />}
      {problem && (
        <div className="say red" role="alert">
          {problem}
        </div>
      )}
    </main>
  );
}

/** Which step this browser is at, kept up to date while there is something to wait for. */
function useStep(api: LibraryApi) {
  const [step, setStep] = useState<Step>({ at: 'loading' });
  const [problem, setProblem] = useState<string | null>(null);

  const look = useCallback(async () => {
    try {
      setStep(await findStep(api));
      setProblem(null);
    } catch (e) {
      setProblem(asProblem(e).message);
    }
  }, [api]);
  useEffect(() => {
    void look();
  }, [look]);

  // Photos keep coming in, and a game that didn't answer may do so again. The form is left alone while someone types in it.
  const watching = step.at === 'connected' || (step.at === 'loading' && problem !== null);
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => void look(), LOOK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [watching, look]);

  return { step, setStep, problem };
}

/** Where this browser stands. Throws only if the game doesn't answer. */
async function findStep(api: LibraryApi): Promise<Step> {
  const { password, connected } = await api.setup();
  if (!password) return { at: 'form', password: 'choose' };
  try {
    const status = await api.status();
    return connected ? { at: 'connected', status } : { at: 'form', password: 'none' };
  } catch (e) {
    if (asProblem(e).kind !== 'sign-in') throw e;
    return connected ? { at: 'closed' } : { at: 'form', password: 'sign-in' };
  }
}

function Closed() {
  return (
    <>
      <h1>Already set up</h1>
      <div className="say">
        This game has its own photos. To change them, open the photo library with the game’s password.
      </div>
      <div className="foot">
        <LibraryLink />
      </div>
    </>
  );
}
