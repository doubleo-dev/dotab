// The file viewer's checks that run inside a page, of `/viewer.html`, and so in any browser: the runner
// calls `run()` in Chrome, and a Firefox opens `/viewer.html?checks`, where this file runs by itself and
// tells the demo's server. The events are made here; what only a real hand can show (that the browser's
// own zoom stays away) the runner tries in Chrome.
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
const near = (a, b, by) => Math.abs(a - b) <= by;
const A4 = { width: 600, height: 800 };

/** A viewer in a box of its own, and what a check reads of it. */
function show(document_, options = {}, box = { width: 700, height: 500 }) {
  const { mountViewer } = window.viewerDemo;
  const host = document.createElement('div');
  host.style.cssText = `position: fixed; top: 0; left: 0; z-index: 9; width: ${box.width}px; height: ${box.height}px`;
  const root = document.createElement('div');
  host.append(root);
  document.body.append(host);
  const seen = { looks: [], drawn: [], canvases: [], texts: [] };
  const source = document_.kind ? document_ : {
    kind: 'pages',
    ...document_,
    draw: async (page, scale) => {
      seen.drawn.push([page, scale]);
      if (document_.draw) return document_.draw(page, scale);
      const canvas = document.createElement('canvas');
      canvas.width = document_.pages[page].width * scale;
      canvas.height = document_.pages[page].height * scale;
      seen.canvases.push(canvas);
      return canvas;
    },
  };
  let viewer;
  let thrown = null;
  try { viewer = mountViewer(root, source, { onLook: (look) => seen.looks.push(look), ...options }); } catch (error) { thrown = error; }
  const q = (selector) => root.querySelector(selector);
  return {
    viewer, thrown, seen, root, host, q,
    all: (selector) => [...root.querySelectorAll(selector)],
    get room() { return q('.dotab-viewer__room'); },
    get number() { return Number(q('.dotab-viewer__number').value); },
    get zoom() { return parseInt(q('.dotab-viewer__zoom').selectedOptions[0].textContent, 10); },
    settled: () => Promise.race([viewer.ready.then((stands) => stands, (error) => ({ refused: error.reason ?? String(error) })), wait(4000).then(() => 'never')]),
    press(key, more = {}, target = q('.dotab-viewer__room')) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    },
    wheel(deltaY, more = {}) {
      const event = new WheelEvent('wheel', { deltaY, clientX: 300, clientY: 300, bubbles: true, cancelable: true, ...more });
      q('.dotab-viewer__room').dispatchEvent(event);
      return event.defaultPrevented;
    },
    touch(kind, points, lifted = points) {
      const list = (all) => all.map(([clientX, clientY]) => ({ clientX, clientY }));
      const event = new Event(kind, { bubbles: true, cancelable: true });
      Object.assign(event, { touches: list(points), changedTouches: list(lifted) });
      q('.dotab-viewer__room').dispatchEvent(event);
    },
    choose(zoom) {
      const menu = q('.dotab-viewer__zoom');
      menu.value = zoom;
      menu.dispatchEvent(new Event('change'));
    },
    close() { viewer?.destroy(); host.remove(); },
  };
}
/** A drawing as a program makes one. */
function bitmap(scale) {
  const canvas = new OffscreenCanvas(600 * scale, 800 * scale);
  canvas.getContext('2d').fillRect(0, 0, 9, 9);
  return canvas.transferToImageBitmap();
}
const pages = (count, size = A4) => ({ pages: Array.from({ length: count }, () => size) });
const alive = (one) => one.all('canvas').reduce((sum, canvas) => sum + canvas.width * canvas.height, 0);
function sections(count) {
  const element = document.createElement('div');
  const add = () => {
    const section = document.createElement('section');
    section.style.cssText = 'height: 700px; margin: 0; background: #ffffff';
    element.append(section);
  };
  for (let at = 0; at < count; at += 1) add();
  return { kind: 'elements', element, width: 600, pages: () => [...element.children], add };
}

