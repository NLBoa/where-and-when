import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { NEEDED_PERMISSIONS } from '../../../shared/immich.ts';
import type { LibraryStatus } from '../../../shared/types.ts';
import { demoName } from '../live.ts';
import { BackHome } from '../phone/Back.tsx';
import { BigButton, Panel, points, TextBox, TimerBar } from '../ui/index.tsx';
import { asProblem, httpApi, type LibraryApi, type LibraryProblem } from './api.ts';
import { PhotoGrid } from './PhotoGrid.tsx';
import { sampleApi } from './sample.ts';
import './library.css';

export function LibraryPage() {
  const [api] = useState<LibraryApi>(() => { const demo = demoName(); return demo ? sampleApi(demo) : httpApi; });
  const [status, setStatus] = useState<LibraryStatus | null>(null);
  const [problem, setProblem] = useState<LibraryProblem | null>(null);
  const asked = useRef(0);
  const shown = useRef(0);

  /** An answer older than the one on screen is dropped, so a slow one can't bring back old numbers. */
  const refresh = useCallback(async () => {
    const mine = ++asked.current;
    const newer = () => mine > shown.current && !!(shown.current = mine);
    try {
      const next = await api.status();
      if (newer()) { setStatus(next); setProblem(null); }
    } catch (e) { if (newer()) setProblem(asProblem(e)); }
  }, [api]);

  const signedOut = problem?.kind === 'sign-in';
  const every = status?.sorting.state === 'running' ? 2000 : 10_000;
  useEffect(() => { void refresh(); }, [refresh]);
  // A new game has no password to sign in with. The setup page is where its owner chooses one.
  useEffect(() => { api.setup().then((s) => { if (!s.password) location.replace('/setup'); }, () => { /* refresh() says what is wrong */ }); }, [api]);
  useEffect(() => {
    if (signedOut) return;
    const t = setInterval(() => void refresh(), every);
    return () => clearInterval(t);
  }, [refresh, every, signedOut]);

  return (
    <main className="library">
      <div className="library-back">
        <BackHome />
      </div>
      <h1>Photo library</h1>
      {signedOut ? <SignIn api={api} onDone={refresh} /> : <>
        {problem && <p className="red" role="alert">{problem.message}</p>}
        {!status && !problem && <p className="muted">Loading…</p>}
        {status && <>
          <Connection api={api} status={status} onChange={refresh} />
          <Sorting api={api} status={status} onChange={refresh} />
          <PhotoGrid key={`${status.source} ${status.address}`} api={api} counts={status.counts} onChange={refresh} onSignedOut={refresh} />
        </>}
      </>}
    </main>
  );
}

function SignIn({ api, onDone }: { api: LibraryApi; onDone(): Promise<void> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await api.signIn(password); await onDone(); } catch (x) { setError(asProblem(x).message); }
    setBusy(false);
  };
  return (
    <Panel label="Sign in" title="Library password">
      <form className="library-connect one" onSubmit={submit}>
        <TextBox label="Password" type="password" autoComplete="current-password" autoFocus value={password} error={error} onChange={(e) => setPassword(e.target.value)} />
        <BigButton type="submit" disabled={busy || !password}>SIGN IN</BigButton>
      </form>
    </Panel>
  );
}

const TITLES = { connected: 'Connected', 'not-connected': 'Not connected', offline: 'Immich is offline', 'bad-key': 'The key stopped working' };

function Connection({ api, status: s, onChange }: { api: LibraryApi; status: LibraryStatus; onChange(): Promise<void> }) {
  const [url, setUrl] = useState(s.address ?? '');
  const [key, setKey] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LibraryProblem | null>(null);
  const settled = s.connection === 'connected' || s.connection === 'offline';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setProblem(null);
    try { await api.connect(url.trim(), key.trim()); setKey(''); setEditing(false); await onChange(); } catch (x) { setProblem(asProblem(x)); }
    setBusy(false);
  };
  const cancel = () => { setEditing(false); setKey(''); setUrl(s.address ?? ''); setProblem(null); };
  return (
    <Panel label="Immich" title={<span className={s.connection === 'connected' ? 'green' : s.connection === 'not-connected' ? '' : 'gold'}>{TITLES[s.connection]}</span>}>
      {s.message && <p>{s.message}</p>}
      {settled && <div className="library-line"><span className="ice library-address">{s.address}{s.version && <span className="muted"> · version {s.version}</span>}</span>{!editing && <BigButton quiet onClick={() => { setUrl(s.address ?? ''); setEditing(true); }}>CHANGE</BigButton>}</div>}
      {(!settled || editing) && <>
        <form className="library-connect" onSubmit={submit}>
          <TextBox label="Address" inputMode="url" placeholder="http://192.168.1.20:2283" value={url} error={problem?.kind === 'url' ? problem.message : null} onChange={(e) => setUrl(e.target.value)} />
          <TextBox label="View-only API key" type="password" autoComplete="new-password" value={key} error={problem?.kind === 'key' ? problem.message : null} onChange={(e) => setKey(e.target.value)} />
          <BigButton type="submit" disabled={busy || !url.trim() || !key.trim()}>{busy ? 'TRYING…' : 'CONNECT'}</BigButton>
        </form>
        {problem && problem.kind !== 'url' && problem.kind !== 'key' && <p className="red" role="alert">{problem.message}</p>}
        {problem?.hints.map((h) => <p key={h} className="muted">{h}</p>)}
        <p className="muted">The key needs these permissions: {NEEDED_PERMISSIONS.slice(0, -1).join(', ')} and {NEEDED_PERMISSIONS.at(-1)}. It stays on the computer the game runs on.</p>
        {editing && <button type="button" className="library-link" disabled={busy} onClick={cancel}>Cancel</button>}
      </>}
      {s.source === 'sample' && <p className="muted">The photos below are samples until Immich is connected.</p>}
    </Panel>
  );
}

function Sorting({ api, status: s, onChange }: { api: LibraryApi; status: LibraryStatus; onChange(): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { state, checked, total } = s.sorting;
  const running = state === 'running';
  const press = async () => {
    setBusy(true); setError(null);
    try { await api.sorting(running ? 'pause' : 'start'); } catch (x) { setError(asProblem(x).message); }
    await onChange();
    setBusy(false);
  };
  const title = { idle: 'Not started', running: 'Checking photos', paused: 'Paused', done: 'All checked' }[state];
  const missing = [s.tools.vision === false && 'Apple Vision', !s.tools.clip && 'CLIP'].filter(Boolean).join(' and ');
  return (
    <Panel label="Sorting" title={title}>
      <div className="library-line">
        <TimerBar share={total ? checked / total : 0} label="Photos checked" />
        <span>{points(checked)} of {points(total)} checked</span>
        <BigButton quiet={running || state === 'done'} disabled={busy || (!running && s.connection !== 'connected')} onClick={press}>{running ? 'PAUSE' : state === 'paused' ? 'RESUME' : state === 'done' ? 'CHECK AGAIN' : 'START'}</BigButton>
      </div>
      {error && <p className="red" role="alert">{error}</p>}
      {s.found && <p className="muted">{points(s.found.withPlaceAndDate)} of {points(s.found.all)} photos have both a place and a date. Only those can be played.</p>}
      {missing && <p className="gold">{missing} isn’t available on the computer the game runs on, so sorting may be less careful.</p>}
    </Panel>
  );
}
