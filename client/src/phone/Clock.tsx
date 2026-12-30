/** The time left for the guess that is going on, in step with the TV. */
import { useEffect, useRef, type ReactNode } from 'react';
import { TimerBar } from '../ui/index.tsx';

/** `title` is what the screen says next to the seconds. `stopped` is while a guess is judged, when no time runs. */
export function Clock({
  title,
  left,
  share,
  stopped = false,
}: {
  title: ReactNode;
  left: number;
  share: number;
  stopped?: boolean;
}) {
  const ending = !stopped && left <= 5;
  return (
    <div className={`clock ${ending ? 'ending' : ''}`} ref={useInSight()}>
      <div className="spread">
        {title}
        {!stopped && <span className="seconds">{left}s</span>}
      </div>
      <TimerBar share={share} ending={ending} label="Time left" />
    </div>
  );
}

/** How far down to move something that starts at `top` on the page, to keep it in sight. `zoom` is the page's own, see phone.css and wide.css. */
export const shiftFor = (seenFrom: number, top: number, zoom: number) => Math.max(0, seenFrom - top) / zoom;

/**
 * With the keyboard open, a phone slides the page up under the edge of the screen. `position: sticky` and `fixed` go along with it,
 * because only the part that is seen moves, so the clock follows that part itself.
 */
function useInSight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seen = window.visualViewport;
    const follow = () => {
      const el = ref.current;
      const page = el?.parentElement;
      if (!el || !page) return;
      const shift = shiftFor(
        seen ? seen.pageTop : scrollY,
        page.getBoundingClientRect().top + scrollY,
        Number(getComputedStyle(page).zoom) || 1,
      );
      el.style.transform = shift ? `translateY(${shift}px)` : '';
    };
    follow();
    seen?.addEventListener('scroll', follow);
    seen?.addEventListener('resize', follow);
    addEventListener('scroll', follow);
    return () => {
      seen?.removeEventListener('scroll', follow);
      seen?.removeEventListener('resize', follow);
      removeEventListener('scroll', follow);
    };
  }, []);
  return ref;
}
