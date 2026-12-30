/** The largest text size, up to `max`, at which `chars` characters of VT323 fit in `width`. Every character is 0.4 of the size wide. */
export const fit = (chars: number, width: number, max: number, min = 24) =>
  Math.max(min, Math.min(max, Math.floor(width / (chars * 0.4))));
