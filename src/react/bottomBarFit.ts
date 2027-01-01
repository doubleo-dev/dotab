/**
 * Which groups of the bottom bar stand on it and which wait in its list: the arithmetic alone, so that
 * it is tested under `node --test`.
 */

/** A group as the bar measures it, in the order the bar draws them. */
export interface MeasuredGroup {
  readonly id: string;
  readonly width: number;
  readonly priority: number;
}

/** What a browser's rounding of widths may add up to without a group being said not to fit. */
const ROUNDING = 0.5;

/**
 * The ids of the groups put away in a bar `room` pixels wide, in the order of the bar: none while all fit;
 * else the group of least priority goes first, of equals the last on the bar, until the rest stand
 * beside the button that lists those away, `more` pixels wide. So a narrower bar never shows a group
 * that a wider one put away.
 */
export function groupsPutAway(groups: readonly MeasuredGroup[], room: number, more: number): readonly string[] {
  let taken = groups.reduce((sum, group) => sum + group.width, 0);
  if (taken <= room + ROUNDING) return [];
  const away = new Set<string>();
  const leaving = groups.map((group, at) => ({ group, at })).sort((a, b) => a.group.priority - b.group.priority || b.at - a.at);
  for (const { group } of leaving) {
    if (taken + more <= room + ROUNDING) break;
    away.add(group.id);
    taken -= group.width;
  }
  return groups.filter((group) => away.has(group.id)).map((group) => group.id);
}
