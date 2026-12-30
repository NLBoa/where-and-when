/** A TextBox that suggests names while typing. Typing always works, with or without suggestions. */
import { useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { demoName } from '../live.ts';
import { TextBox } from './index.tsx';
import './suggest.css';

export type Kind = 'country' | 'state' | 'city';

export interface Question {
  kind: Kind;
  text: string;
  within?: string;
}

type Get = (q: Question, signal: AbortSignal) => Promise<string[]>;

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const starts = (name: string, text: string) => ` ${plain(name)}`.includes(` ${plain(text)}`);

export function suggestUrl({ kind, text, within }: Question) {
  const query = new URLSearchParams({ kind, q: text.trim() });
  if (kind === 'city' && within?.trim()) query.set('within', within.trim());
  return `/api/suggest?${query}`;
}

/** At most 4, and none when the only one is already typed. */
export function shown(names: string[], text: string) {
  const list = [...new Set(names)].slice(0, 4);
  return !text.trim() || (list.length === 1 && plain(list[0]!) === plain(text)) ? [] : list;
}

/** The names that still fit after another letter, shown until the new answer is in. */
export const stillFit = (names: string[], text: string) => names.filter((n) => starts(n, text));
/** Moves the highlight. -1 is none, and comes between the last and the first. */
export const move = (at: number, step: 1 | -1, count: number) => ((at + 1 + step + count + 1) % (count + 1)) - 1;

const getNames: Get = async (q, signal) => {
  if (demoName()) return demoNames(q);
  const res = await fetch(suggestUrl(q), { signal });
  const names = res.ok ? ((await res.json()) as { names?: unknown }).names : null;
  return Array.isArray(names) ? names.filter((n) => typeof n === 'string') : [];
};

/** Waits for a pause in typing and only ever shows the answer to the last question. */
export function asker(show: (names: string[]) => void, get: Get = getNames, wait = 120) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: AbortController | undefined;
  const stop = () => {
    clearTimeout(timer);
    last?.abort();
  };
  const ask = (q: Question) => {
    stop();
    if (!q.text.trim()) return show([]);
    timer = setTimeout(async () => {
      const { signal } = (last = new AbortController());
      const names = await get(q, signal).catch(() => []);
      if (!signal.aborted) show(names);
    }, wait);
  };
  return { ask, stop };
}

type Props = Omit<ComponentProps<typeof TextBox>, 'value' | 'onChange'> & {
  kind: Kind;
  within?: string;
  value: string;
  onText(text: string): void;
};

export function SuggestBox({ kind, within, value, onText, ...box }: Props) {
  const id = useId();
  const [names, setNames] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const [asking] = useState(() =>
    asker((found) => {
      setNames(found);
      setAt(-1);
    }),
  );
  const input = useRef<HTMLDivElement>(null);
  const locked = box.state === 'solved' || !!box.disabled || !!box.readOnly;
  const list = open && !locked ? shown(names, value) : [];

  useEffect(() => {
    if (open && !locked) asking.ask({ kind, text: value, within });
    return asking.stop;
  }, [asking, open, locked, kind, value, within]);

  const type = (text: string) => {
    setNames(stillFit(names, text));
    setAt(-1);
    setOpen(true);
    onText(text);
  };
  const pick = (name: string) => {
    setNames([]);
    setAt(-1);
    setOpen(false);
    onText(name);
    input.current?.querySelector('input')?.focus({ preventScroll: true });
  };
  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || locked) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) setAt(move(at, e.key === 'ArrowDown' ? 1 : -1, list.length));
      else setOpen(true);
    } else if (e.key === 'Enter' && list[at]) {
      e.preventDefault();
      pick(list[at]);
    } else if (e.key === 'Escape' && list.length) {
      e.preventDefault();
      setOpen(false);
      setAt(-1);
    }
  };
  return (
    <div className="suggest" ref={input}>
      <TextBox
        autoCapitalize="words"
        enterKeyHint="send"
        maxLength={80}
        {...box}
        value={value}
        onChange={(e) => type(e.target.value)}
        onKeyDown={key}
        onBlur={() => {
          setOpen(false);
          setAt(-1);
        }}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={list.length > 0}
        aria-controls={list.length ? id : undefined}
        aria-activedescendant={list[at] ? `${id}-${at}` : undefined}
      />
      {/* Holding back mousedown keeps the focus in the box, so the list is still there when the tap lands. */}
      {list.length > 0 && (
        <ul id={id} role="listbox" aria-label={`${box.label} suggestions`} onMouseDown={(e) => e.preventDefault()}>
          {list.map((name, i) => (
            <li key={name} id={`${id}-${i}`} role="option" aria-selected={i === at} onClick={() => pick(name)}>
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- For ?demo= only, where there is no server to ask ----------

const COUNTRIES =
  'Argentina,Australia,Austria,Belgium,Brazil,Canada,Chile,China,Costa Rica,Croatia,Denmark,Egypt,Finland,France,Germany,Greece,Iceland,India,Indonesia,Ireland,Israel,Italy,Japan,Kenya,Mexico,Morocco,Netherlands,New Zealand,Norway,Peru,Poland,Portugal,South Africa,South Korea,Spain,Sweden,Switzerland,Thailand,Turkey,United Kingdom,United States,Vietnam'.split(
    ',',
  );

const STATES =
  'Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming'.split(
    ',',
  );

const CITIES: Record<string, string[]> = {
  Italy: [
    'Rome',
    'Milan',
    'Naples',
    'Turin',
    'Florence',
    'Venice',
    'Verona',
    'Bologna',
    'Tivoli',
    'Ravenna',
    'Rimini',
    'Rovigo',
    'Rovereto',
    'San Remo',
  ],
  France: ['Paris', 'Lyon', 'Marseille', 'Nice', 'Bordeaux', 'Rouen', 'Toulouse'],
  'United Kingdom': ['London', 'Edinburgh', 'Bath', 'York', 'Llanfairpwllgwyngyll'],
  'New York': ['New York City', 'Buffalo', 'Rochester', 'Rome', 'Albany', 'Lake Placid', 'Lake George', 'Saranac Lake'],
  California: ['Los Angeles', 'San Francisco', 'San Diego', 'San Jose', 'Sacramento', 'Santa Barbara'],
};

export function demoNames({ kind, text, within }: Question) {
  const inside = Object.keys(CITIES).find((place) => within && plain(place) === plain(within));
  const all =
    kind === 'country'
      ? COUNTRIES
      : kind === 'state'
        ? STATES
        : inside
          ? CITIES[inside]!
          : [...new Set(Object.values(CITIES).flat())];
  return stillFit(all, text).sort(
    (a, b) => Number(plain(b).startsWith(plain(text))) - Number(plain(a).startsWith(plain(text))),
  );
}
