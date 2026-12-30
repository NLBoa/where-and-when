/** What the setup page says, worked out apart from the page so tests can read it. */
import type { LibraryStatus } from '../../../shared/types.ts';

/** Immich's page for making keys, or null until the address makes sense. A bare address such as nas:2283 counts too. */
export function keysPage(address: string): string | null {
  const typed = address.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(typed) ? typed : `http://${typed}`);
    return url.hostname ? `${url.origin}/user-settings` : null;
  } catch {
    return null;
  }
}

export interface Progress {
  title: string;
  /** What is happening now, or what the owner can do about it. */
  line: string;
  /** What the big button does. `wait`: nothing yet. */
  next: 'play' | 'library' | 'wait';
}

/** How far the owner's photos have come, once Immich is connected. */
export function progressOf({ connection, message, found, sorting, counts }: LibraryStatus): Progress {
  const playable = counts.ready + counts.approved;
  const photos = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'photo' : 'photos'}`;

  if (connection !== 'connected')
    return {
      title: 'Immich stopped answering',
      line: message ?? 'Look at the connection on the photo library page.',
      next: 'library',
    };
  if (playable)
    return {
      title: 'You’re ready to play',
      line: `${photos(playable)} ready.${sorting.state === 'running' ? ' More come in while you play.' : ''}`,
      next: 'play',
    };
  if (!found) return { title: 'Connected', line: 'Counting your photos…', next: 'wait' };
  if (sorting.state === 'running' || sorting.state === 'idle')
    return {
      title: 'Connected',
      line: 'Looking for good photos to play with. The first ones take a moment.',
      next: 'wait',
    };
  if (sorting.state === 'paused')
    return { title: 'Sorting is paused', line: 'Start it again on the photo library page.', next: 'library' };
  if (counts['needs-person'])
    return {
      title: 'Your photos need a look',
      line: `The game isn’t sure about ${photos(counts['needs-person'])}. Pick the ones you like on the photo library page.`,
      next: 'library',
    };
  if (!found.withPlaceAndDate)
    return {
      title: 'No photos to play with',
      line: `None of your ${photos(found.all)} has both a place and a date in Immich, and the game asks for both.`,
      next: 'library',
    };
  return {
    title: 'No good photos yet',
    line: 'See on the photo library page why the game holds them back.',
    next: 'library',
  };
}
