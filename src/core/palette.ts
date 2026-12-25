/**
 * The named colours link groups are drawn from, and how the next name is chosen. Plain data and
 * one pure function, so anything else that wants the same names and tints (a queue, a lane, a
 * label) can share them.
 */

/**
 * The fixed ordered palette names and tints are drawn from. Colour words rather than letters, so
 * a person can see which tabs move together without reading. The stylesheet's
 * `--dotab-link-0` … `--dotab-link-7` are these eight, in this order.
 */
export const LINK_GROUP_PALETTE: readonly string[] = [
  'Amber', 'Cyan', 'Violet', 'Lime', 'Rose', 'Slate', 'Teal', 'Coral',
];

/** A name and the palette entry its tint is drawn from. */
export interface PaletteName {
  readonly name: string;
  readonly paletteIndex: number;
}

/**
 * The next auto-assigned name and tint: palette entries in order, recycling with a numeric suffix
 * past the end ("Amber 2"), skipping any name an existing holder already has (renames and pruning
 * can leave gaps, and the first free name wins).
 */
export function allocatePaletteName(
  existing: readonly { readonly name: string }[],
  palette: readonly string[] = LINK_GROUP_PALETTE,
): PaletteName {
  const taken = new Set(existing.map((holder) => holder.name));
  for (let ordinal = 0; ; ordinal += 1) {
    const paletteIndex = ordinal % palette.length;
    const round = Math.floor(ordinal / palette.length);
    const name = round === 0 ? palette[paletteIndex]! : `${palette[paletteIndex]} ${round + 1}`;
    if (!taken.has(name)) return { name, paletteIndex };
  }
}

/**
 * The palette entry of a link group as one of the stylesheet's eight tints, whatever integer it
 * holds; as one of the first `size`, for a palette of the settings that has fewer.
 */
export function paletteSlot(paletteIndex: number, size = 8): number {
  const index = Number.isFinite(paletteIndex) ? Math.trunc(paletteIndex) : 0;
  return ((index % size) + size) % size;
}
