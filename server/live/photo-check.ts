/** The photo check in the lobby: who looks at which photo. Players only ever see random ids. */
import { randomUUID } from 'node:crypto';
import { RULES } from '../../shared/rules.ts';
import type { PhotoFilter, PhotoView, PlayerView } from '../../shared/types.ts';
import type { Library } from '../contracts.ts';

interface Dealt {
  viewId: string;
  libraryId: string;
  width: number;
  height: number;
  loaded: boolean;
}
interface Stack {
  open: Dealt[];
  done: number;
}

export class PhotoCheck {
  private readonly stacks = new Map<string, Stack>();
  /** Never dealt again in this lobby, or a photo that won't load would come round for ever. */
  private readonly out = new Set<string>();
  private readonly library: Library;
  private filter: PhotoFilter;
  constructor(library: Library, filter: PhotoFilter) {
    this.library = library;
    this.filter = filter;
  }

  /**
   * Other people are playing now, so everyone gets other photos to check. What was decided stays, and so does the photo
   * somebody is looking at: it must not change under their thumb.
   */
  follow(filter: PhotoFilter) {
    this.filter = filter;
    const wanted = [...this.stacks.values()].map((stack) => ({
      stack,
      count: Math.max(stack.open.length, RULES.checkPhotosEach - stack.done),
    }));
    for (const { stack } of wanted) stack.open = stack.open.filter((p, i) => i === 0 && p.loaded);
    for (const { stack, count } of wanted) stack.open.push(...this.more(count - stack.open.length));
  }

  /** A stack for someone who joins, or for someone who comes back after theirs went to others. */
  deal(playerId: string, count: number = RULES.checkPhotosEach) {
    const stack = this.stacks.get(playerId) ?? { open: [], done: 0 };
    this.stacks.set(playerId, stack);
    if (!stack.open.length) stack.open = this.more(count - stack.done);
  }

  /**
   * Everyone here is done but good photos are missing, so they get some more. Photos held by people who dropped off go
   * round again.
   */
  topUp(here: string[], missing: number) {
    for (const [id, stack] of this.stacks) if (!here.includes(id)) stack.open = [];
    this.more(missing).forEach((photo, i) => this.stacks.get(here[i % here.length]!)?.open.push(photo));
  }

  /**
   * False when it isn't the photo in front of this player, or it never loaded, so nobody can say yes to a photo they
   * didn't see.
   */
  decide(playerId: string, viewId: string, keep: boolean): boolean {
    const stack = this.stacks.get(playerId);
    const photo = stack?.open[0];
    if (!stack || !photo || photo.viewId !== viewId || (keep && !photo.loaded)) return false;
    // First, because the photo has to stay in front of the player when this can't be saved.
    this.library.decide(photo.libraryId, keep ? 'approved' : 'tossed');
    stack.open.shift();
    stack.done++;
    return true;
  }

  libraryId(viewId: string): string | null {
    return this.find((p) => p.viewId === viewId)?.libraryId ?? null;
  }
  loaded(viewId: string) {
    const photo = this.find((p) => p.viewId === viewId);
    if (photo) photo.loaded = true;
  }
  /** It can't be loaded, or someone decided about it on the library page. */
  remove(libraryId: string) {
    this.out.add(libraryId);
    for (const stack of this.stacks.values()) stack.open = stack.open.filter((p) => p.libraryId !== libraryId);
  }
  leave(playerId: string) {
    this.stacks.delete(playerId);
  }

  progress(playerId: string): PlayerView['check'] {
    const stack = this.stacks.get(playerId);
    return stack ? { done: stack.done, total: stack.done + stack.open.length, finished: !stack.open.length } : null;
  }
  photo(playerId: string): PhotoView | null {
    const next = this.stacks.get(playerId)?.open[0];
    return next ? { id: next.viewId, url: `/img/${next.viewId}`, width: next.width, height: next.height } : null;
  }

  private find(is: (p: Dealt) => boolean): Dealt | undefined {
    return [...this.stacks.values()].flatMap((s) => s.open).find(is);
  }
  private more(count: number): Dealt[] {
    if (count <= 0) return [];
    const out = new Set([...this.out, ...[...this.stacks.values()].flatMap((s) => s.open.map((p) => p.libraryId))]);
    return this.library
      .deal(this.filter, count, out)
      .map(({ id, width, height }) => ({ viewId: randomUUID(), libraryId: id, width, height, loaded: false }));
  }
}
