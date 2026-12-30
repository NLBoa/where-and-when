/** The groups a photo can be in: what the library page says about each, and what a person can decide there. */
import type { PhotoGroup } from '../../../shared/types.ts';
import type { Decision } from './api.ts';

export interface GroupInfo {
  id: PhotoGroup;
  name: string;
  about: string;
  /** Shown when the group has no photos. */
  empty: string;
  /** The buttons under each photo, from left to right. */
  buttons: [Decision, string][];
}

export const GROUPS: GroupInfo[] = [
  {
    id: 'needs-person',
    name: 'Needs a person',
    about: 'The AI wasn’t sure about these. Keep the good ones and toss the rest.',
    empty: 'Nothing is waiting for you.',
    buttons: [
      ['tossed', 'TOSS'],
      ['approved', 'KEEP'],
    ],
  },
  {
    id: 'ready',
    name: 'Ready',
    about: 'These look fine to the AI. Players check them in the lobby before they reach the TV.',
    empty: 'No photos are ready yet.',
    buttons: [
      ['tossed', 'TOSS'],
      ['approved', 'KEEP'],
    ],
  },
  {
    id: 'approved',
    name: 'Approved',
    about: 'A person kept these, so they can be on the TV.',
    empty: 'Nobody has approved a photo yet.',
    buttons: [
      ['tossed', 'TOSS'],
      ['held', 'HOLD BACK'],
    ],
  },
  {
    id: 'held',
    name: 'Held back',
    about: 'The AI or a person kept these out of games.',
    empty: 'No photos are held back.',
    buttons: [
      ['tossed', 'TOSS'],
      ['approved', 'KEEP'],
    ],
  },
  {
    id: 'tossed',
    name: 'Tossed',
    about: 'These never appear in a game. They are still in Immich.',
    empty: 'No photos have been tossed.',
    buttons: [['needs-person', 'BRING BACK']],
  },
];

/** What just happened to a photo, for the line that offers to undo it. */
export const DONE: Record<Decision, string> = {
  approved: 'Kept',
  held: 'Held back',
  tossed: 'Tossed',
  'needs-person': 'Moved to Needs a person',
};

/** Where Undo puts a photo back. Only the AI can call a photo "ready", so those go to a person instead. */
export const backTo = (group: PhotoGroup): Decision => (group === 'ready' ? 'needs-person' : group);
