import { touchFromAddress } from './touch.ts';
/** The file viewer by itself, over a document drawn here: what a program hands the shell. */
import 'dotab/styles/tokens.css';
import 'dotab/styles/viewer.css';
import 'dotab/styles/select.css';
import './viewer.css';

import { mountViewer, readViewerLook, viewerLabelsFor, type ViewerDocument, type ViewerLook } from 'dotab/viewer';

touchFromAddress();

const asked = new URLSearchParams(location.search);
const count = Number(asked.get('pages') ?? 12);
document.documentElement.dataset['theme'] = asked.get('theme') === 'dark' ? 'dark' : 'light';

/** What a check reads: every drawing asked for, and every choice told. */
const seen: { drawn: [number, number][]; looks: ViewerLook[]; printed: number } = { drawn: [], looks: [], printed: 0 };

function drawPage(page: number, scale: number): ImageBitmap {
  seen.drawn.push([page, scale]);
  if (page === Number(asked.get('fails') ?? -1)) throw new Error('this page is asked to fail');
  const canvas = new OffscreenCanvas(600 * scale, 800 * scale);
  const ink = canvas.getContext('2d')!;
  ink.scale(scale, scale);
  ink.fillStyle = '#ffffff';
  ink.fillRect(0, 0, 600, 800);
  ink.fillStyle = `hsl(${page * 40} 70% 40%)`;
  ink.fillRect(40, 40, 520, 8);
  ink.font = '28px sans-serif';
  ink.fillText(`Page ${page + 1}`, 40, 90);
  ink.fillStyle = '#16202b';
  ink.font = '14px sans-serif';
  for (let line = 0; line < 24; line += 1) ink.fillText(`Line ${line + 1} of what this page says.`, 40, 130 + line * 26);
  return canvas.transferToImageBitmap();
}

function sections(): HTMLElement {
  const holder = document.createElement('div');
  for (let at = 1; at <= count; at += 1) {
    const section = document.createElement('section');
    section.className = 'demo-section';
    section.textContent = `Section ${at}`;
    holder.append(section);
  }
  return holder;
}

/** Three seconds of silence: a sound a page can make by itself. */
function sound(): HTMLAudioElement {
  const rate = 8000;
  const bytes = new Uint8Array(44 + rate * 3).fill(128, 44);
  const head = new DataView(bytes.buffer);
  const word = (at: number, text: string) => [...text].forEach((letter, by) => head.setUint8(at + by, letter.charCodeAt(0)));
  word(0, 'RIFF'); word(8, 'WAVEfmt '); word(36, 'data');
  head.setUint32(4, bytes.length - 8, true);
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true);
  head.setUint16(22, 1, true);
  head.setUint32(24, rate, true);
  head.setUint32(28, rate, true);
  head.setUint16(32, 1, true);
  head.setUint16(34, 8, true);
  head.setUint32(40, rate * 3, true);
  const element = document.createElement('audio');
  element.src = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  return element;
}

function source(): ViewerDocument {
  if (asked.get('kind') === 'media') return { kind: 'media', element: sound() };
  if (asked.get('kind') === 'elements') {
    const element = sections();
    return { kind: 'elements', element, width: 600, pages: () => [...element.children] as HTMLElement[] };
  }
  return { kind: 'pages', pages: Array.from({ length: count }, () => ({ width: 600, height: 800 })), count: Number(asked.get('of') ?? count), draw: drawPage };
}

const viewer = mountViewer(document.getElementById('viewer')!, source(), {
  labels: viewerLabelsFor(asked.get('lang') ?? 'en'),
  look: readViewerLook({ mode: asked.get('mode'), zoom: asked.get('zoom') }),
  onLook: (look) => seen.looks.push(look),
  print: () => { seen.printed += 1; },
  keys: window,
});
Object.assign(window, { viewerDemo: { viewer, seen, mountViewer, sound } });
// `?checks`: the page tries the viewer by itself, in whatever browser it is open in (test/browser/viewer-checks.js).
if (asked.has('checks')) {
  const script = document.createElement('script');
  script.type = 'module';
  script.src = '/viewer-checks.js?tell';
  document.head.append(script);
}
