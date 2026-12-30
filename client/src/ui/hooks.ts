/** When buttons show and when they listen, on any screen. */
import { useEffect, useState } from 'react';

/** For buttons that take a second tap. The first one counts for 4 seconds. `T` tells several such buttons apart. */
export function useSure<T = boolean>() {
  const [sure, setSure] = useState<T | null>(null);
  useEffect(() => {
    if (sure === null) return;
    const timer = setTimeout(() => setSure(null), 4000);
    return () => clearTimeout(timer);
  }, [sure]);
  return [sure, setSure] as const;
}

/**
 * False for a moment after the buttons appear, and again whenever `what` they are about changes. They come up where another button
 * just was, so without this the second tap of a double tap would press a button nobody has read.
 */
export function useSettled(what?: string) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    const timer = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(timer);
  }, [what]);
  return settled;
}

/** True while someone uses the mouse, the screen or (with `keys`) the keyboard, and for `ms` after that. */
export function useAwake(ms: number, { atFirst = false, keys = false } = {}) {
  const [awake, setAwake] = useState(atFirst);
  useEffect(() => {
    let timer = 0;
    const wake = () => {
      setAwake(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setAwake(false), ms);
    };
    if (atFirst) wake();
    const events = ['pointermove', 'pointerdown', ...(keys ? ['keydown'] : [])];
    for (const e of events) addEventListener(e, wake);
    return () => {
      clearTimeout(timer);
      for (const e of events) removeEventListener(e, wake);
    };
  }, [ms, atFirst, keys]);
  return awake;
}
