/** The initial consonants of the Hangul syllables, in their order, as a keyboard types them. */
const HANGUL_INITIALS = '\u3131\u3132\u3134\u3137\u3138\u3139\u3141\u3142\u3143\u3145\u3146\u3147\u3148\u3149\u314a\u314b\u314c\u314d\u314e';

/** Whether `typed` stands for `letter`: the same letter in any case, or the consonant a Hangul syllable begins with. */
function standsFor(typed: string, letter: string | undefined): boolean {
  if (letter === undefined) return false;
  if (typed.toLocaleLowerCase() === letter.toLocaleLowerCase()) return true;
  const syllable = letter.charCodeAt(0) - 0xac00;
  return syllable >= 0 && syllable < 11172 && HANGUL_INITIALS[Math.floor(syllable / 588)] === typed;
}

/**
 * Where the letters typed in a list (the launcher's, a dropdown's) lead: the place in `labels` (in the order seen) of the next
 * one that begins with them after `at`, the place that has the focus (-1 for none), round the end;
 * -1 for no match. One letter, or the same one again and again, goes on to the next match; more
 * letters keep the place they already match.
 */
export function typedLauncherEntry(labels: readonly string[], at: number, typed: string): number {
  const letters = [...typed];
  const [first] = letters;
  if (first === undefined) return -1;
  const again = letters.every((letter) => letter === first);
  const sought = again ? [first] : letters;
  const from = again ? at + 1 : Math.max(at, 0);
  for (let step = 0; step < labels.length; step += 1) {
    const place = (from + step) % labels.length;
    const label = [...(labels[place] ?? '').trimStart()];
    if (sought.every((letter, index) => standsFor(letter, label[index]))) return place;
  }
  return -1;
}
