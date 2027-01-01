// The harness of the browser checks: a server for the built demo, one headless Chrome driven
// over the DevTools protocol (Node's own WebSocket), the page helpers and the record of what
// held. It needs Chrome or Chromium on the machine and nothing else.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, '..', '..');
export const DIST = join(ROOT, 'demo', 'dist');
export const OUT = join(HERE, 'out');

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/* ── The demo's server ───────────────────────────────────────────────────────────────────── */

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
};

/**
 * Serves the built demo on a free port of the loopback address. A path that names no file
 * answers the page itself, as a single-page program's server does, so an open-intent URL loads.
 * Its content policy takes the page's own stylesheets alone, as a strict program's does: a style
 * element or a style attribute in markup would be refused, and told in the page's log.
 */
export async function serveDemo() {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error('the demo is not built: run `npm run demo:build` first');
  }
  let told = () => {};
  const server = createServer((request, response) => {
    // The viewer's own checks, which run inside a page and so in any browser (viewer-checks.js).
    if (request.method === 'POST' && request.url === '/viewer-checks') {
      let body = '';
      request.on('data', (piece) => { body += piece; });
      request.on('end', () => { response.end(); told(JSON.parse(body)); });
      return;
    }
    if (request.url?.split('?')[0] === '/viewer-checks.js') {
      response.writeHead(200, { 'content-type': CONTENT_TYPES['.js'], 'cache-control': 'no-store' });
      response.end(readFileSync(join(HERE, 'viewer-checks.js')));
      return;
    }
    let file = join(DIST, 'index.html');
    try {
      const asked = join(DIST, normalize(decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname)));
      if (asked.startsWith(DIST) && statSync(asked).isFile()) file = asked;
    } catch {
      /* a path that cannot be decoded, or names nothing: the page itself */
    }
    response.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store', 'content-security-policy': "style-src 'self'" });
    response.end(readFileSync(file));
  });
  await new Promise((listening) => server.listen(0, '127.0.0.1', listening));
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    /** What the page `/viewer.html?checks` tells of its checks. */
    viewerChecks: () => new Promise((done) => { told = done; }),
    stop: () => new Promise((closed) => server.close(closed)),
  };
}

/* ── Chrome ──────────────────────────────────────────────────────────────────────────────── */

function findChrome() {
  const named = process.env.CHROME;
  if (named) return named;
  const candidates = [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('no Chrome or Chromium found: name one in the CHROME environment variable');
  return found;
}

/**
 * One headless Chrome for the run, on a debugging port of its own choosing. Each `newPage` is a
 * tab in a browser context of its own (storage apart from every other), so a check starts as a
 * first visit does.
 */
export async function startChrome({ scrollbars = false } = {}) {
  const scratch = mkdtempSync(join(process.env.DOTAB_SCRATCH ?? tmpdir(), 'dotab-chrome-'));
  const chrome = spawn(findChrome(), [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${scratch}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1440,900',
    // The switch hides them whatever its value; without it they take room, as on a desktop with a mouse.
    ...(scrollbars ? [] : ['--hide-scrollbars']),
    // A name that is no loopback one, answered by this machine: a page read there over plain HTTP is no
    // secure context, as on a server of an internal network.
    '--host-resolver-rules=MAP plain.test 127.0.0.1', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  chrome.stderr.on('data', (chunk) => { stderr += chunk; });

  let endpoint = null;
  for (let attempt = 0; attempt < 150 && endpoint === null; attempt += 1) {
    endpoint = /DevTools listening on (ws:\/\/\S+)/.exec(stderr)?.[1] ?? null;
    if (endpoint === null) {
      if (chrome.exitCode !== null) throw new Error(`Chrome exited: ${stderr.slice(0, 400)}`);
      await sleep(100);
    }
  }
  if (endpoint === null) {
    chrome.kill('SIGKILL');
    throw new Error('Chrome gave no DevTools endpoint');
  }

  const socket = new WebSocket(endpoint);
  await new Promise((opened, failed) => { socket.onopen = opened; socket.onerror = failed; });
  let nextId = 1;
  const pending = new Map();
  const sessions = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id !== undefined && pending.has(message.id)) {
      const { done, fail } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) fail(new Error(message.error.message)); else done(message.result);
      return;
    }
    if (message.sessionId !== undefined) sessions.get(message.sessionId)?.(message);
  };
  const send = (method, params = {}, sessionId = undefined) => new Promise((done, fail) => {
    const id = nextId++;
    pending.set(id, { done, fail });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) }));
  });

  const version = (await send('Browser.getVersion')).product;
  return {
    version,
    async newPage({ width = 1440, height = 900, touch = false, bar = false } = {}) {
      const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      return makePage({ send: (method, params) => send(method, params, sessionId), sessions, sessionId, browserSend: send, browserContextId, width, height, touch, bar });
    },
    async stop() {
      try { socket.close(); } catch { /* gone */ }
      if (chrome.exitCode === null) chrome.kill('SIGTERM');
      for (let waited = 0; waited < 50 && chrome.exitCode === null; waited += 1) await sleep(100);
      if (chrome.exitCode === null) chrome.kill('SIGKILL');
      rmSync(scratch, { recursive: true, force: true });
    },
  };
}

