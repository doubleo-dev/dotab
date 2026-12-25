/**
 * The colour arithmetic behind the settings: reading a colour as it is written in a file, laying
 * one over another as a browser does, the contrast between two (WCAG 2.2), and lightness, chroma
 * and hue as a person sees them (OKLCH). Plain numbers and functions.
 */

/** A colour as red, green and blue from 0 to 255, and its opacity from 0 to 1. */
export interface Colour {
  readonly rgb: readonly [number, number, number];
  readonly alpha: number;
}

/** A colour as a person sees it: its lightness from 0 to 1, how strong it is, and its hue in degrees. */
export interface Lch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

/** No colour is written longer: what is, is refused unread. */
const LONGEST = 64;
const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const CHANNEL = '(25[0-5]|2[0-4]\\d|1\\d\\d|\\d?\\d)';
const RGB = new RegExp(`^rgba?\\(\\s*${CHANNEL}\\s*,\\s*${CHANNEL}\\s*,\\s*${CHANNEL}\\s*(?:,\\s*(0(?:\\.\\d+)?|1(?:\\.0+)?|\\.\\d+)\\s*)?\\)$`);

/**
 * A colour as a file writes it, or `null` for anything else: `#rgb`, `#rgba`, `#rrggbb`,
 * `#rrggbbaa`, and `rgb(…)` or `rgba(…)` of whole numbers from 0 to 255, their opacity from 0 to 1.
 */
export function parseColour(value: unknown): Colour | null {
  if (typeof value !== 'string' || value.length > LONGEST) return null;
  const hex = HEX.exec(value)?.[1];
  if (hex !== undefined) {
    const pairs = hex.length <= 4 ? [...hex].map((digit) => digit + digit) : hex.match(/../g)!;
    const [r, g, b, a = 255] = pairs.map((pair) => parseInt(pair, 16)) as [number, number, number, number?];
    return { rgb: [r, g, b], alpha: a / 255 };
  }
  const parts = RGB.exec(value);
  if (parts === null) return null;
  return { rgb: [Number(parts[1]), Number(parts[2]), Number(parts[3])], alpha: parts[4] === undefined ? 1 : Number(parts[4]) };
}

/** A colour as a stylesheet writes it: `#rrggbb`, or `rgba(…)` when it is not opaque. */
export function formatColour({ rgb, alpha }: Colour): string {
  if (alpha < 1) return `rgba(${rgb.map(Math.round).join(', ')}, ${Number(alpha.toFixed(3))})`;
  return `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** A colour laid over an opaque ground, as a browser composites it: in whole channels. */
export function layOver(colour: Colour, ground: Colour): Colour {
  const [r, g, b] = colour.rgb.map((channel, at) => Math.round(channel * colour.alpha + ground.rgb[at]! * (1 - colour.alpha))) as [number, number, number];
  return { rgb: [r, g, b], alpha: 1 };
}

const toLinear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c: number): number => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function luminance({ rgb }: Colour): number {
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2]);
}

/** The contrast between two opaque colours, from 1 to 21. */
export function contrast(a: Colour, b: Colour): number {
  const [one, other] = [luminance(a), luminance(b)];
  return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
}

/** An opaque colour's lightness, chroma and hue. */
export function toLch({ rgb }: Colour): Lch {
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, c: Math.hypot(x, y), h: (Math.atan2(y, x) * 180) / Math.PI };
}

function linearOf({ l, c, h }: Lch): readonly [number, number, number] {
  const x = c * Math.cos((h * Math.PI) / 180);
  const y = c * Math.sin((h * Math.PI) / 180);
  const long = (l + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const middle = (l - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const short = (l - 0.0894841775 * x - 1.291485548 * y) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * middle + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * middle - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * middle + 1.7076147010 * short,
  ];
}

/**
 * The colour of a lightness, chroma and hue, in whole channels: as strong as asked, or as strong as
 * a screen shows at that lightness.
 */
export function fromLch(lch: Lch): Colour {
  const l = Math.min(1, Math.max(0, lch.l));
  const shown = (c: number) => linearOf({ ...lch, l, c }).every((channel) => channel >= -0.0001 && channel <= 1.0001);
  let c = lch.c;
  if (!shown(c)) {
    let least = 0;
    for (let step = 0; step < 20; step += 1) {
      const middle = (least + c) / 2;
      if (shown(middle)) least = middle;
      else c = middle;
    }
    c = least;
  }
  const [r, g, b] = linearOf({ ...lch, l, c }).map((channel) => Math.round(fromLinear(Math.min(1, Math.max(0, channel))))) as [number, number, number];
  return { rgb: [r, g, b], alpha: 1 };
}
