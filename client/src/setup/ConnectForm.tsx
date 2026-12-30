/** The setup page's form: a password for the library, Immich's address, and a key that may only look. */
import { useState, type FormEvent } from 'react';
import { DOWNLOAD_PERMISSION, NEEDED_PERMISSIONS } from '../../../shared/immich.ts';
import type { LibraryStatus } from '../../../shared/types.ts';
import { asProblem, type LibraryApi, type LibraryProblem } from '../library/api.ts';
import { BigButton, TextBox } from '../ui/index.tsx';
import { keysPage } from './words.ts';

/** What the password box is for. `none`: this browser is signed in already. */
export type PasswordBox = 'choose' | 'sign-in' | 'none';

interface Props {
  api: LibraryApi;
  password: PasswordBox;
  /** The password is settled, even if connecting then fails. */
  onSignedIn(): void;
  onConnected(status: LibraryStatus): void;
}

export function ConnectForm(props: Props) {
  const box = props.password;
  const [password, setPassword] = useState('');
  const [address, setAddress] = useState('');
  const [key, setKey] = useState('');
  const { busy, problem, connect } = useConnect(props);
  const filled = (box === 'none' || password.trim()) && address.trim() && key.trim();

  /** What is wrong with one box. */
  const errorAt = (...kinds: LibraryProblem['kind'][]) =>
    problem && kinds.includes(problem.kind) ? problem.message : null;
  const passwordError = box === 'none' ? null : errorAt('password', 'sign-in');
  const inBox = passwordError ?? errorAt('url', 'key');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void connect(password, address.trim(), key.trim());
  };

  return (
    <form className="setup-form" onSubmit={submit}>
      <h1>Play with your own photos</h1>
      {box !== 'none' && <Password box={box} value={password} error={passwordError} onChange={setPassword} />}
      <TextBox
        label="Immich address"
        inputMode="url"
        autoCapitalize="none"
        placeholder="http://192.168.1.20:2283"
        value={address}
        error={errorAt('url')}
        onChange={(e) => setAddress(e.target.value)}
      />
      <TextBox
        label="Immich API key"
        type="password"
        autoComplete="off"
        value={key}
        error={errorAt('key')}
        onChange={(e) => setKey(e.target.value)}
      />
      {problem && !inBox && (
        <p className="red" role="alert">
          {problem.message}
        </p>
      )}
      {problem?.hints.map((hint) => (
        <p key={hint} className="gold">
          {hint}
        </p>
      ))}
      <KeyHelp address={address} />
      <div className="foot">
        <BigButton type="submit" disabled={busy || !filled}>
          {busy ? 'TRYING…' : 'CONNECT'}
        </BigButton>
      </div>
      <p>
        Or <a href="/">try it with sample photos</a> first.
      </p>
    </form>
  );
}

/** Settles the password first and then connects, so a mistake in the address doesn't cost the password too. */
function useConnect({ api, password: box, onSignedIn, onConnected }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<LibraryProblem | null>(null);

  const connect = async (password: string, address: string, key: string) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      if (box !== 'none') {
        await (box === 'choose' ? api.choosePassword(password) : api.signIn(password));
        onSignedIn();
      }
      // Once connected, the page puts something else in place of this form, so it stays busy until then.
      onConnected(await api.connect(address, key));
    } catch (e) {
      setProblem(asProblem(e));
      setBusy(false);
    }
  };
  return { busy, problem, connect };
}

interface PasswordProps {
  box: Exclude<PasswordBox, 'none'>;
  value: string;
  error: string | null;
  onChange(typed: string): void;
}

function Password({ box, value, error, onChange }: PasswordProps) {
  const choosing = box === 'choose';
  return (
    <>
      <TextBox
        label={choosing ? 'Choose a password' : 'The game’s password'}
        type="password"
        // Tells a password manager whether to make one up or to fill in the one it knows.
        autoComplete={choosing ? 'new-password' : 'current-password'}
        value={value}
        error={error}
        onChange={(e) => onChange(e.target.value)}
      />
      {choosing && <p>For the photo library. Players don’t need it.</p>}
    </>
  );
}

/** How to make the key. Immich has no link that ticks the permissions, so they are listed to be ticked by hand. */
function KeyHelp({ address }: { address: string }) {
  const page = keysPage(address);
  return (
    <div className="key-help">
      <p>
        Make the key in Immich, under{' '}
        {page ? (
          <a href={page} target="_blank" rel="noreferrer">
            Account Settings
          </a>
        ) : (
          'Account Settings'
        )}
        , API Keys. Tick only these, so it can look but change nothing:
      </p>
      <ul>
        {NEEDED_PERMISSIONS.map((p) => (
          <li key={p}>{p}</li>
        ))}
        <li className="extra">
          {DOWNLOAD_PERMISSION}
          <small>lets players save photos</small>
        </li>
      </ul>
    </div>
  );
}