export async function run() {
  const found = [];
  let shown = [];
  // The page's own viewer hears the window's keys.
  window.viewerDemo.viewer.destroy();
  const check = (id, says, holds, saw) => found.push({ id, says, holds: Boolean(holds), saw });
  const mount = (...how) => {
    const one = show(...how);
    shown.push(one);
    return one;
  };
  const part = async (id, act) => {
    try { await act(); } catch (error) { check(`${id}.ran`, 'the check ran to its end', false, String(error?.stack ?? error).slice(0, 400)); }
    shown.forEach((one) => one.close());
    shown = [];
  };

  await part('text', async () => {
    // As a layer of a PDF's text is: laid once, by the scale in force. Three pixels of the screen for one.
    const one = mount({ ...pages(2), text: (_page, scale, layer) => {
      const word = document.createElement('span');
      word.style.cssText = 'position: absolute; left: calc(var(--dotab-viewer-scale) * 100px)';
      layer.append(word);
      if (scale < 0) throw new Error('never');
    } }, { maxPixels: 2e6 });
    await one.settled();
    const at = [];
    for (const zoom of [1, 2, 3, 4, 5]) {
      one.choose(String(zoom));
      await wait(150);
      const word = one.q('.dotab-viewer__text span').getBoundingClientRect().left - one.q('.dotab-viewer__page').getBoundingClientRect().left;
      at.push(Math.round(word));
    }
    check('text.place', 'a word of the text lies on its place at every zoom, also where the page is not drawn again', String(at) === '100,200,300,400,500', at);
    check('text.role', 'a page with a text is no picture', one.q('.dotab-viewer__page').getAttribute('role') === 'group');
    const throws = mount({ ...pages(1), text: () => { throw new Error('no text'); } });
    check('text.throws', 'a text that cannot be laid leaves the page', (await throws.settled()).pages === 1 && throws.all('canvas').length === 1 && throws.all('.dotab-viewer__text').length === 0);
  });

  await part('gesture', async () => {
    const slow = mount({ ...pages(12), draw: async (page, scale) => { await wait(60); return bitmap(scale); } });
    await slow.settled();
    slow.viewer.do({ page: 6 });
    await wait(15);
    slow.seen.drawn.length = 0;
    slow.seen.looks.length = 0;
    for (let turn = 0; turn < 12; turn += 1) { slow.wheel(-100, { ctrlKey: true }); await wait(40); }
    const during = slow.seen.drawn.length;
    await wait(500);
    check('gesture.draws', 'a gesture begun while a page is being drawn draws nothing until its end', during <= 1 && slow.seen.drawn.length <= during + 3, [during, slow.seen.drawn.length]);
    check('gesture.told', 'and the program is told of it once', slow.seen.looks.length === 1, slow.seen.looks.length);
    for (const kind of ['pages', 'elements']) {
      const one = mount(kind === 'pages' ? pages(5) : sections(5));
      await one.settled();
      one.choose('1');
      await wait(100);
      for (let turn = 0; turn < 4; turn += 1) one.wheel(-100, { ctrlKey: true });
      one.viewer.do('actual');
      await wait(300);
      check(`gesture.${kind}.overtaken`, '100% chosen within a gesture stays, and the program is told of it alone', one.zoom === 100 && one.seen.looks.length === 2, [one.zoom, one.seen.looks]);
      for (let turn = 0; turn < 4; turn += 1) one.wheel(-100, { ctrlKey: true });
      await wait(400);
      const wide = one.q('.dotab-viewer__page, section').getBoundingClientRect().width;
      check(`gesture.${kind}.laid`, 'at its end all is laid out at the size it came to', one.zoom === 149 && near(wide, 600 * Math.exp(0.4), 1), [one.zoom, wide]);
    }
  });

  await part('arriving', async () => {
    const source = sections(1);
    const one = mount(source, { look: { mode: 'one', zoom: 'width' } });
    await one.settled();
    for (let at = 0; at < 5; at += 1) source.add();
    one.viewer.refresh();
    const open = [...source.element.children].filter((section) => section.offsetHeight > 0).length;
    check('arriving.refresh', 'pages that came later are counted, and one stands open', one.q('.dotab-viewer__count').textContent === '/ 6' && open === 1, [one.q('.dotab-viewer__count').textContent, open]);
    one.viewer.do('last');
    while (source.element.children.length > 2) source.element.lastChild.remove();
    one.viewer.refresh();
    check('arriving.fewer', 'where the page in view has gone, the last one left is shown', one.number === 2 && source.element.lastChild.offsetHeight > 0, one.number);
    source.element.style.color = 'red';
    one.viewer.destroy();
    check('arriving.left', 'the program\'s element is given back as it was', source.element.style.cssText === 'color: red;' && !source.element.querySelector('.dotab-viewer__away'), source.element.style.cssText);
  });

  await part('refused', async () => {
    const answers = {};
    for (const mode of ['all', 'one']) {
      for (const [name, list] of Object.entries({ none: [], endless: [A4, { width: Infinity, height: 1 }], nan: [{ width: NaN, height: 5 }], zero: [{ width: 0, height: 5 }], hole: [undefined], vast: [{ width: 1e200, height: 1e200 }] })) {
        const one = mount({ pages: list }, { look: { mode, zoom: 'page' } });
        answers[`${mode} ${name}`] = one.thrown ? String(one.thrown) : (await one.settled()).refused;
        one.viewer?.do('in');
        one.viewer?.refresh();
      }
    }
    check('refused.sizes', 'no pages, or a size that is none, is refused with its reason', Object.entries(answers).every(([name, reason]) => reason === (name.endsWith('none') ? 'empty' : 'size')), answers);
    const narrow = mount({ ...sections(1), width: NaN });
    check('refused.width', 'and so is the width of a document of elements', (await narrow.settled()).refused === 'size');
    const never = mount({ ...pages(2), draw: () => new Promise(() => {}) }, { drawTime: 200 });
    check('refused.time', 'a first page that never comes is refused after its time', (await never.settled()).refused === 'time');
    const left = mount({ ...pages(2), draw: () => new Promise(() => {}) });
    left.viewer.destroy();
    check('refused.gone', 'a viewer taken down before anything stood says so', (await left.settled()).refused === 'gone');
  });

  await part('late', async () => {
    const one = mount({ ...pages(9), draw: (page, scale) => (page === 1 ? new Promise(() => {}) : bitmap(scale)) }, { drawTime: 300 }, { width: 700, height: 1500 });
    await one.settled();
    await wait(900);
    check('late.next', 'a page that never comes says so, and the next is drawn', one.all('.dotab-viewer__page--failed').length === 1 && one.q('[data-page="3"] canvas') !== null, one.all('.dotab-viewer__page').slice(0, 3).map((page) => page.textContent || page.children.length));
  });

  await part('failed', async () => {
    const one = mount({ ...pages(3), draw: (page, scale) => { if (page === 1) throw new Error('no'); return bitmap(scale); } }, {}, { width: 700, height: 1500 });
    await one.settled();
    await wait(200);
    for (let at = 0; at < 5; at += 1) { one.room.scrollTop += 5; await wait(40); }
    // A scrollbar that comes makes another size of it.
    const asked = one.seen.drawn.filter(([page]) => page === 1).map(([, scale]) => scale);
    check('failed.once', 'a page that could not be drawn is not asked for again at the same size', asked.length > 0 && new Set(asked).size === asked.length, one.seen.drawn);
  });

  await part('looks', async () => {
    const one = mount(pages(3));
    await one.settled();
    one.viewer.do('one');
    one.viewer.do('one');
    check('looks.mode', 'the program is told of one page at a time, once', JSON.stringify(one.seen.looks) === '[{"mode":"one","zoom":"width","softer":false}]', one.seen.looks);
    one.seen.looks.length = 0;
    one.wheel(-100, { ctrlKey: true });
    one.viewer.do('all');
    await wait(300);
    check('looks.gesture', 'and once where it is chosen within a gesture', one.seen.looks.length === 1 && one.seen.looks[0].mode === 'all' && typeof one.seen.looks[0].zoom === 'number', one.seen.looks);
  });

  await part('budget', async () => {
    const most = 8e6;
    const one = mount(pages(40, { width: 6500, height: 60 }), { maxPixels: most, look: { mode: 'all', zoom: 5 } }, { width: 700, height: 700 });
    await one.settled();
    let largest = 0;
    for (let at = 0; at < 24; at += 1) {
      one.room.scrollTop = at * 400;
      await wait(60);
      largest = Math.max(largest, alive(one));
    }
    await wait(300);
    const view = one.room.getBoundingClientRect();
    const blank = one.all('.dotab-viewer__page').filter((page) => { const box = page.getBoundingClientRect(); return box.bottom > view.top && box.top < view.bottom && !page.querySelector('canvas'); });
    check('budget.sum', 'all drawings together stay within what the program allows', largest <= most * 1.01 && largest > most / 2, largest);
    check('budget.view', 'and every page in view is drawn', blank.length === 0, blank.length);
    const small = mount(pages(1), { maxPixels: 1e6, look: { mode: 'one', zoom: 5 } });
    await small.settled();
    check('budget.one', 'one page alone too', near(alive(small), 1e6, 5e3), alive(small));
    const usual = mount(pages(1), { look: { mode: 'one', zoom: 5 } });
    await usual.settled();
    check('budget.canvas', 'without a word of the program\'s a page is one canvas of sixteen million at most', alive(usual) <= 16e6 && alive(usual) >= Math.min(12e6 * devicePixelRatio ** 2, 15.9e6), alive(usual));
  });

  await part('back', async () => {
    const one = mount(pages(30));
    await one.settled();
    await wait(200);
    const first = one.q('[data-page="1"] canvas');
    const before = first.width;
    one.viewer.do('last');
    await wait(400);
    check('back.given', 'a page far away gives its drawing back', one.q('[data-page="1"]').children.length === 0 && one.all('canvas').length <= 5, one.all('canvas').length);
    check('back.emptied', 'and its canvas is emptied at once', before > 0 && first.width === 0 && first.height === 0, [before, first.width]);
    let answer;
    const closed = [];
    const slow = mount({ ...pages(2), draw: () => new Promise((done) => { answer = done; }) });
    await wait(50);
    slow.viewer.destroy();
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    answer(canvas);
    await wait(50);
    closed.push(canvas.width);
    check('back.gone', 'a drawing that comes after the viewer went is emptied, and nothing is asked for after it', closed[0] === 0 && slow.seen.drawn.length === 1 && slow.root.childNodes.length === 0, [closed, slow.seen.drawn.length, slow.root.childNodes.length]);
    const far = [];
    const jumps = mount({ ...pages(30), draw: async (page, scale) => { await wait(120); const made = document.createElement('canvas'); made.width = 600 * scale; made.height = 800 * scale; far.push([page, made]); return made; } });
    await jumps.settled();
    jumps.viewer.do({ page: 5 });
    await wait(150);
    jumps.viewer.do('last');
    await wait(140);
    const kept = jumps.all('canvas').map((made) => Number(made.parentNode.dataset.page));
    check('back.overtaken', 'a drawing nobody waits for any more is not put into its page', kept.every((page) => page > 20), kept);
  });

  await part('many', async () => {
    const one = mount({ ...pages(25), count: 90 }, { maxPages: 10 });
    const stands = await one.settled();
    check('many.cut', 'no more pages are laid out than allowed, and the program and the reader are told', stands.pages === 90 && stands.shown === 10 && one.all('.dotab-viewer__page').length === 10
      && one.q('.dotab-viewer__more').textContent.includes('10') && one.q('.dotab-viewer__count').textContent === '/ 90', stands);
    one.viewer.do('one');
    const hidden = one.q('.dotab-viewer__more').hidden;
    one.viewer.do('last');
    check('many.one', 'one page at a time, after the last one shown', hidden && !one.q('.dotab-viewer__more').hidden && one.number === 10, one.number);
    const list = Array(1_000_000).fill(A4);
    const began = performance.now();
    const million = mount({ pages: list });
    const mounted = performance.now() - began;
    const answer = await million.settled();
    check('many.million', 'a million pages hold the page no longer than two thousand do', mounted < 1500 && answer.shown === 2000 && answer.pages === 1_000_000, { mounted: Math.round(mounted), ...answer });
    const tall = mount(pages(2000, { width: 600, height: 2000 }), { look: { mode: 'all', zoom: 5 } });
    await tall.settled();
    tall.room.scrollTop = tall.room.scrollHeight;
    await wait(100);
    const gap = tall.q('[data-page="2000"]').getBoundingClientRect().bottom - tall.room.getBoundingClientRect().bottom;
    check('many.reached', 'at the largest size the last page can be reached to its foot', near(gap, 0, 40) && tall.number === 2000 && tall.zoom < 500, [tall.room.scrollHeight, gap, tall.number, tall.zoom]);
  });

  await part('keys', async () => {
    const one = mount(pages(6), { look: { mode: 'one', zoom: 1 } });
    await one.settled();
    one.viewer.do({ page: 3 });
    one.press('ArrowUp');
    check('keys.foot', 'the page before is shown from its foot', one.number === 2 && one.room.scrollTop > 200, [one.number, one.room.scrollTop]);
    one.viewer.do({ page: 3 });
    const alt = one.press('ArrowRight', { altKey: true }) || one.press('ArrowLeft', { altKey: true });
    check('keys.alt', 'with Alt the arrows are the browser\'s', !alt && one.number === 3, one.number);
    const shift = one.press('End', { shiftKey: true }) || one.press('ArrowDown', { shiftKey: true });
    check('keys.shift', 'with Shift they are the selection\'s', !shift && one.number === 3, one.number);
    const zooms = [];
    for (const key of ['+', '=', '-', '0']) zooms.push([one.press(key, { ctrlKey: true }), one.zoom]);
    check('keys.ctrl', 'Ctrl with +, - and 0 is the viewer\'s', zooms.every(([taken]) => taken) && String(zooms.map(([, zoom]) => zoom)) === `125,156,125,${zooms[3][1]}` && one.viewer.look().zoom === 'width', zooms);
    const others = ['f', 'p', 'c', 'a', 'Home'].map((key) => one.press(key, { ctrlKey: true }));
    check('keys.browser', 'and no other key with it', others.every((taken) => !taken), others);
    const field = one.q('.dotab-viewer__number');
    const typed = ['1', '0', '-', 'ArrowLeft', 'Home', ' '].map((key) => one.press(key, {}, field));
    check('keys.field', 'what is typed into the number stays there', typed.every((taken) => !taken) && one.number === 3, typed);
    const type = (words) => { field.focus(); field.value = words; field.dispatchEvent(new Event('input', { bubbles: true })); };
    type('5');
    const taken = one.press('Escape', {}, field);
    const back = field.value;
    field.dispatchEvent(new Event('change'));
    check('keys.escape', 'Escape takes a typed number back', taken && back === '3' && one.number === 3, [taken, back, one.number]);
    type('5');
    field.dispatchEvent(new Event('change'));
    check('keys.typed', 'and otherwise it is gone to', one.number === 5, one.number);
    const next = one.q('[data-act="next"]');
    next.focus();
    next.click();
    next.click();
    // A disabled button loses the focus when the page is drawn next.
    await frames();
    await wait(50);
    const stays = document.activeElement === next && !next.disabled && next.getAttribute('aria-disabled') === 'true' && one.number === 6;
    one.press('ArrowLeft', {}, next);
    check('keys.last', 'the button that reached the last page keeps the focus, and the keys go on', stays && one.number === 5, [stays, one.number]);
  });

  await part('said', async () => {
    const one = mount(pages(12));
    await one.settled();
    const status = one.q('[role="status"]');
    await wait(500);
    const first = status.textContent;
    one.viewer.do('one');
    for (let at = 0; at < 3; at += 1) { one.press('ArrowRight'); await wait(20); }
    const passing = status.textContent;
    await wait(600);
    check('said.page', 'the page is said once, where the reader has stopped', first === '' && passing === '' && status.textContent === '4 / 12', [first, passing, status.textContent]);
  });

  await part('softer', async () => {
    const one = mount(pages(3), { look: { mode: 'one', zoom: 1 }, maxPixels: 1e6 * devicePixelRatio ** 2 });
    await one.settled();
    const status = one.q('[role="status"]');
    const title = () => one.q('.dotab-viewer__zoom').title;
    const spoken = [];
    const watch = new MutationObserver(() => spoken.push(status.textContent));
    watch.observe(status, { childList: true });
    const sharp = [title(), one.viewer.look().softer];
    const words = 'At this size it may look a little blurred.';
    for (let at = 0; at < 6; at += 1) { one.viewer.do('in'); await wait(500); }
    check('softer.title', 'where the size asks for more pixels than allowed the zoom says so, and the program is told', sharp[0] === 'Size' && !sharp[1] && title() === `Size. ${words}` && one.seen.looks.at(-1).softer, [sharp, title(), one.seen.looks.at(-1)]);
    check('softer.once', 'and a reader hears it once', spoken.filter((said) => said.includes(words)).length === 1, spoken);
    one.viewer.do('actual');
    await wait(500);
    const back = title();
    one.choose('5');
    await wait(500);
    check('softer.again', 'and again only after it was sharp', back === 'Size' && spoken.filter((said) => said.includes(words)).length === 2, [back, spoken]);
  });

  await part('small', async () => {
    // A photo of 8,000 pixels, whole in a room of 700 by 500.
    const photo = () => mount(pages(1, { width: 8000, height: 5000 }), { look: { mode: 'all', zoom: 'page' } });
    const one = photo();
    await one.settled();
    const fit = one.zoom;
    const seen = [];
    const after = async (act) => { act(); await wait(250); seen.push([one.zoom, one.viewer.look().zoom]); };
    await after(() => one.press('-', { ctrlKey: true }));
    await after(() => one.press('-'));
    await after(() => one.viewer.do('out'));
    await after(() => one.wheel(100, { ctrlKey: true }));
    await after(() => { one.touch('touchstart', [[200, 200], [300, 200]]); one.touch('touchmove', [[230, 200], [270, 200]]); one.touch('touchend', [], [[230, 200]]); });
    check('small.out', 'a fit under a quarter is made no larger by zooming out, and stays the fit', fit < 10 && seen.every(([zoom, look]) => zoom === fit && look === 'page') && one.seen.looks.length === 0, [fit, seen, one.seen.looks]);
    const up = [fit];
    for (let at = 0; at < 8; at += 1) { one.viewer.do('in'); up.push(one.zoom); }
    check('small.in', 'it grows by the usual steps', up.every((zoom, at) => at === 0 || near(zoom, fit * 1.25 ** at, 1 + at / 3)), up);
    check('small.told', 'and the program is told a size a person can choose', one.seen.looks.every(({ zoom }) => zoom >= 0.25), one.seen.looks);
    const wheeled = photo();
    await wheeled.settled();
    wheeled.wheel(-100, { ctrlKey: true });
    await wait(250);
    check('small.wheel', 'by the wheel a tenth', near(wheeled.zoom, fit * 1.105, 1), [fit, wheeled.zoom]);
    wheeled.viewer.do('actual');
    for (let at = 0; at < 12; at += 1) wheeled.viewer.do('out');
    check('small.least', 'and from a larger size no further down than a quarter', wheeled.zoom === 25, wheeled.zoom);
  });

  await part('menu', async () => {
    const one = mount(pages(3));
    const answers = [];
    for (const [zoom, before, after] of [[1.1, '1', '1.25'], [0.3, '0.25', '0.5'], [4.4, '4', '5']]) {
      one.viewer.do('actual');
      one.choose('1');
      const menu = one.q('.dotab-viewer__zoom');
      for (let turn = 0; turn < Math.round(Math.abs(Math.log(zoom)) * 10); turn += 1) one.wheel(zoom > 1 ? -100 : 100, { ctrlKey: true });
      await wait(250);
      const place = menu.selectedOptions[0];
      answers.push([place.textContent, place.previousElementSibling?.value === before, place.nextElementSibling?.value === after]);
    }
    check('menu.place', 'a size of no entry stands among the others by its size, so that the arrows go on from it', answers.every(([, before, after]) => before && after), answers);
    one.choose('1.5');
    check('menu.entry', 'one that is an entry is that entry', one.q('.dotab-viewer__zoom').value === '1.5');
  });

  await part('touch', async () => {
    const one = mount(pages(6), { look: { mode: 'one', zoom: 3 } });
    await one.settled();
    const swipe = () => { one.touch('touchstart', [[400, 200]]); one.touch('touchend', [], [[200, 205]]); };
    swipe();
    const wide = one.number;
    one.viewer.do('fit-page');
    swipe();
    check('touch.swipe', 'a finger to the side moves over a page wider than the room, and turns one that is not', wide === 1 && one.number === 2, [wide, one.number]);
    const from = one.zoom;
    one.touch('touchstart', [[200, 200], [260, 200]]);
    one.touch('touchmove', [[170, 200], [290, 200]]);
    one.touch('touchend', [], [[170, 200]]);
    await wait(300);
    check('touch.pinch', 'two fingers twice as far apart make it twice as large', near(one.zoom, 2 * from, 2), [from, one.zoom]);
  });

  await part('left', async () => {
    let watching = 0;
    const { observe, disconnect } = ResizeObserver.prototype;
    ResizeObserver.prototype.observe = function (...how) { watching += 1; return observe.apply(this, how); };
    ResizeObserver.prototype.disconnect = function () { watching -= 1; return disconnect.call(this); };
    const heard = { add: 0, remove: 0 };
    const { addEventListener, removeEventListener } = window;
    window.addEventListener = function (...how) { heard.add += 1; return addEventListener.apply(this, how); };
    window.removeEventListener = function (...how) { heard.remove += 1; return removeEventListener.apply(this, how); };
    const one = mount(pages(6), { keys: window });
    await one.settled();
    one.viewer.destroy();
    ResizeObserver.prototype.observe = observe;
    ResizeObserver.prototype.disconnect = disconnect;
    window.addEventListener = addEventListener;
    window.removeEventListener = removeEventListener;
    one.seen.looks.length = 0;
    const taken = one.press('+', { ctrlKey: true }, document.body);
    check('left.nothing', 'no listener and no observer outlives the viewer', watching === 0 && heard.add === 1 && heard.remove === 1 && !taken && one.seen.looks.length === 0, { watching, heard, taken });
  });

  await part('bar', async () => {
    const over = [];
    for (const width of [300, 343, 360, 380, 381, 384, 392, 400, 401, 410, 430, 700]) {
      for (const count of [12, 1200]) {
        for (const mode of ['all', 'one']) {
          const one = mount({ ...pages(3), count }, { look: { mode, zoom: 'width' }, print: () => {}, labels: { ofPages: '/ {count}쪽' } }, { width, height: 400 });
          const bar = one.q('.dotab-viewer__bar');
          if (bar.scrollWidth > bar.clientWidth) over.push([width, count, mode, bar.scrollWidth - bar.clientWidth]);
          one.close();
          shown.pop();
        }
      }
    }
    check('bar.fits', 'the bar holds all its parts at every width', over.length === 0, over);
  });

  await part('media', async () => {
    const sound = document.createElement('audio');
    sound.autoplay = true;
    sound.preload = 'none';
    sound.src = document.querySelector('audio')?.src ?? window.viewerDemo.sound().src;
    let plays = 0;
    let pauses = 0;
    sound.addEventListener('play', () => { plays += 1; });
    const { pause } = sound;
    const one = mount({ kind: 'media', element: sound });
    const stands = await one.settled();
    await wait(400);
    check('media.waits', 'nothing plays by itself, whatever the element says', stands.pages === 1 && sound.paused && plays === 0 && !sound.autoplay, [stands, sound.paused, plays]);
    const letters = [];
    for (const [key, code] of [['ㅡ', 'KeyM'], ['m', 'KeyM'], ['M', 'KeyM'], ['ㄴ', 'KeyS']]) letters.push([one.press(key, { code }), sound.muted]);
    check('media.letters', 'its letters are heard with Hangul switched on', JSON.stringify(letters) === '[[true,true],[true,false],[true,true],[false,true]]', letters);
    sound.pause = function () { pauses += 1; return pause.call(this); };
    one.viewer.destroy();
    check('media.left', 'and a viewer that goes stops it', pauses === 1, pauses);
    const broken = document.createElement('video');
    broken.src = URL.createObjectURL(new Blob([new Uint8Array(200)], { type: 'video/mp4' }));
    const failed = mount({ kind: 'media', element: broken });
    const answer = await failed.settled();
    check('media.failed', 'a file that cannot be played says so', Boolean(answer.refused) && failed.q('[role="alert"]')?.textContent === 'This file cannot be played here.', [answer, failed.root.textContent]);
    const lists = document.createElement('video');
    const source = document.createElement('source');
    source.src = broken.src;
    lists.append(source);
    check('media.source', 'also where its source elements name it', Boolean((await mount({ kind: 'media', element: lists }).settled()).refused));
    check('media.empty', 'and an element without a file is refused', (await mount({ kind: 'media', element: document.createElement('video') }).settled()).refused === 'empty');
  });

  await frames();
  return { found, browser: navigator.userAgent };
}

if (new URL(import.meta.url).search === '?tell') {
  const told = await run().catch((error) => ({ found: [{ id: 'ran', says: 'the checks ran to their end', holds: false, saw: String(error?.stack ?? error) }], browser: navigator.userAgent }));
  await fetch('/viewer-checks', { method: 'POST', body: JSON.stringify(told) });
}