/* ── Firefox ─────────────────────────────────────────────────────────────────────────────── */

/**
 * Opens one address in a headless Firefox (the binary named in the FIREFOX environment variable) and
 * answers how to end it. It is not driven: the page runs its checks and tells the demo's server. Of
 * the network it reaches this machine alone, whatever the browser would ask for by itself.
 */
export function startFirefox(address) {
  const scratch = mkdtempSync(join(process.env.DOTAB_SCRATCH ?? tmpdir(), 'dotab-firefox-'));
  const settings = {
    'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': 9, 'network.proxy.ssl': '127.0.0.1', 'network.proxy.ssl_port': 9, 'network.proxy.no_proxies_on': '127.0.0.1',
    'browser.shell.checkDefaultBrowser': false, 'browser.startup.homepage_override.mstone': 'ignore', 'datareporting.policy.dataSubmissionEnabled': false,
    'toolkit.telemetry.enabled': false, 'app.update.enabled': false, 'dom.w3c_touch_events.enabled': 1,
  };
  writeFileSync(join(scratch, 'user.js'), Object.entries(settings).map(([name, value]) => `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`).join(''));
  const firefox = spawn(process.env.FIREFOX, ['--headless', '--no-remote', '--profile', scratch, address], { stdio: 'ignore' });
  return {
    async stop() {
      if (firefox.exitCode === null) firefox.kill('SIGTERM');
      for (let waited = 0; waited < 50 && firefox.exitCode === null && firefox.signalCode === null; waited += 1) await sleep(100);
      if (firefox.exitCode === null && firefox.signalCode === null) firefox.kill('SIGKILL');
      rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

/** The keys the checks press: the key code a keyboard sends with each, the text it types, and its code's name. */
const KEYS = {
  Escape: [27], Enter: [13, '\r'], ' ': [32, ' ', 'Space'], Tab: [9],
  ArrowLeft: [37], ArrowUp: [38], ArrowRight: [39], ArrowDown: [40], Home: [36], End: [35],
  Delete: [46], F6: [117], F10: [121], ContextMenu: [93],
};

async function makePage({ send, sessions, sessionId, browserSend, browserContextId, width, height, touch, bar }) {
  const problems = [];
  sessions.set(sessionId, (message) => {
    const params = message.params;
    if (message.method === 'Runtime.exceptionThrown') {
      problems.push(`exception: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    }
    if (message.method === 'Runtime.consoleAPICalled' && (params.type === 'error' || params.type === 'warning')) {
      problems.push(`console.${params.type}: ${params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ').slice(0, 400)}`);
    }
    if (message.method === 'Log.entryAdded' && params.entry.level === 'error') {
      problems.push(`log: ${params.entry.text} ${params.entry.url ?? ''}`.slice(0, 400));
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  // The demo without its bottom bar, as a program that has none, unless a check asks for the bar.
  if (!bar) await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { sessionStorage.setItem('dotab.demo.bar', 'none'); } catch { /* a page with no storage */ }" });
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  // A finger in place of a mouse: `(pointer: coarse)` matches, and `tap` and `swipe` press with it.
  if (touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });

  const page = {
    /** Every exception, console error or warning, and failed load since the page was made (or since `forget`). */
    problems,
    forget() { problems.length = 0; },
    async evaluate(expression) {
      const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
      return result.result.value;
    },
    async waitFor(what, predicate, timeoutMs = 8000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        let value = null;
        try { value = await page.evaluate(predicate); } catch (error) {
          if (Date.now() > deadline) throw new Error(`timed out: ${what} (${String(error.message).split('\n')[0]})`);
        }
        if (value) return value;
        if (Date.now() > deadline) throw new Error(`timed out: ${what}`);
        await sleep(50);
      }
    },
    /** True when the predicate held within the time, false otherwise; never throws. */
    async settles(predicate, timeoutMs = 3000) {
      try { await page.waitFor('', predicate, timeoutMs); return true; } catch { return false; }
    },
    /** Two animation frames: what a change of state needs to be drawn and measured. */
    async frames() {
      await page.evaluate('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
    },
    /** The page laid out for another medium (`'print'`), or for the screen again with `''`. */
    async media(name) {
      await send('Emulation.setEmulatedMedia', { media: name });
      await page.frames();
    },
    /** The page drawn in the system's forced colours, or in its own again. */
    async forcedColours(on) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: on ? 'active' : 'none' }] });
      await page.frames();
    },
    /** The page of somebody who asked the system for less motion, or of anybody again. */
    async reducedMotion(on) {
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: on ? 'reduce' : 'no-preference' }] });
      await page.frames();
    },
    async viewport(w, h) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(120);
      await page.frames();
    },
    /** Opens `url` and waits for its desk, or for what `stands` names in a page without one. */
    async navigate(url, stands = '.dotab-desk .dotab-window') {
      await send('Page.navigate', { url });
      await page.waitFor(stands, `document.readyState === 'complete' && !!document.querySelector('${stands}')`, 20000);
      await page.evaluate(TOOLKIT);
      await page.frames();
    },
    async reload() {
      await send('Page.reload');
      await sleep(150);
      await page.waitFor('the desk again', `document.readyState === 'complete' && !!document.querySelector('.dotab-desk .dotab-window')`, 20000);
      await page.evaluate(TOOLKIT);
      await page.frames();
    },
    /** A press of the real mouse at a point of the viewport, by its main button or the one named. */
    async mouse(type, x, y, buttons = 1, button = 'left', count = 1) {
      await send('Input.dispatchMouseEvent', { type, x, y, button, buttons: type === 'mouseReleased' ? 0 : buttons, clickCount: type === 'mouseMoved' ? 0 : count, pointerType: 'mouse' });
    },
    /** A turn of the wheel at a point, with Ctrl held when asked. */
    async wheel(x, y, deltaY, { ctrl = false } = {}) {
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers: ctrl ? 2 : 0 });
    },
    /** Two fingers put down and moved: each step holds where both are. */
    async pinch(...steps) {
      const points = (step) => step.map(([x, y], id) => ({ x, y, id }));
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(steps[0]) });
      for (const step of steps.slice(1)) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(step) });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.frames();
    },
    /** A finger put down at a point, moved through others and lifted; `tap` for one that does not move. */
    async swipe(...points) {
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: points[0][0], y: points[0][1] }] });
      for (const [x, y] of points.slice(1)) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.frames();
    },
    /** Lets the page read the clipboard, as a check does to see what was copied. */
    async allowClipboard(origin) {
      await browserSend('Browser.grantPermissions', { origin, browserContextId, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    },
    async tap(x, y) { await page.swipe([x, y]); },
    /** A key pressed and let go on the focused element, as a keyboard sends it; `shift` held with it when asked, `composed` with the code of an input method's key. */
    async press(key, { shift = false, composed = false } = {}) {
      const [keyCode = 0, text = undefined, code = key] = KEYS[key] ?? [];
      const sent = { key, code, windowsVirtualKeyCode: composed ? 229 : keyCode, modifiers: shift ? 8 : 0 };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...sent, ...(text === undefined ? {} : { text }) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...sent });
    },
    async type(text) {
      await send('Input.insertText', { text });
    },
    /** Text an input method is still composing in the focused field; `type` ends the composition. */
    async compose(text) {
      await send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    },
    /** What a screen reader is told an element is called: its name in the browser's accessibility tree. */
    async accessibleName(expression) {
      const { result } = await send('Runtime.evaluate', { expression });
      if (result.objectId === undefined) return null;
      const { nodes } = await send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
      return nodes[0]?.name?.value ?? null;
    },
    /** What a screen reader says of an element after its name: its description in the same tree, or null. */
    async accessibleDescription(expression) {
      const { result } = await send('Runtime.evaluate', { expression });
      if (result.objectId === undefined) return null;
      const { nodes } = await send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
      return nodes[0]?.description?.value || null;
    },
    /**
     * The browser's own tab hidden, or shown again, as the page is told of it:
     * `document.visibilityState` answers so and `visibilitychange` is fired. Headless Chrome
     * shows every tab, one opened in front of it and a minimised window included, so the change
     * is made where the page reads it.
     */
    async pageHidden(hidden) {
      await page.evaluate(`(() => {
        if (${hidden}) {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        } else {
          delete document.visibilityState;
          delete document.hidden;
        }
        document.dispatchEvent(new Event('visibilitychange'));
        return document.visibilityState;
      })()`);
      await page.frames();
    },
    /**
     * The runs of ink along a box of the page, in its pixels from the box's left: the columns, `from` pixels
     * below its top and down to one above its foot, where a pixel of a picture four times enlarged differs
     * from the box's commonest colour by over 40 of 255 in a channel.
     */
    async ink({ x, y, w, h }, from) {
      await send('Page.bringToFront');
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale: 4 } });
      return page.evaluate(`(async () => {
        const image = new Image();
        image.src = 'data:image/png;base64,${data}';
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }), pen = canvas.getContext('2d');
        pen.drawImage(image, 0, 0);
        const top = Math.ceil(${from} * 4), high = image.height - 4 - top, { data } = pen.getImageData(0, top, image.width, high), counts = new Map();
        for (let at = 0; at < data.length; at += 4) { const key = data[at] << 16 | data[at + 1] << 8 | data[at + 2]; counts.set(key, (counts.get(key) ?? 0) + 1); }
        const ground = [...counts].sort((a, b) => b[1] - a[1])[0][0], tone = [ground >> 16, ground >> 8 & 255, ground & 255], runs = [];
        for (let across = 0; across < image.width; across += 1) {
          let on = false;
          for (let down = 0; down < high && !on; down += 1) { const at = (down * image.width + across) * 4; on = tone.some((level, channel) => Math.abs(level - data[at + channel]) > 40); }
          if (!on) continue;
          if (runs.length > 0 && runs.at(-1)[1] === across / 4) runs.at(-1)[1] = (across + 1) / 4; else runs.push([across / 4, (across + 1) / 4]);
        }
        return runs;
      })()`);
    },
    async shot(name) {
      mkdirSync(OUT, { recursive: true });
      await send('Page.bringToFront');
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const file = join(OUT, `${name}.png`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    },
    /** The colours painted at points of the viewport, as [red, green, blue], read from a picture of the page. */
    async pixels(points) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      return page.evaluate(`(async () => {
        const picture = await createImageBitmap(new Blob([Uint8Array.from(atob('${data}'), (c) => c.charCodeAt(0))], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
        canvas.drawImage(picture, 0, 0);
        return ${JSON.stringify(points)}.map(({ x, y }) => [...canvas.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3));
      })()`);
    },
    async close() {
      sessions.delete(sessionId);
      await browserSend('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
    },
  };
  return page;
}

