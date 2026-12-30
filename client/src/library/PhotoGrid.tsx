/** The library page's photos, with what was decided about each. */
import { useRef, useState, type RefObject } from 'react';
import type { LibraryPhoto, LibraryStatus, PhotoGroup } from '../../../shared/types.ts';
import { BigButton, points } from '../ui/index.tsx';
import type { Decision, LibraryApi } from './api.ts';
import { backTo, DONE, GROUPS, type GroupInfo } from './groups.ts';
import { useGroup, type GroupProps } from './useGroup.ts';

interface Props {
  api: LibraryApi;
  counts: LibraryStatus['counts'];
  onChange(): Promise<void>;
  onSignedOut(): Promise<void>;
}

export function PhotoGrid({ api, counts, onChange, onSignedOut }: Props) {
  const [group, setGroup] = useState<PhotoGroup>('needs-person');
  // Kept here so a decision that fails after switching tabs still shows.
  const [undecided, setUndecided] = useState<string | null>(null);
  const info = GROUPS.find((g) => g.id === group)!;
  return (
    <>
      <div className="library-tabs" role="group" aria-label="Photo groups">
        {GROUPS.map((g) => (
          <button key={g.id} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>
            {g.name} <span className="ice">{points(counts[g.id])}</span>
          </button>
        ))}
      </div>
      <p className="muted">{info.about}</p>
      {undecided && (
        <p className="red" role="alert">
          {undecided}
        </p>
      )}
      <Group
        key={group}
        info={info}
        api={api}
        group={group}
        count={counts[group]}
        onChange={onChange}
        onSignedOut={onSignedOut}
        onUndecided={setUndecided}
      />
    </>
  );
}

function Group({ info, ...props }: GroupProps & { info: GroupInfo }) {
  const { api, group } = props;
  const { photos, waiting, loading, saving, error, last, more, load, decide, undo } = useGroup(props);
  const [enlarged, setEnlarged] = useState<LibraryPhoto | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      {error && (
        <p className="red" role="alert">
          {error}{' '}
          {photos.length === 0 && (
            <button type="button" className="library-link" onClick={() => void load(0)}>
              Try again
            </button>
          )}
        </p>
      )}
      {photos.length === 0 && !error && <p className="muted">{waiting ? 'Loading photos…' : info.empty}</p>}
      <div className="library-grid">
        {photos.map((photo) => (
          <PhotoCard
            key={photo.id}
            photo={photo}
            picture={api.picture(photo.id)}
            buttons={info.buttons}
            busy={saving.has(photo.id)}
            onEnlarge={() => {
              setEnlarged(photo);
              dialog.current?.showModal();
            }}
            onDecide={(decision, pressed) => void decide(photo, decision, focusMover(pressed))}
          />
        ))}
      </div>
      {photos.length > 0 && more && (
        <BigButton
          quiet
          className="library-more"
          disabled={loading || saving.size > 0}
          onClick={() => void load(photos.length)}
        >
          {loading ? 'LOADING…' : 'SHOW MORE'}
        </BigButton>
      )}
      {last && (
        <div className="library-undo" role="status">
          {DONE[last.decision]}: {last.photo.place}
          <button type="button" className="library-link" onClick={() => void undo()}>
            {backTo(group) === group ? 'Undo' : 'Move to Needs a person'}
          </button>
        </div>
      )}
      <Enlarged dialog={dialog} picture={enlarged && api.picture(enlarged.id)} onClose={() => setEnlarged(null)} />
    </>
  );
}

interface CardProps {
  photo: LibraryPhoto;
  picture: string;
  buttons: [Decision, string][];
  busy: boolean;
  onEnlarge(): void;
  onDecide(decision: Decision, pressed: HTMLElement): void;
}

function PhotoCard({ photo, picture, buttons, busy, onEnlarge, onDecide }: CardProps) {
  const { place, date, reason } = photo;
  return (
    <figure>
      <button type="button" className="wood" aria-label={`Enlarge ${place}, ${date}`} onClick={onEnlarge}>
        <img src={picture} alt="" loading="lazy" />
      </button>
      <figcaption>
        {place}
        <br />
        {date}
        {reason && <span className="muted">{reason}</span>}
      </figcaption>
      <div className="library-row">
        {buttons.map(([decision, name]) => (
          <BigButton
            key={decision}
            quiet={decision !== 'approved'}
            disabled={busy}
            aria-label={`${name}: ${place}, ${date}`}
            onClick={(e) => onDecide(decision, e.currentTarget)}
          >
            {name}
          </BigButton>
        ))}
      </div>
    </figure>
  );
}

const buttonsIn = (card?: Element | null) => [...(card?.querySelectorAll<HTMLElement>('.library-row button') ?? [])];

/**
 * A decided photo leaves with the button that was pressed, so the keyboard moves on to the same button of the next photo.
 * That photo is looked up right away. The focus only moves if nobody has moved it elsewhere in the meantime.
 */
function focusMover(pressed: HTMLElement): () => void {
  const card = pressed.closest('figure');
  const next = buttonsIn(card?.nextElementSibling ?? card?.previousElementSibling)[buttonsIn(card).indexOf(pressed)];
  return () => {
    const { activeElement, body } = document;
    if (activeElement === body || card?.contains(activeElement)) next?.focus();
  };
}

interface EnlargedProps {
  dialog: RefObject<HTMLDialogElement | null>;
  picture: string | null;
  onClose(): void;
}

/** One photo over the whole page. It is always there, so whoever opens it can call `showModal`. */
const Enlarged = ({ dialog, picture, onClose }: EnlargedProps) => (
  <dialog ref={dialog} className="library-dialog" aria-label="The photo, enlarged" onClose={onClose}>
    {picture && (
      <button type="button" className="enlarged" aria-label="Close the photo" onClick={() => dialog.current?.close()}>
        <img src={picture} alt="" />
      </button>
    )}
  </dialog>
);
