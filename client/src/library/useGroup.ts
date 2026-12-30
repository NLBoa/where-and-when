/** The photos of one group: loading them page by page, deciding about them, and undoing the last decision. */
import { useEffect, useRef, useState } from 'react';
import type { LibraryPhoto, PhotoGroup } from '../../../shared/types.ts';
import { asProblem, type Decision, type LibraryApi } from './api.ts';
import { backTo } from './groups.ts';

const PAGE = 24;

export interface GroupProps {
  api: LibraryApi;
  group: PhotoGroup;
  /** How many photos the server says are in the group. */
  count: number;
  /** A photo moved, so the counts are out of date. */
  onChange(): Promise<void>;
  onSignedOut(): Promise<void>;
  /** A decision that didn't get through, or null once another one is made. */
  onUndecided(message: string | null): void;
}

const has = (photos: LibraryPhoto[], photo: LibraryPhoto) => photos.some((p) => p.id === photo.id);

/** Answers may arrive after someone switched to another group. */
function useAlive() {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}

export function useGroup({ api, group, count, onChange, onSignedOut, onUndecided }: GroupProps) {
  const [photos, setPhotos] = useState<LibraryPhoto[]>([]);
  /** Null until the first page is there. */
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  /** Ids of photos whose decision is on its way. */
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ photo: LibraryPhoto; decision: Decision } | null>(null);
  const alive = useAlive();

  const failed = (e: unknown, show: (message: string) => void) => {
    const problem = asProblem(e);
    if (problem.kind === 'sign-in') void onSignedOut();
    else show(problem.message);
  };
  const undecided = (e: unknown, photo: LibraryPhoto) =>
    failed(e, (message) => onUndecided(`${photo.place} wasn’t moved. ${message}`));

  const load = async (offset: number) => {
    setLoading(true);
    setError(null);
    try {
      let page = await api.photos(group, offset, PAGE);
      // Sorting can put new photos ahead of the ones shown. Then the next page holds nothing new, and the start does.
      if (offset > 0 && page.photos.every((p) => has(photos, p))) page = await api.photos(group, 0, PAGE);
      if (!alive.current) return;
      setTotal(page.total);
      setPhotos((now) => [...now, ...page.photos.filter((p) => !has(now, p))]);
    } catch (e) {
      if (alive.current) failed(e, setError);
    }
    if (alive.current) setLoading(false);
  };

  // The first page, and again when photos arrive in an empty group.
  const wanted = photos.length === 0 && (total === null || count > 0);
  useEffect(() => {
    if (wanted && saving.size === 0) void load(0);
  }, [wanted, count, saving.size]);

  /** `onMoved` is called once the photo has left the group, unless the group has left the page by then. */
  const decide = async (photo: LibraryPhoto, decision: Decision, onMoved: () => void) => {
    onUndecided(null);
    setSaving((now) => new Set(now).add(photo.id));
    try {
      await api.decide(photo.id, decision);
      if (alive.current) {
        setPhotos((now) => now.filter((p) => p.id !== photo.id));
        setTotal((now) => now && now - 1);
        setLast({ photo, decision });
        onMoved();
      }
    } catch (e) {
      undecided(e, photo);
    }
    await onChange();
    if (alive.current) setSaving((now) => new Set([...now].filter((id) => id !== photo.id)));
  };

  const undo = async () => {
    if (!last) return;
    const { photo } = last;
    setLast(null);
    onUndecided(null);
    try {
      await api.decide(photo.id, backTo(group));
      // From "ready" it went to another group, so there is nothing to bring back here.
      if (alive.current && backTo(group) === group) {
        setPhotos((now) => [photo, ...now]);
        setTotal((now) => (now ?? 0) + 1);
      }
    } catch (e) {
      undecided(e, photo);
    }
    await onChange();
  };

  return {
    photos,
    /** True until it is known whether the group is empty. */
    waiting: loading || total === null,
    loading,
    saving,
    error,
    last,
    /** The server has photos that aren't shown yet. */
    more: Math.max(total ?? 0, count) > photos.length,
    load,
    decide,
    undo,
  };
}
