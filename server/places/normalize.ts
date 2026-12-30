/** Makes place names comparable, and counts spelling slips. */
const SPECIAL: Record<string, string> = {
  ł: 'l',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  þ: 'th',
  ı: 'i',
  ħ: 'h',
  ə: 'e',
};

/** Folds a typed or stored place name to a plain comparable form. scripts/build-gazetteer.py has the same rules. */
export function normalize(text: string): string {
  let s = text.toLowerCase();
  // Most names are plain letters already, and loading the list folds 240,000 of them.
  if (!/^[a-z]+(?: [a-z]+)*$/.test(s)) {
    s = s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[łøđðßæœþıħə]/g, (c) => SPECIAL[c] ?? c)
      .replace(/[’'`´.ʻʼ‘]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  }
  if (s.startsWith('the ')) s = s.slice(4);
  if (!/\b(?:ste?|mt|ft)\b/.test(s)) return s;
  return s
    .replace(/\bst\b/g, 'saint')
    .replace(/\bste\b/g, 'sainte')
    .replace(/\bmt\b/g, 'mount')
    .replace(/\bft\b/g, 'fort');
}

/**
 * Edit distance where swapping two neighbouring letters counts as one slip. Anything over `max` comes back as max + 1.
 * With `prefix`, `a` only has to match how `b` starts.
 */
export function editDistance(a: string, b: string, max = Infinity, prefix = false): number {
  if (a.length - b.length > max || (!prefix && b.length - a.length > max)) return max + 1;
  const width = prefix ? Math.min(b.length, a.length + max) : b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: width + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= width; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2]! + 1);
      row.push(d);
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prefix ? Math.min(...prev) : prev[width]!;
}

/** How many slips to forgive. Short names get none, because one letter often makes another town. */
export function allowedSlips(length: number): number {
  if (length <= 3) return 0;
  return length <= 7 ? 1 : 2;
}