/**
 * What every check reads the page through, installed in the page as `dt`. A check never reads a
 * selector of its own where one of these says it.
 */
export const TOOLKIT = `(() => {
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const box = (element) => { const r = element.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
  const dt = {
    all,
    box,
    /** Every window on screen, in document order: its id, its rectangle, its tabs and which is in front. */
    windows: () => all('.dotab-window').map((w) => ({
      id: w.dataset.windowId,
      ...box(w),
      focused: w.classList.contains('dotab-window--focused'),
      tabs: all('.dotab-tab-strip__tab', w).map((t) => t.dataset.tabId),
      titles: all('.dotab-tab-strip__title', w).map((t) => t.textContent),
      active: w.querySelector('.dotab-tab-strip__tab--active')?.dataset.tabId ?? null,
      controls: all('.dotab-window__control', w).length,
      empty: !!w.querySelector('.dotab-window__empty'),
    })),
    /** The tab element of a strip, by id or by its title's text. */
    tab: (idOrTitle) => document.querySelector('.dotab-tab-strip__tab[data-tab-id="' + idOrTitle + '"]')
      ?? all('.dotab-tab-strip__tab').find((t) => t.querySelector('.dotab-tab-strip__title').textContent === idOrTitle) ?? null,
    tabId: (title) => dt.tab(title)?.dataset.tabId ?? null,
    /** The body of a tab, mounted whether shown or not. */
    body: (tabId) => document.querySelector('.dotab-tab-body[data-tab-id="' + tabId + '"]'),
    shownBodies: () => all('.dotab-tab-body').filter((b) => !b.hidden).map((b) => b.dataset.tabId),
    windowOf: (tabId) => dt.tab(tabId)?.closest('.dotab-window') ?? null,
    select: (tabId) => { dt.tab(tabId).querySelector('.dotab-tab-strip__select').click(); return true; },
    close: (tabId) => { dt.tab(tabId).querySelector('.dotab-tab-strip__close').click(); return true; },
    /** The link group a tab shows: its palette slot and the group's name, as its tooltip ends with it, or null. */
    link: (tabId) => { const t = dt.tab(tabId); return t?.dataset.linkSlot !== undefined ? { slot: Number(t.dataset.linkSlot), name: / \\([^:]+: (.*)\\)$/.exec(t.querySelector('.dotab-tab-strip__select').title)?.[1] ?? null } : null; },
    /** Opens the launcher of a window and answers its menu's groups. */
    openLauncher: (windowId) => { document.querySelector('.dotab-window[data-window-id="' + windowId + '"] .dotab-launcher__toggle').click(); return true; },
    menu: () => { const m = document.querySelector('body > .dotab-launcher__menu'); return m ? { ...box(m), groups: all('.dotab-launcher__category', m).map((c) => ({ title: c.querySelector('.dotab-launcher__category-title')?.textContent ?? null, entries: all('.dotab-launcher__entry', c).map((e) => e.dataset.tabType) })) } : null; },
    choose: (typeId) => { document.querySelector('.dotab-launcher__menu .dotab-launcher__entry[data-tab-type="' + typeId + '"]').click(); return true; },
    /**
     * A tab or a window handle dragged and dropped, as the browser tells the page: the events
     * carry one DataTransfer. Answers the words of the zone lit under the pointer, if any, and
     * what the browser finds under the pointer meanwhile (\`under\`, 'the target' when it is the
     * target itself): the events are dispatched on the target, so only this says whether a real
     * drag would reach it.
     */
    drag: async (source, target, at = 'centre') => {
      if (!source || !target) return 'missing ' + (!source ? 'source' : 'target');
      const data = new DataTransfer();
      const rect = target.getBoundingClientRect();
      const where = { centre: [0.5, 0.5], left: [0.08, 0.5], right: [0.92, 0.5], top: [0.5, 0.08], bottom: [0.5, 0.92] }[at];
      const x = rect.left + rect.width * where[0], y = rect.top + rect.height * where[1];
      const fire = (element, type) => element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x, clientY: y }));
      fire(source, 'dragstart');
      const types = [...data.types];
      fire(target, 'dragenter'); fire(target, 'dragover');
      await new Promise((done) => setTimeout(done, 80));
      fire(target, 'dragover');
      const zone = document.querySelector('.dotab-window__drop-zone-label')?.textContent ?? null;
      const dragging = !!document.querySelector('.dotab-plane--dragging');
      const hit = document.elementFromPoint(x, y);
      const under = hit === target ? 'the target' : hit === null ? null : hit.getAttribute('class') ?? hit.nodeName;
      fire(target, 'drop'); fire(source.isConnected ? source : document.body, 'dragend');
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return { zone, types, dragging, under };
    },
    /** Rules put at the end of the page's own sheet, as a program's would stand: its content policy refuses a style element. */
    rules: (...rules) => { const sheet = [...document.styleSheets].at(-1); for (const rule of rules) sheet.insertRule(rule, sheet.cssRules.length); return true; },
    /** What the browser keeps for the page under a key, parsed. */
    stored: (key) => { const raw = localStorage.getItem(key); return raw === null ? null : JSON.parse(raw); },
    /** Sets a form control's value as typing would, so React hears of it. */
    setValue: (element, value) => {
      const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
      element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      return true;
    },
  };
  window.dt = dt;
  return true;
})()`;

/* ── The record ──────────────────────────────────────────────────────────────────────────── */

export function makeRecord() {
  const checks = [];
  return {
    checks,
    /** One thing that must hold. `detail` is what was seen, kept with the result either way. */
    check(id, what, held, detail = undefined) {
      checks.push({ id, what, held: held === true, ...(detail === undefined ? {} : { detail }) });
      console.log(`${held === true ? 'ok  ' : 'FAIL'} ${id}: ${what}${held === true ? '' : `\n       saw: ${JSON.stringify(detail)}`}`);
      return held === true;
    },
    failed() {
      return checks.filter((check) => !check.held);
    },
    write(extra = {}) {
      mkdirSync(OUT, { recursive: true });
      writeFileSync(join(OUT, 'results.json'), `${JSON.stringify({ ...extra, checks }, null, 2)}\n`);
    },
  };
}
