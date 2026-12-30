/** Copies the details of every photo from Immich into the game's own database. */
import type { ImmichAsset, ImmichClient } from '../immich/client.ts';
import { countryOf } from './places.ts';
import type { Store } from './store.ts';

/**
 * Names one version of a picture. The checksum is of the file, so it stays the same when somebody crops the photo in
 * Immich: then the tiny copy and the size say which edit it is. In an external library the checksum is of the path, so
 * there the file's time counts too.
 */
function versionOf(a: ImmichAsset): string {
  const file = a.libraryId ? `${a.checksum} ${a.fileModifiedAt ?? ''}` : a.checksum;
  return a.isEdited ? `${file} ${a.thumbhash ?? ''} ${a.width}x${a.height}` : file;
}

/**
 * Copies what the game needs to know about each photo, so playing never waits on Immich. Photos without a place or a
 * date are only counted.
 */
export async function copyDetails(client: ImmichClient, store: Store, over: () => boolean): Promise<void> {
  const people = new Map<string, { name: string; hidden: boolean }>();
  for await (const page of client.people())
    for (const p of page) if (p.name?.trim()) people.set(p.id, { name: p.name.trim(), hidden: p.isHidden });

  let all = 0;
  const photos: ImmichAsset[] = [];
  for await (const page of client.photos()) {
    if (over()) return;
    all += page.length;
    photos.push(
      ...page.filter(
        (a) =>
          a.exifInfo?.city &&
          a.exifInfo.country &&
          a.exifInfo.dateTimeOriginal &&
          Number.isFinite(Date.parse(a.localDateTime)),
      ),
    );
  }
  // Somebody hidden in Immich gets no tile, but still counts as somebody else in the photo.
  for (const a of photos)
    for (const p of a.people ?? [])
      if (p.name?.trim() && !people.has(p.id)) people.set(p.id, { name: p.name.trim(), hidden: p.isHidden });
  if (over()) return;

  // All in one step, so a copy that fails halfway changes nothing.
  store.transaction(() => {
    store.db.exec('DELETE FROM people; DELETE FROM photos; DELETE FROM photo_people;');
    const addPerson = store.db.prepare('INSERT INTO people (id, name, hidden) VALUES (?, ?, ?)');
    for (const [id, p] of people) addPerson.run(id, p.name, p.hidden ? 1 : 0);
    const addPhoto = store.db.prepare(
      'INSERT OR IGNORE INTO photos (id, version, city, state, country, country_code, lat, lon, taken, trusted, favorite, duplicate_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const addLink = store.db.prepare('INSERT OR IGNORE INTO photo_people (photo_id, person_id) VALUES (?, ?)');
    const thisYear = new Date().getFullYear();
    for (const a of photos) {
      const e = a.exifInfo!;
      const country = countryOf(e.country!);
      const year = Number(a.localDateTime.slice(0, 4));
      // Immich falls back to the date of the file. Only a camera's own date is sure.
      const trusted = !!e.model && year >= 1990 && year <= thisYear;
      addPhoto.run(
        a.id,
        versionOf(a),
        e.city!,
        e.state ?? null,
        country.name,
        country.code,
        e.latitude ?? null,
        e.longitude ?? null,
        a.localDateTime,
        trusted ? 1 : 0,
        a.isFavorite ? 1 : 0,
        a.duplicateId ?? null,
      );
      for (const p of a.people ?? []) if (people.has(p.id)) addLink.run(a.id, p.id);
    }
    store.setMeta('found', JSON.stringify({ all, withPlaceAndDate: photos.length }));
  });
}
