/** The shared components. Scene, bears and cubs are in ./scene.tsx. */
import { useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { HAT_IDS, HATS } from '../../../shared/rules.ts';
import type { HatId, PartView, PhotoView } from '../../../shared/types.ts';
import './ui.css';

export function Panel({
  label,
  title,
  className = '',
  children,
  style,
}: {
  label?: string;
  title?: ReactNode;
  className?: string;
  children?: ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`panel ${className}`} style={style}>
      {label && <div className="label">{label}</div>}
      {title && <div className="title">{title}</div>}
      {children}
    </div>
  );
}

/** Whole seconds and the share left until `endsAt` (already on this device's clock). */
export function useCountdown(endsAt: number | null, seconds: number) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (endsAt === null) return;
    const t = setInterval(() => tick(Date.now()), 200);
    return () => clearInterval(t);
  }, [endsAt]);
  const left = endsAt === null ? 0 : Math.max(0, Math.min(seconds, (endsAt - now) / 1000));
  return { left: Math.ceil(left), share: seconds ? left / seconds : 0 };
}

/** `share` runs from 0 to 1. Gold for the last 5 seconds. */
export function TimerBar({ share, ending = false, label }: { share: number; ending?: boolean; label?: string }) {
  return (
    <div
      className={`bar ${ending ? 'ending' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(share * 100)}
    >
      <div style={{ width: `${share * 100}%` }} />
    </div>
  );
}

/** Solved boxes carry a lock. A close one says it is still open, because an exact answer takes it. `note` replaces the usual small line, e.g. "Ana +100" on the answer screen. The box holds 18 characters, so "by" goes when a name is long. */
export function PartBox({ part, byName, note }: { part: PartView; byName?: string; note?: string }) {
  // A hint takes the place of the question mark. A close box keeps its guess there, so the hint goes below and the points next to the name.
  const hint = part.state === 'solved' ? null : part.hint;
  const open = part.state === 'open' && !!hint;
  const usual = () => {
    if (open) return `hint · worth ${part.worth}`;
    if (hint) return hint;
    if (part.state === 'solved')
      return byName ? `solved${byName.length > 7 ? ':' : ' by'} ${byName}` : 'came with city';
    if (part.state === 'close') return part.stealable ? `close! steal ${part.stealable}` : 'close, try again';
    return `worth ${part.worth}`;
  };
  // Four boxes share the dock, so "Switzerland" needs smaller letters. The answer screen makes room with wider boxes instead.
  const chars = part.value?.length ?? 0;
  const small = note === undefined && chars > 10 ? Math.max(24, Math.floor(171 / (chars * 0.4))) : undefined;
  if (open)
    return (
      <div className="part open">
        {part.label}
        <b className="hint">{hint}</b>
        <i>{usual()}</i>
      </div>
    );
  return (
    <div className={`part ${part.state}`}>
      {part.label}
      {part.state === 'close' && (hint && part.stealable ? <small> · STEAL {part.stealable}</small> : ' · OPEN')}
      <b style={small ? { fontSize: small, lineHeight: '40px' } : undefined}>{part.value ?? '?'}</b>
      <i>{note ?? usual()}</i>
    </div>
  );
}

export function BigButton({ quiet, ...rest }: { quiet?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...rest} className={`big ${quiet ? 'quiet' : ''} ${rest.className ?? ''}`} />;
}

/** `who` got a solved box, or how it was solved. `hint` helps with an open one and takes the same spot. */
type FieldLook = {
  label: string;
  who?: string;
  hint?: string;
  state?: 'solved' | 'close';
  note?: ReactNode;
  error?: string | null;
};

const Label = ({ label, who, hint }: FieldLook) => (
  <span className="field-label">
    {label}
    {(who || hint) && <i className={who ? '' : 'hint'}>{who || hint}</i>}
  </span>
);

export function TextBox({
  label,
  who,
  hint,
  state,
  note,
  error,
  ...input
}: FieldLook & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <label className={`field ${state ?? ''} ${error ? 'error' : ''}`}>
      <Label label={label} who={who} hint={hint} />
      <span className="box">
        <input
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? id : undefined}
          {...input}
          readOnly={state === 'solved' || input.readOnly}
        />
        {note && <em>{note}</em>}
      </span>
      {error && (
        <span className="below" id={id} role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

/** A box to pick from a list. It looks like a TextBox. */
export function Picker({
  label,
  who,
  hint,
  state,
  note,
  value,
  options,
  onPick,
}: FieldLook & { value: string; options: { value: string; name: string }[]; onPick(value: string): void }) {
  return (
    <label className={`field ${state ?? ''}`}>
      <Label label={label} who={who} hint={hint} />
      <span className="box">
        <select value={value} disabled={state === 'solved'} onChange={(e) => onPick(e.target.value)}>
          <option value="">{note ? '?' : 'pick'}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.name}
            </option>
          ))}
        </select>
        {state !== 'solved' && <em aria-hidden={!note}>{note ?? '▼'}</em>}
      </span>
    </label>
  );
}

/** All the hats, with the taken ones faded. */
export function HatPicker({ value, taken, onPick }: { value: HatId | null; taken: HatId[]; onPick(hat: HatId): void }) {
  return (
    <div className="hats" role="radiogroup" aria-label="Your hat">
      {HAT_IDS.map((h) => (
        <button
          key={h}
          type="button"
          role="radio"
          aria-checked={h === value}
          aria-label={taken.includes(h) ? `${h}, taken` : h}
          disabled={taken.includes(h)}
          style={{ background: HATS[h] }}
          onClick={() => onPick(h)}
        />
      ))}
    </div>
  );
}

/** The phone's wooden frame. The whole photo always shows. */
export function PhotoFrame({
  photo,
  height,
  enlarge = false,
  alt = 'The photo to guess',
}: {
  photo: PhotoView;
  height: number | string;
  enlarge?: boolean;
  alt?: string;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [photo.id]);
  const img = <img src={photo.url} alt={alt} draggable={false} />;
  // The shape is for wide windows, where the frame follows the photo.
  const style = { height, '--shape': photo.width / photo.height } as React.CSSProperties;
  if (!enlarge)
    return (
      <div className="wood" style={style}>
        {img}
      </div>
    );
  return (
    <>
      <button type="button" className="wood" style={style} onClick={() => setOpen(true)}>
        {img}
        <span className="tag">tap to enlarge</span>
      </button>
      {open && (
        <button type="button" className="enlarged" aria-label="Close the photo" onClick={() => setOpen(false)}>
          {img}
        </button>
      )}
    </>
  );
}

/** `src` is the face Immich found. If it can't be shown, the person's initial is. */
export function FaceTile({
  name,
  src,
  picked,
  onToggle,
}: {
  name: string;
  src: string;
  picked: boolean;
  onToggle(): void;
}) {
  const [seen, setSeen] = useState<{ src: string; ok: boolean } | null>(null);
  const state = seen?.src !== src ? 'loading' : seen.ok ? 'loaded' : 'failed';
  return (
    <button type="button" className={`face ${state}`} aria-pressed={picked} onClick={onToggle}>
      <span className="pic">
        {state === 'failed' ? (
          <span aria-hidden="true">{[...name.trim()][0]?.toUpperCase()}</span>
        ) : (
          <img
            loading="lazy"
            decoding="async"
            src={src}
            alt=""
            draggable={false}
            onLoad={() => setSeen({ src, ok: true })}
            onError={() => setSeen({ src, ok: false })}
          />
        )}
      </span>
      <span className="name">{name}</span>
    </button>
  );
}

/** One of a few choices, such as how many points to play to. */
export function OptionCard({
  title,
  note,
  picked,
  onPick,
}: {
  title: string;
  note: string;
  picked: boolean;
  onPick(): void;
}) {
  return (
    <button type="button" role="radio" className="option" aria-checked={picked} onClick={onPick}>
      {title}
      <small>{note}</small>
    </button>
  );
}

/** 1,250 */
export const points = (n: number) => n.toLocaleString('en-US');
