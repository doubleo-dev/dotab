// The browser checks: the built demo driven in headless Chrome, for everything that only a
// browser can show (pointer drags, drop zones, the launcher's place, tabs kept mounted, the
// collapse as the viewport narrows, what a reload brings back). Run `npm run demo:build` first,
// then `npm run test:browser`, or name suites to run only those:
// `node test/browser/run.mjs links topics`. Results and pictures go to test/browser/out/.
import { readFileSync } from 'node:fs';

import { makeRecord, serveDemo, sleep, startChrome, startFirefox } from './lib.mjs';

const DESK_KEY = 'dotab.demo.desk.v1';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, by = 1) => Math.abs(a - b) <= by;

const rec = makeRecord();
const demo = await serveDemo();
const chrome = await startChrome();

async function open(path = '/', size = undefined) {
  const page = await chrome.newPage(size);
  await page.navigate(demo.base + path);
  return page;
}
const windows = (page) => page.evaluate('dt.windows()');
const stored = (page) => page.evaluate(`dt.stored(${JSON.stringify(DESK_KEY)})`);
const control = (windowId, title) => `document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-window__control[title="${title}"]')`;
/** Does one of a window's own actions, by its button or, in a narrow heading, by the entry of its menu. */
async function act(page, windowId, title) {
  if (await page.evaluate(`${control(windowId, title)} !== null`)) await page.evaluate(`${control(windowId, title)}.click()`);
  else {
    await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-window__drag-handle').click()`);
    await page.waitFor('the window\'s menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    await page.evaluate(`dt.all('.dotab-menu[data-menu="window"] .dotab-menu__item').find((entry) => entry.textContent === ${JSON.stringify(title)}).click()`);
  }
  await page.frames();
}
const inTab = (tabId, selector) => `dt.body(${JSON.stringify(tabId)}).querySelector(${JSON.stringify(selector)})`;

// The strip as it stands, and whether its tabs would fit with their glyphs with each of them in
// front in turn, laid out beside it in a copy of the row that has no button of a full strip.
const readStrip = (page, windowId = null) => page.evaluate(`(() => {
  const s = document.querySelector('${windowId === null ? '' : `.dotab-window[data-window-id="${windowId}"] `}.dotab-tab-strip'), bar = s.parentElement, copy = bar.cloneNode(true), twin = copy.querySelector('.dotab-tab-strip');
  copy.querySelectorAll('.dotab-tab-bar__scroll, .dotab-tab-bar__list').forEach((button) => button.remove());
  twin.classList.remove('dotab-tab-strip--names-alone');
  copy.style.cssText = 'position: fixed; top: 0; left: 0; visibility: hidden; width: ' + bar.getBoundingClientRect().width + 'px';
  s.closest('.dotab-desk').append(copy);
  const fits = [...twin.children].every((front) => {
    for (const tab of twin.children) tab.classList.toggle('dotab-tab-strip__tab--active', tab === front);
    return [...twin.children].reduce((sum, tab) => sum + tab.getBoundingClientRect().width, 0) <= twin.getBoundingClientRect().width + 0.25;
  });
  copy.remove();
  const glyphs = dt.all('.dotab-tab-strip__glyph', s).filter((glyph) => glyph.getClientRects().length > 0).length;
  return { alone: s.classList.contains('dotab-tab-strip--names-alone'), glyphs, tabs: s.children.length, fits, scrolls: s.scrollWidth > s.clientWidth + 1, buttons: !!bar.querySelector('.dotab-tab-bar__list'), windows: dt.windows().length };
})()`);
/** Whether a narrow heading's strip is as it should be: glyphs where there is room for them, else names alone. */
const stripHolds = (seen) => (seen.fits ? !seen.alone && seen.glyphs === seen.tabs && !seen.buttons : seen.alone && seen.glyphs === 0) && seen.scrolls === seen.buttons;

/** Ends a suite: nothing may have thrown, warned or failed to load while it ran. */
function quiet(page, id) {
  rec.check(`${id}.quiet`, 'nothing threw, warned or failed to load', page.problems.length === 0, page.problems);
}

const suites = {
  /* ── A first visit ─────────────────────────────────────────────────────────────────────── */
  async first() {
    const page = await open();
    const seen = await windows(page);
    rec.check('first.arrangement', 'a first visit shows the viewer with the notes behind it, the outline, and the tasks below it',
      same(seen.map((w) => w.titles), [['Warehouse handbook', 'Notes'], ['Outline'], ['Tasks']]), seen.map((w) => w.titles));

    const frame = await page.evaluate(`({ bar: dt.box(document.querySelector('.dotab-topbar')), frame: dt.box(document.querySelector('.dotab-frame')), plane: dt.box(document.querySelector('.dotab-plane')), inner: [innerWidth, innerHeight], scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] })`);
    rec.check('first.frame', 'the top bar is 48 pixels high, the frame fills the viewport and the page does not scroll',
      frame.bar.h === 48 && frame.frame.h === frame.inner[1] && frame.scroll[0] <= frame.inner[0] && frame.scroll[1] <= frame.inner[1], frame);

    const [left, top, bottom] = seen;
    rec.check('first.tiling', 'the windows tile the plane with a divider of 6 pixels between them and nothing over another',
      left.x === frame.plane.x && left.y === frame.plane.y && left.h === frame.plane.h
        && top.x - (left.x + left.w) === 6 && bottom.y - (top.y + top.h) === 6
        && top.x + top.w === frame.plane.x + frame.plane.w && bottom.y + bottom.h === frame.plane.y + frame.plane.h
        && top.w === bottom.w && near(left.w, top.w), { left, top, bottom, plane: frame.plane });

    rec.check('first.focus', 'the viewer is in front of its window and its window is the focused one',
      left.focused && !top.focused && !bottom.focused && left.active === left.tabs[0], seen.map((w) => [w.focused, w.active]));

    const links = await page.evaluate(`[...document.querySelectorAll('.dotab-tab-strip__tab')].map((t) => dt.link(t.dataset.tabId))`);
    rec.check('first.links', 'the viewer and the outline show one link group, named Amber, and the other tabs none',
      same(links, [{ slot: 0, name: 'Amber' }, null, { slot: 0, name: 'Amber' }, null]), links);
    const tips = await page.evaluate(`dt.all('.dotab-tab-strip__tab').map((t) => [t.querySelector('.dotab-tab-strip__title').textContent, t.querySelector('.dotab-tab-strip__select').getAttribute('title')])`);
    rec.check('first.tooltip', "every tab has its whole name for a tooltip, which a full strip may cut, and a tab named after what it shows its kind before it; a linked tab names its group after",
      same(tips, [['Warehouse handbook', 'Viewer: Warehouse handbook (Link group: Amber)'], ['Notes', 'Notes'], ['Outline', 'Outline (Link group: Amber)'], ['Tasks', 'Tasks']]), tips);

    const strips = await page.evaluate(`dt.windows().map((w) => { const strip = document.querySelector('.dotab-window[data-window-id="' + w.id + '"] .dotab-tab-strip'); return { role: strip.getAttribute('role'), tabs: dt.all('.dotab-tab-strip__tab', strip).map((t) => ({ role: t.getAttribute('role'), child: t.parentElement === strip, selected: t.getAttribute('aria-selected'), front: t.dataset.tabId === w.active })) }; })`);
    rec.check('first.strip-roles', 'every strip is a tab list holding its tabs, and the tab in front of its window is the one selected',
      strips.length === 3 && strips.every((s) => s.role === 'tablist' && s.tabs.length > 0 && s.tabs.every((t) => t.role === 'tab' && t.child && t.selected === String(t.front))), strips);
    const dividers = await page.evaluate(`dt.all('.dotab-divider').map((d) => ({ role: d.getAttribute('role'), orientation: d.getAttribute('aria-orientation'), focusable: d.tabIndex >= 0, value: [d.getAttribute('aria-valuenow'), d.getAttribute('aria-valuemin'), d.getAttribute('aria-valuemax')], name: d.getAttribute('aria-label'), ...dt.box(d) }))`);
    rec.check('first.divider-roles', 'every divider is a focusable separator that says which way it runs (upright between windows side by side), where it stands between its limits, and the window before it',
      dividers.length === 2 && dividers.every((d) => d.role === 'separator' && d.focusable && d.orientation === (d.h > d.w ? 'vertical' : 'horizontal') && same(d.value, ['50', '10', '90']))
        && same(dividers.map((d) => d.name), ['Size of Window 1: Warehouse handbook', 'Size of Window 2: Outline']), dividers);

    const bodies = await page.evaluate(`dt.all('.dotab-tab-body').map((b) => ({ id: b.dataset.tabId, hidden: b.hidden, drawn: getComputedStyle(b).display !== 'none', ...dt.box(b), header: dt.box(dt.windowOf(b.dataset.tabId).querySelector('.dotab-window__header')), window: dt.box(dt.windowOf(b.dataset.tabId)) }))`);
    rec.check('first.bodies-mounted', 'every open tab has a body, and only the tab in front of each window is shown and drawn',
      bodies.length === 4 && same(bodies.filter((b) => !b.hidden).map((b) => b.id), [left.active, top.active, bottom.active]) && bodies.every((b) => b.drawn === !b.hidden), bodies.map((b) => [b.id, b.hidden, b.drawn]));
    rec.check('first.bodies-placed', 'a shown body lies exactly over its window, below the header',
      bodies.filter((b) => !b.hidden).every((b) => b.x === b.window.x && b.w === b.window.w && b.y === b.window.y + b.header.h && b.h === b.window.h - b.header.h), bodies.filter((b) => !b.hidden));

    const skip = await page.evaluate(`(() => { const a = document.querySelector('.dotab-frame__skip-link'); return { text: a.textContent, href: a.getAttribute('href'), first: document.querySelector('.dotab-frame').firstElementChild === a, target: !!document.querySelector('main' + a.getAttribute('href')) }; })()`);
    rec.check('first.skip-link', 'the first thing in the frame is a link that skips to the content', skip.text === 'Skip to content' && skip.first && skip.target, skip);

    await page.shot('first-visit-dark');
    quiet(page, 'first');
    await page.close();
  },

  /* ── A dropdown of dotab's own ─────────────────────────────────────────────────────────── */
  async selects() {
    const page = await open();
    await page.evaluate(`(() => {
      const host = document.createElement('div');
      host.id = 'host';
      host.style.cssText = 'position: fixed; left: 300px; top: 300px; z-index: 30; background: var(--dotab-bg)';
      host.innerHTML = '<form><label>Kind <select name="kind" required><option value="">Choose</option><option value="a">Apple</option><option value="b" disabled>Banana</option><optgroup label="Others"><option value="c">Cherry</option><option value="d">Damson 26</option></optgroup></select></label><button type="submit">Save</button><button type="reset">Reset</button></form>';
      document.body.append(host);
      window.heard = [];
      host.addEventListener('change', (e) => heard.push('change ' + e.target.value));
      host.addEventListener('input', (e) => heard.push('input ' + e.target.value));
      host.firstChild.addEventListener('submit', (e) => { e.preventDefault(); heard.push('submit ' + new FormData(e.target).get('kind')); });
      window.stop = dotabSelect.ownSelects(host);
      window.kind = host.querySelector('select');
      window.button = () => host.querySelector('.dotab-select__button');
      window.list = () => document.querySelector('.dotab-select__list');
      window.state = () => ({ value: kind.value, shown: button().textContent, open: !!list(), active: list()?.querySelector('[data-active]')?.textContent ?? null, focus: document.activeElement === button() });
    })()`);
    const state = () => page.evaluate('state()');
    const heard = () => page.evaluate('heard.splice(0)');
    const press = async (...keys) => { for (const key of keys) await page.press(key); };
    const middle = async (what) => { const at = await page.evaluate(`${what}.getBoundingClientRect().toJSON()`); return [at.x + at.width / 2, at.y + at.height / 2]; };
    const click = async (what) => { const [x, y] = await middle(what); await page.mouse('mousePressed', x, y); await page.mouse('mouseReleased', x, y); };

    const boxes = await page.evaluate('({ a: dt.box(kind), b: dt.box(button()), name: button().getAttribute("aria-labelledby") !== null })');
    rec.check('selects.place', 'the button stands where the select was, with its size', same(boxes.a, boxes.b) && boxes.a.w > 40, boxes);
    const narrow = await page.evaluate(`(() => { const row = document.createElement('div'); row.style.cssText = 'display: flex; width: 20px'; row.innerHTML = '<select><option>Apple pie</option></select>'; host.append(row); const alone = row.firstChild.getBoundingClientRect().width; const taken = dotabSelect.ownSelect(row.firstChild); const now = row.querySelector('button').getBoundingClientRect().width; taken.release(); row.remove(); return [alone, now]; })()`);
    rec.check('selects.narrow', 'in a row with no room it is no narrower than the select was', near(narrow[0], narrow[1], 0.1) && narrow[0] > 40, narrow);
    const named = await page.accessibleName('button()');
    const names = [];
    for (const change of ["window.words = kind.closest('label').firstChild; words.data = '\uc885\ub958 '", "words.after(Object.assign(document.createElement('span'), { id: 'mark', textContent: '*' }))", "document.querySelector('#mark').setAttribute('aria-hidden', 'true')",
      "document.querySelector('#mark').removeAttribute('aria-hidden'); document.querySelector('#mark').hidden = true", "document.querySelector('#mark').hidden = false; document.querySelector('#mark').style.visibility = 'hidden'",
      "document.querySelector('#mark').remove(); words.data = 'Kind '"]) {
      await page.evaluate(`void (() => { ${change}; })()`);
      await page.frames();
      names.push(await page.accessibleName('button()'));
    }
    rec.check('selects.name-follows', "the name follows its label's words as they change, without what is hidden from a person", same(names, ['\uc885\ub958', '\uc885\ub958 *', '\uc885\ub958', '\uc885\ub958', '\uc885\ub958', 'Kind']), names);
    const both = [];
    for (const change of ["kind.id = 'kind'; document.querySelector('#host').append(Object.assign(document.createElement('label'), { id: 'far', htmlFor: 'kind', textContent: 'far' })); button().blur(); button().focus()", "document.querySelector('#far').firstChild.data = 'away'",
      "kind.setAttribute('aria-label', 'Called')", "kind.setAttribute('aria-labelledby', 'far')", "kind.removeAttribute('aria-labelledby'); kind.removeAttribute('aria-label'); document.querySelector('#far').remove(); button().blur(); button().focus(); button().blur()"]) {
      await page.evaluate(`void (() => { ${change}; })()`);
      await page.frames();
      both.push(await page.accessibleName('button()'));
    }
    rec.check('selects.name-of-two', 'a second label elsewhere is followed too, and aria-labelledby goes before aria-label', same(both, ['Kind far', 'Kind away', 'Called', 'away', 'Kind']), both);
    rec.check('selects.name', "it is named by the select's label, and by nothing of its choice", named === 'Kind', named);
    await click('button()');
    const opened = await page.evaluate('({ ...state(), rows: dt.all("[role=option]", list()).map((o) => [o.textContent, o.getAttribute("aria-selected"), o.getAttribute("aria-disabled")]), under: dt.box(list()).y >= dt.box(button()).y + dt.box(button()).h - 1, expanded: button().getAttribute("aria-expanded") })');
    rec.check('selects.opens', 'a press opens the list under it, with every option', opened.open && opened.under && opened.expanded === 'true' && opened.rows.length === 5 && same(opened.rows[2], ['Banana', 'false', 'true']), opened);
    await page.shot('select-open');
    await click('list().querySelector("[data-value=b]")');
    rec.check('selects.disabled', 'a disabled option is not chosen', (await state()).open && (await state()).value === '', await state());
    await click('list().querySelector("[data-value=c]")');
    const chosen = await state();
    rec.check('selects.chooses', 'a press on an option chooses it: the select says input, then change', chosen.value === 'c' && chosen.shown === 'Cherry' && !chosen.open && chosen.focus && same(await heard(), ['input c', 'change c']), chosen);

    await press('Enter', 'Home', 'ArrowDown', 'ArrowDown');
    const walked = await state();
    await press('Escape');
    const left = await state();
    rec.check('selects.keys', 'the arrows open and walk the list past a disabled option, and Escape leaves the value', walked.active === 'Cherry' && walked.value === 'c' && !left.open && left.focus && left.value === 'c' && same(await heard(), []), { walked, left });
    await press('Enter', 'End', 'Enter');
    rec.check('selects.enter', 'Enter opens and chooses, and submits nothing', (await state()).value === 'd' && same(await heard(), ['input d', 'change d']), await state());
    // On the closed control a name is chosen at once, and an arrow opens the list on the neighbour.
    await page.evaluate("kind.value = 'a'");
    await press('c');
    const typedClosed = await state();
    await press('ArrowDown');
    const below = await state();
    await press('Enter', 'ArrowUp');
    const over = await state();
    await press('Escape');
    rec.check('selects.closed-keys', 'closed, a letter chooses by the name without the list, and ArrowDown and ArrowUp open it with the neighbour in hand',
      typedClosed.value === 'c' && !typedClosed.open && below.open && below.active === 'Damson 26' && over.active === 'Cherry' && over.value === 'd' && same(await heard(), ['input c', 'change c', 'input d', 'change d']), { typedClosed, below, over });
    await press(' ', 'a');
    const found = await state();
    await press('Tab');
    const gone = await state();
    rec.check('selects.typing', 'a letter finds an option by its name; Tab closes, chooses nothing and goes on', found.active === 'Apple' && !gone.open && !gone.focus && gone.value === 'd', { found, gone });
    await click('button()');
    await click('document.querySelector(".dotab-topbar")');
    rec.check('selects.outside', 'a press outside closes it', !(await state()).open);

    await page.evaluate("kind.value = 'a'");
    const set = await state();
    await page.evaluate("kind.options[1].textContent = 'Apricot'; kind.append(new Option('Elder', 'e'))");
    await page.frames();
    const renamed = await state();
    const ways = await page.evaluate(`(() => { const out = [];
      kind.options[3].selected = true; out.push(button().textContent);
      kind.selectedIndex = 4; out.push(button().textContent);
      kind.options.selectedIndex = 1; out.push(button().textContent);
      return out; })()`);
    await page.evaluate("(() => { const o = new Option('Fig', 'f'); kind.append(o); o.selected = true; })()");
    await page.frames();
    ways.push(await page.evaluate('button().textContent'));
    await page.evaluate("kind.lastChild.remove(); kind.value = 'a'");
    rec.check('selects.every-way', 'the button follows option.selected, selectedIndex on the select and on its options, and an option added and chosen', same(ways, ['Cherry', 'Damson 26', 'Apricot', 'Fig']), ways);
    const views = [];
    for (const [what, undo] of [['kind.hidden = true', 'kind.hidden = false'], ["kind.style.display = 'none'", "kind.style.display = ''"]]) {
      await page.evaluate(what); await page.frames(); await page.frames();
      views.push(await page.evaluate('button().checkVisibility()'));
      await page.evaluate(undo); await page.frames(); await page.frames();
      views.push(await page.evaluate('button().checkVisibility()'));
    }
    rec.check('selects.hidden', 'a select hidden has no button in view, and has it again', same(views, [false, true, false, true]), views);
    await page.evaluate('kind.focus()');
    const focused = await state();
    await page.evaluate('kind.disabled = true');
    await page.frames();
    const off = await page.evaluate("(() => { const label = kind.closest('label'); label.classList.add('dotab-field'); const unseen = getComputedStyle(kind).opacity === '0'; label.classList.remove('dotab-field'); return button().disabled && unseen; })()");
    await page.evaluate('kind.disabled = false; kind.form.reset()');
    await sleep(50);
    rec.check('selects.truth', 'what a script does to the select shows: its value, its options, its focus, its state, its form put back',
      set.shown === 'Apple' && renamed.shown === 'Apricot' && focused.focus && off && (await state()).shown === 'Choose', { set, renamed, focused, off, now: await state() });
    await page.evaluate("document.querySelector('#host [type=submit]').click()");
    await page.frames();
    const refused = { ...await state(), said: await page.evaluate("(() => { const s = document.querySelector('.dotab-select__said'); return s && { words: s.textContent === kind.validationMessage && s.textContent !== '', under: Math.abs(dt.box(s).y - dt.box(button()).y - dt.box(button()).h) <= 6 }; })()") };
    const told = await page.evaluate("(() => { const s = document.querySelector('.dotab-select__said'), b = button(); return [b.getAttribute('aria-invalid'), (b.getAttribute('aria-describedby') ?? '').split(' ').includes(s.id), document.elementFromPoint(dt.box(s).x + 3, dt.box(s).y + 8)?.closest('button') === null]; })()");
    const name = await page.accessibleName('button()');
    const order = await page.evaluate(`(async () => {
      const form = kind.form, words = () => document.querySelector('.dotab-select__said')?.textContent ?? null, out = [];
      const prevented = []; form.addEventListener('invalid', (e) => setTimeout(() => prevented.push([e.target === kind ? 'kind' : e.target.id, e.defaultPrevented])), true);
      const ask = async (what) => { prevented.length = 0; document.activeElement.blur(); what(); await new Promise((done) => setTimeout(done, 50)); out.push([JSON.stringify(prevented), document.activeElement === button() ? 'kind' : document.activeElement.id]); };
      form.reset(); await new Promise((done) => setTimeout(done, 20));
      await ask(() => form.checkValidity()); out.push(words());
      const input = (id) => Object.assign(document.createElement('input'), { id, required: true });
      form.append(input('after')); await ask(() => form.requestSubmit()); out.push(words() !== null);
      form.reset(); await new Promise((done) => setTimeout(done, 20));
      form.prepend(input('before')); await ask(() => form.requestSubmit()); out.push(words());
      form.querySelectorAll('input').forEach((one) => one.remove()); form.requestSubmit();
      return out; })()`);
    rec.check('selects.refusal-order', "the browser's bubble is kept from the select: the first control refused has the keyboard, a field of the page before it is the browser's, and a mere question says nothing",
      name === 'Kind' && !name.includes(await page.evaluate("(() => { const was = kind.value; kind.value = ''; const words = kind.validationMessage; kind.value = was; return words; })()")) && same(order, [['[["kind",true]]', ''], null, ['[["kind",true],["after",true]]', 'kind'], true, ['[["before",false],["kind",true],["after",false]]', 'before'], null]), { name, order });
    await page.evaluate('button().focus()');
    await press('c');
    rec.check('selects.refusal', "a refused control is told as invalid and described by the words, which stand over nothing; a letter that chooses takes them away",
      same(told, ['true', true, true]) && await page.evaluate("kind.value !== '' ? !document.querySelector('.dotab-select__said') && !button().hasAttribute('aria-invalid') && !button().hasAttribute('aria-describedby') : 'the letter chose nothing'") === true, told);
    await page.evaluate("heard.length = 0; kind.value = 'c'; document.querySelector('#host [type=submit]').click()");
    rec.check('selects.form', 'the form is refused while the choice is missing, the keyboard on it and the browser\'s words under it, and sent with it', refused.focus && refused.said?.words && refused.said.under && same(await heard(), ['submit c']), refused);

    // A long list: pages, and nothing behind it moves by any key.
    await page.evaluate("(() => { const long = document.createElement('select'); long.id = 'long'; for (let n = 0; n < 60; n += 1) long.append(new Option('No ' + n, n)); const tall = document.createElement('div'); tall.id = 'tall'; tall.style.cssText = 'height: 120px; overflow: auto'; const room = document.createElement('div'); room.style.height = '900px'; tall.append(long, room); host.append(tall); })()");
    await page.frames();
    await page.evaluate("document.querySelector('#long').nextSibling.focus()");
    await press('Enter', 'PageDown');
    const rowAt = () => page.evaluate("Number(list().querySelector('[data-active]').dataset.value)");
    const down = await rowAt();
    await press('PageDown', 'PageUp');
    const back = await rowAt();
    await press('ArrowRight', 'ArrowLeft');
    await page.evaluate("for (const key of ['PageDown', 'End', 'ArrowDown']) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }))");
    rec.check('selects.pages', 'PageDown and PageUp go by a page of options, and no key moves what is behind the list', down > 3 && back === down && await page.evaluate("document.querySelector('#tall').scrollTop === 0 && !!list()"), { down, back });
    await press('Escape');
    await page.evaluate("document.querySelector('#tall').scrollTop = 600");
    await page.frames();
    await press('ArrowDown');
    await page.frames(); await page.frames();
    rec.check('selects.back-in-view', 'scrolled away with the keyboard on it, a control comes into view as a key opens it', await page.evaluate("!!list() && document.querySelector('#tall').scrollTop < 60"));
    await page.evaluate("document.querySelector('#tall').style.display = 'none'");
    await page.frames(); await page.frames();
    rec.check('selects.out-of-sight', 'a button taken out of sight takes its list along', await page.evaluate('!list()'));
    await page.evaluate("document.querySelector('#tall').style.display = ''; document.querySelector('#long').nextSibling.focus()");
    await press('Enter');
    await page.evaluate("document.querySelector('#host [type=submit]').focus()");
    rec.check('selects.blur', 'the keyboard gone elsewhere closes the list', await page.evaluate('!list()'));
    await page.evaluate("document.querySelector('#tall').remove()");

    // Near the foot of the page, in a dialog that cuts what stands out of it.
    await page.evaluate(`(() => { const d = document.createElement('dialog'); d.id = 'cut'; d.style.cssText = 'position: fixed; margin: 0; left: 500px; top: auto; bottom: 10px; width: 220px; height: 60px; overflow: hidden'; document.body.append(d); d.append(document.querySelector('#host form')); window.stopDialog = dotabSelect.ownSelects(d); d.showModal(); })()`);
    await page.frames();
    await page.evaluate("window.button = () => document.querySelector('#cut .dotab-select__button')");
    await click('button()');
    const above = await page.evaluate('({ list: dt.box(list()), button: dt.box(button()), top: document.elementFromPoint(dt.box(list()).x + 20, dt.box(list()).y + 15)?.className })');
    rec.check('selects.dialog', 'in a dialog the list is drawn over its edge, above the button where there is no room below', above.list.y + above.list.h <= above.button.y + 1 && above.top === 'dotab-select__option', above);
    await press('Escape');
    rec.check('selects.dialog-stays', 'Escape closes the list and not the dialog', await page.evaluate("!list() && document.querySelector('#cut').open"));
    // A dialog whose content scrolls in a box of its own.
    await page.evaluate("(() => { const d = document.querySelector('#cut'), box = document.createElement('div'), after = document.createElement('div'); d.style.height = '160px'; box.id = 'inner'; box.style.cssText = 'height: 100px; overflow: auto'; after.style.height = '600px'; box.append(d.querySelector('form'), after); d.append(box); })()");
    await click('button()');
    await page.evaluate("document.querySelector('#inner').scrollTop = 6");
    await page.frames();
    const followed = await page.evaluate("({ open: !!list(), gap: list() ? Math.min(Math.abs(list().getBoundingClientRect().top - button().getBoundingClientRect().bottom), Math.abs(list().getBoundingClientRect().bottom - button().getBoundingClientRect().top)) : null })");
    await page.evaluate("document.querySelector('#inner').scrollTop = 400");
    await page.frames();
    rec.check('selects.inner-scroll', "in a box that scrolls the list goes with its button, and closes once the button is out of the box", followed.open && followed.gap <= 1 && await page.evaluate("!list() && document.querySelector('#cut').open"), followed);

    // The box itself grown smaller, as with its window: no scroll says so.
    await page.evaluate("document.querySelector('#inner').scrollTop = 0; heard.length = 0; window.was = kind.value");
    await click('button()');
    const reopened = await page.evaluate('!!list()');
    await page.evaluate("document.querySelector('#inner').style.cssText = 'height: 0; overflow: hidden'; window.dispatchEvent(new Event('resize'))");
    rec.check('selects.inner-size', 'a box that no longer shows the button closes the list too, and nothing was chosen', reopened && await page.evaluate("!list() && kind.value === was && heard.length === 0 && document.querySelector('#cut').matches(':modal')"));
    await page.evaluate("document.querySelector('#inner').style.cssText = 'height: 100px; overflow: auto'");
    await page.evaluate("document.querySelector('#inner').scrollTop = 0; kind.dataset.enter = 'leave'; window.enters = []; document.querySelector('#cut').addEventListener('keydown', (e) => { if (e.key === 'Enter') enters.push(e.target === button()); }); button().focus(); heard.length = 0; kind.value = 'a'");
    await press('Enter');
    const leftAlone = await page.evaluate("({ open: !!list(), enters })");
    await press('ArrowDown', 'End', 'Enter');
    rec.check('selects.enter-left', "with data-enter=\"leave\" Enter on the closed control opens nothing and reaches the program; on an option it chooses, and goes no further",
      !leftAlone.open && same(leftAlone.enters, [true]) && await page.evaluate("!list() && kind.value === 'e' && enters.length === 1"), leftAlone);

    // A part of the page drawn anew, again and again, its list open: nothing of it stays.
    const left50 = await page.evaluate(`(async () => {
      const counts = new Map(), undo = [];
      for (const on of [document, window]) for (const [name, by] of [['addEventListener', 1], ['removeEventListener', -1]]) {
        const native = on[name];
        on[name] = function (type, ...rest) { counts.set(type, (counts.get(type) ?? 0) + by); return native.call(on, type, ...rest); };
        undo.push(() => { on[name] = native; });
      }
      const region = document.createElement('div'); document.querySelector('#cut').append(region);
      for (let turn = 0; turn < 50; turn += 1) {
        region.innerHTML = '<select><option>1</option><option>2</option></select>';
        await new Promise((done) => setTimeout(done));
        region.querySelector('.dotab-select__button').click();
        if (!list()) throw new Error('no list at ' + turn);
      }
      region.remove();
      await new Promise((done) => setTimeout(done));
      undo.forEach((one) => one());
      return { lists: dt.all('.dotab-select__list').length, listeners: [...counts].filter(([, count]) => count !== 0) };
    })()`);
    rec.check('selects.redrawn', 'fifty redraws with the list open leave no list and no listener', left50.lists === 0 && same(left50.listeners, []), left50);

    await page.evaluate('stop(); stopDialog()');
    rec.check('selects.release', 'given back, the select is as it was', await page.evaluate("kind.parentElement.tagName === 'LABEL' && !kind.hasAttribute('tabindex') && !kind.hasAttribute('aria-hidden') && kind.className === '' && !document.querySelector('#cut .dotab-select')"));
    const native = await page.evaluate("dt.all('select').filter((s) => !s.classList.contains('dotab-select__native') && s !== kind).length");
    rec.check('selects.own', 'dotab draws no select of the browser itself', native === 0, native);
    quiet(page, 'selects');
    await page.close();
  },

  /* ── Many dropdowns at once: one style pass, not one each ──────────────────────────────── */
  async many() {
    const page = await open();
    const seen = await page.evaluate(`(async () => {
      const N = 300, counted = { reads: 0, passes: 0 }; let dirty = true;
      // A read of a style or a box after a write is a pass over the page; a second read with nothing written between is none.
      const read = () => { counted.reads += 1; if (dirty) counted.passes += 1; dirty = false; };
      const native = window.getComputedStyle; window.getComputedStyle = (...all) => { read(); return native.call(window, ...all); };
      const wrap = (proto, name, before) => { const is = Object.getOwnPropertyDescriptor(proto, name), of = (f) => f && function (...all) { before(); return f.apply(this, all); };
        Object.defineProperty(proto, name, typeof is.value === 'function' ? { ...is, value: of(is.value) } : { ...is, get: before === read ? of(is.get) : is.get, set: before === read ? is.set : of(is.set) }); };
      for (const name of ['getBoundingClientRect', 'getClientRects', 'checkVisibility', 'clientWidth', 'clientHeight', 'scrollHeight']) wrap(Element.prototype, name, read);
      for (const name of ['offsetWidth', 'offsetHeight', 'innerText']) wrap(HTMLElement.prototype, name, read);
      const write = () => { dirty = true; };
      for (const name of ['setAttribute', 'removeAttribute', 'append', 'before', 'after', 'replaceChildren', 'replaceWith', 'remove', 'className', 'id']) wrap(Element.prototype, name, write);
      for (const name of ['appendChild', 'insertBefore', 'removeChild', 'textContent']) wrap(Node.prototype, name, write);
      for (const name of ['hidden', 'title', 'tabIndex']) wrap(HTMLElement.prototype, name, write);
      for (const name of ['add', 'remove', 'toggle']) wrap(DOMTokenList.prototype, name, write);
      wrap(HTMLButtonElement.prototype, 'disabled', write);
      const rows = () => Array.from({ length: N }, (_, n) => '<tr><td>' + (n % 3 === 0 ? '<label><span>Kind ' + n + '</span><span hidden>secret</span>' : '') + '<select ' + (n % 3 === 0 ? '' : 'aria-label="Kind ' + n + '"') + (n === 7 ? ' hidden' : '') + '><option>a</option><option>b</option></select>' + (n % 3 === 0 ? '</label>' : '') + '</td></tr>').join('');
      const host = document.createElement('div'); host.style.cssText = 'position: fixed; inset: 60px 0 0; overflow: auto; z-index: 30; background: var(--dotab-bg)';
      host.innerHTML = '<table><tbody>' + rows() + '</tbody></table>'; document.body.append(host);
      const quiet = async () => { for (let turn = 0; turn < 4; turn += 1) await new Promise((done) => requestAnimationFrame(() => setTimeout(done))); };
      await quiet();
      const out = {}, body = host.querySelector('tbody');
      const step = async (name, what) => { counted.reads = counted.passes = 0; const from = performance.now(); what(); await quiet(); out[name] = { ...counted, ms: Math.round(performance.now() - from) }; };
      let stop;
      await step('taken', () => { stop = dotabSelect.ownSelects(host); });
      const stands = () => { const all = [...host.querySelectorAll('select')], b = (n) => all[n].nextElementSibling; return [all.length, host.querySelectorAll('.dotab-select__button').length, b(0).getAttribute('aria-label'), b(1).getAttribute('aria-label'), b(7).hidden, b(8).hidden]; };
      out.first = stands();
      await step('swapped', () => { body.innerHTML = rows(); });
      out.second = stands();
      await step('synced', () => { for (const select of host.querySelectorAll('select')) dotabSelect.ownSelect(select).sync(); });
      await step('set', () => { for (const select of host.querySelectorAll('select')) { select.value = 'b'; select.classList.add('x'); } });
      out.shown = host.querySelectorAll('select')[299].nextElementSibling.textContent;
      stop(); host.remove();
      return out;
    })()`);
    const stood = [300, 300, 'Kind 0', 'Kind 1', true, false];
    rec.check('many.stands', 'of 300 selects in a table each has its button, its name and its place, taken over and swapped in', same(seen.first, stood) && same(seen.second, stood) && seen.shown === 'b', seen);
    const passes = ['taken', 'swapped', 'synced', 'set'].map((step) => [step, seen[step].passes, seen[step].ms]);
    rec.check('many.passes', '300 taken over, swapped, synced or set by a script ask for a few style passes, not for one each', passes.every(([, count, ms]) => count <= 6 && ms < 1500), passes);
    quiet(page, 'many');
    await page.close();
  },

  /* ── The rows of the lists under a finger ───────────────────────────────────────────────── */
  async rows() {
    const page = await chrome.newPage({ width: 1200, height: 900, touch: true });
    await page.navigate(demo.base + '/');
    const heights = (selector) => page.evaluate(`[...new Set(dt.all(${JSON.stringify(selector)}).map((row) => Math.round(row.getBoundingClientRect().height)))]`);
    const [left] = await windows(page);
    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    const launcher = await heights('.dotab-launcher__entry');
    await page.press('Escape');
    await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${left.id}"] .dotab-window__drag-handle').click()`);
    await page.waitFor("the window's menu", "!!document.querySelector('.dotab-menu')");
    const menu = await heights('.dotab-menu__item');
    await page.press('Escape');
    await page.evaluate("document.querySelector('.dotab-topbar .dotab-select__button').click()");
    const dropdown = await heights('.dotab-select__option');
    rec.check('rows.touch', 'under a finger no row of a list is lower than it was: 31 in the launcher, 29 in a menu; 40 in a dropdown', Math.min(...launcher) >= 31 && Math.min(...menu) >= 29 && Math.min(...dropdown) >= 40, { launcher, menu, dropdown });
    await page.close();
  },

  /* ── Touch as a mouse: data-dotab-touch="same" ─────────────────────────────────────────── */
  async touch() {
    // Every part of dotab's in view: its box, its type, what is drawn before and after it, and how far what can be pressed answers.
    const READ = `(() => {
      const two = (value) => Math.round(value * 100) / 100, out = [];
      for (const e of document.querySelectorAll('[class*="dotab-"]')) {
        if (!e.checkVisibility()) continue;
        const r = e.getBoundingClientRect(), s = getComputedStyle(e);
        const line = [e.getAttribute('class'), two(r.x), two(r.y), two(r.width), two(r.height), s.fontSize, s.padding, s.gap, s.zIndex];
        for (const part of ['::before', '::after']) {
          const p = getComputedStyle(e, part);
          if (p.content !== 'none') line.push(part, p.content, p.inset, p.width, p.height);
        }
        if (r.width > 0 && r.height > 0 && e.matches('button, select, input, [role="option"], [role="separator"], .dotab-divider, .dotab-tab-strip__tab, [class*="dotab-float__"]')) {
          const x = r.x + r.width / 2, y = r.y + r.height / 2;
          const walk = (dx, dy) => { let n = 0; while (n < 80 && e.contains(document.elementFromPoint(x + dx * n, y + dy * n))) n += 1; return n; };
          line.push('reach', walk(-1, 0), walk(1, 0), walk(0, -1), walk(0, 1));
        }
        out.push(line.join(' '));
      }
      return out;
    })()`;
    const press = (selector) => async (page) => {
      await page.waitFor(selector, `!!document.querySelector(${JSON.stringify(selector)})`);
      await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await page.frames();
    };
    const plus = press('.dotab-launcher__toggle');
    const inTwo = async (page) => { await act(page, (await windows(page))[0].id, 'Split right'); };
    const floats = (name) => async (page) => {
      await plus(page);
      await page.evaluate("dt.choose('controls')");
      await press(`[data-testid="controls-${name}-open"]`)(page);
    };
    // [the state, the page, its size, how it is reached, what of it touch draws otherwise without the switch]
    const states = [
      ['the desk', '/', { width: 1440, height: 900 }, async () => {}, 'dotab-window__header'],
      ['the launcher', '/', { width: 1440, height: 900 }, plus, 'dotab-launcher__entry'],
      ['a launcher of two levels', '/?launcher=nested', { width: 1440, height: 900 }, plus, 'dotab-launcher__entry'],
      ['a dropdown', '/', { width: 1440, height: 900 }, press('.dotab-topbar .dotab-select__button'), 'dotab-select__option'],
      ['narrow headings and dividers', '/?narrow=divide', { width: 1000, height: 800 }, inTwo, 'dotab-divider'],
      ["a narrow heading's menu", '/?narrow=divide', { width: 500, height: 800 }, press('.dotab-window__drag-handle'), 'dotab-menu__item'],
      ['the link control as a dot', '/vanilla.html?outside=dot', { width: 700, height: 640 }, async (page) => {
        await plus(page);
        await page.evaluate("dt.choose('counter')");
        // Into a group of its own first, for the pen beside it.
        await press('#link-place .dotab-link-control__dot')(page);
        await page.evaluate("dt.all('.dotab-menu__item').at(-1).click()");
        await page.frames();
        await press('#link-place .dotab-link-control__dot')(page);
      }, 'dotab-link-control__pen'],
      ['a floating dialog', '/', { width: 1440, height: 900 }, floats('dialog'), 'dotab-float__grip'],
      ['the file viewer', '/viewer.html', { width: 1000, height: 800 }, async (page) => { await page.waitFor('a page', "!!document.querySelector('.dotab-viewer__page canvas')"); }, 'dotab-viewer__button'],
    ];
    for (const [name, path, size, reach, part] of states) {
      const seen = async (touch, same) => {
        const page = await chrome.newPage({ ...size, touch });
        await page.navigate(demo.base + path + (same ? `${path.includes('?') ? '&' : '?'}touch=same` : ''), path.startsWith('/viewer') ? '.dotab-viewer__bar' : undefined);
        await page.waitFor('the page drawn', "!!document.querySelector('[class*=\"dotab-\"]')");
        await reach(page);
        await page.frames(); await page.frames();
        const coarse = await page.evaluate("matchMedia('(pointer: coarse)').matches");
        if (coarse !== touch) throw new Error(`the pointer is not what ${name} asked for`);
        const read = await page.evaluate(READ);
        await page.close();
        return read;
      };
      const mouse = await seen(false, false), same = await seen(true, true), finger = await seen(true, false);
      const other = (a, b) => a.map((line, at) => [line, b[at]]).filter(([one, two]) => one !== two);
      rec.check(`touch.${name.replace(/[^a-z]+/g, '-')}`, `${name}: under a finger with the switch every part is drawn and reached as with a mouse; without it touch has its own (${part})`,
        mouse.length > 0 && mouse.some((line) => line.includes(part)) && same.length === mouse.length && other(mouse, same).length === 0 && other(mouse, finger).length > 0,
        { parts: mouse.length, off: other(mouse, same).slice(0, 4), lengths: [mouse.length, same.length, finger.length], finger: other(mouse, finger).length });
    }
  },

  /* ── The launcher's keys ───────────────────────────────────────────────────────────────── */
  async keys() {
    const read = (page, root = 'document') => page.evaluate(`dt.all('.dotab-launcher__entry', ${root}).map((e) => [e.dataset.entryId ?? e.dataset.tabType, e.querySelector('.dotab-launcher__key')?.textContent ?? null, e.getAttribute('aria-keyshortcuts')])`);
    const say = (page, key, more = {}) => page.evaluate(`(() => { const e = new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true, ...${JSON.stringify(more)} }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; })()`);
    const chosen = (page) => page.evaluate('demoLog.chosen.map((c) => c.id)');
    const plus = "document.querySelector('.dotab-launcher__toggle')";

    const page = await open('/?launcher=nested');
    await page.evaluate(`${plus}.click()`);
    await page.waitFor('the menu', "document.querySelector('body > .dotab-launcher__menu') !== null");
    const drawn = await read(page);
    rec.check('keys.drawn', 'the entries show 1 to 6 in the order drawn, the children in their place, and tell them to a screen reader',
      same(drawn, ['projects', 'alpha', 'chogyeok', 'long', 'calculator', 'archive'].map((id, at) => [id, String(at + 1), String(at + 1)])), drawn);
    const room = await page.evaluate(`dt.all('.dotab-launcher__entry').map((e) => { const box = e.getBoundingClientRect(), key = e.querySelector('.dotab-launcher__key').getBoundingClientRect(), text = e.querySelector('.dotab-launcher__text').getBoundingClientRect(); return [Math.round(box.right - key.right), key.left >= text.right, key.top >= box.top && key.bottom <= box.bottom]; })`);
    rec.check('keys.room', "a key stands at its entry's end, beside its words and not over them, a long name too", room.every(([end, clear, inside]) => end === room[0][0] && clear && inside), room);
    const name = await page.accessibleName("document.querySelector('.dotab-launcher__entry[data-entry-id=\"calculator\"]')");
    rec.check('keys.name', "the key is no part of the entry's name", name === 'Calculator', name);
    await page.shot('launcher-keys');
    const refused = [await say(page, '2', { ctrlKey: true }), await say(page, '2', { altKey: true }), await say(page, '2', { metaKey: true }), await say(page, '2', { isComposing: true }), await say(page, '7')];
    await say(page, '2', { repeat: true });
    rec.check('keys.refused', 'with Ctrl, Alt or the command key, while composing, held down, or given to no entry, a key chooses nothing', !refused.some(Boolean) && same(await chosen(page), []) && await page.evaluate("document.querySelector('body > .dotab-launcher__menu') !== null"), refused);
    await page.evaluate("document.querySelector('.dotab-launcher__entry').focus()");
    await page.press('3');
    rec.check('keys.chooses', 'the key chooses its entry, once, and the menu closes', same(await chosen(page), ['chogyeok']) && await page.settles("document.querySelector('body > .dotab-launcher__menu') === null"), await chosen(page));

    // Opened by the mouse the menu leaves the keyboard on the "+".
    const at = await page.evaluate(`${plus}.getBoundingClientRect().toJSON()`);
    await page.mouse('mousePressed', at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse('mouseReleased', at.x + at.width / 2, at.y + at.height / 2);
    await page.waitFor('the menu', "document.querySelector('body > .dotab-launcher__menu') !== null");
    await page.press('5');
    rec.check('keys.from-the-plus', 'a menu opened by the mouse takes a key too', same(await chosen(page), ['chogyeok', 'calculator']), await chosen(page));
    await page.press('1');
    rec.check('keys.closed', 'with the menu closed a figure chooses nothing', same(await chosen(page), ['chogyeok', 'calculator']), await chosen(page));

    const [left] = await windows(page);
    await act(page, left.id, 'Split right');
    const inline = "document.querySelector('.dotab-launcher--inline')";
    await page.waitFor('the empty window', `${inline} !== null`);
    await page.press('1');
    const outside = await chosen(page);
    await page.evaluate(`${inline}.querySelector('.dotab-launcher__entry').focus()`);
    await page.press('6');
    const now = await chosen(page);
    rec.check('keys.inline', "an empty window's list shows the keys and takes them while the keyboard is in it, not from elsewhere",
      (await read(page, inline)).length === 6 && outside.length === 2 && same(now.slice(2), ['archive']), { outside, now });
    quiet(page, 'keys');
    await page.close();

    const figures = await open('/?launcher=figures');
    const showing = "document.querySelector('body > .dotab-launcher__menu') !== null";
    await figures.evaluate(`window.heard = []; addEventListener('keydown', (e) => heard.push(e.key)); ${plus}.focus(); ${plus}.click()`);
    await figures.waitFor('the menu', showing);
    rec.check('keys.twice', 'one entry listed twice shows the key of each of its places', same((await read(figures)).map((e) => e[1]), ['1', '2', '3', '4', '5']), await read(figures));
    const focus = "document.activeElement?.dataset.entryId ?? null";
    // Both within the time letters are read together.
    const typed = (...keys) => figures.evaluate(`(() => { for (const key of ${JSON.stringify(keys)}) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); return ${focus}; })()`);
    const named = [await typed('a', '3')];
    await sleep(800);
    named.push(await typed('p', '2', '6'));
    rec.check('keys.in-a-name', 'a figure right after letters that led to an entry is of its name, and opens no entry', same(named, ['a3', 'plan']) && await figures.evaluate(showing) && same(await chosen(figures), []), { named, chosen: await chosen(figures) });
    await sleep(800);
    // A figure that matches nothing, pressed again and again, each soon after the one before.
    await typed('p');
    for (let press = 0; press < 5 && await figures.evaluate(showing); press += 1) {
      await sleep(250);
      await typed('4');
    }
    rec.check('keys.wait-ends', 'a figure of no name does not begin the wait anew: pressed on, it opens its entry', same(await chosen(figures), ['twice']) && await figures.settles(`!(${showing})`), await chosen(figures));
    await figures.evaluate(`demoLog.chosen.length = 0; ${plus}.focus(); ${plus}.click()`);
    await figures.waitFor('the menu', showing);
    await figures.press('2');
    rec.check('keys.alone', 'the same figure by itself opens its entry', same(await chosen(figures), ['a1']) && await figures.settles(`!(${showing})`), await chosen(figures));
    const spot = await figures.evaluate(`${plus}.getBoundingClientRect().toJSON()`);
    await figures.mouse('mousePressed', spot.x + spot.width / 2, spot.y + spot.height / 2);
    await figures.mouse('mouseReleased', spot.x + spot.width / 2, spot.y + spot.height / 2);
    await figures.waitFor('the menu', showing);
    await figures.evaluate('heard.length = 0');
    await figures.press('9');
    await figures.press('5');
    rec.check('keys.no-further', "a key taken on the \"+\" goes no further to the program's page; one no entry has does", same(await figures.evaluate('heard'), ['9']) && same(await chosen(figures), ['a1', 'plan']), [await figures.evaluate('heard'), await chosen(figures)]);
    quiet(figures, 'keys.figures');
    await figures.close();

    const letters = await open('/?keys=letters');
    await letters.evaluate(`${plus}.click()`);
    await letters.waitFor('the menu', 'dt.menu() !== null');
    const byLetter = await read(letters);
    rec.check('keys.by-rule', "a program's own rule gives the keys of a launcher of types, and none past what it answers",
      same(byLetter.slice(0, 5).map((e) => e.slice(1)), [['N', 'n'], ['O', 'o'], ['P', 'p'], ['Q', 'q'], [null, null]]), byLetter);
    await letters.press('O');
    rec.check('keys.letter', 'a letter given as a key chooses its entry, in either case, before the name it begins', await letters.settles('dt.menu() === null') && (await windows(letters)).some((w) => w.focused && w.titles[w.tabs.indexOf(w.active)] === 'Tasks'), await windows(letters));
    await letters.close();

    const none = await open('/?keys=none');
    await none.evaluate(`${plus}.click()`);
    await none.waitFor('the menu', 'dt.menu() !== null');
    await none.press('1');
    rec.check('keys.none', 'a program can have none', (await read(none)).every((e) => e[1] === null && e[2] === null) && await none.evaluate('dt.menu() !== null'));
    await none.close();
  },

  /* ── The launcher ──────────────────────────────────────────────────────────────────────── */
  async launcher() {
    const page = await open();
    const [left, top, bottom] = await windows(page);
    const toggleOf = (windowId) => `document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-launcher__toggle')`;

    // Where the menu stands the first moment it is in the page: an observer of the document is
    // called before the browser paints again.
    await page.evaluate(`(() => {
      window.__firstMenu = null;
      const observer = new MutationObserver(() => {
        const menu = document.querySelector('body > .dotab-launcher__menu');
        if (menu === null) return;
        observer.disconnect();
        const toggle = ${toggleOf(top.id)}.getBoundingClientRect();
        window.__firstMenu = { menu: [dt.box(menu).x, dt.box(menu).y], toggle: [Math.round(toggle.left), Math.round(toggle.bottom)] };
      });
      observer.observe(document.body, { childList: true });
      return dt.openLauncher(${JSON.stringify(top.id)});
    })()`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    const placed = await page.evaluate(`({ menu: dt.menu(), toggle: ${toggleOf(top.id)}.getBoundingClientRect().toJSON() })`);
    rec.check('launcher.anchored', 'the menu opens under the "+" it was opened from',
      near(placed.menu.x, placed.toggle.left) && near(placed.menu.y, placed.toggle.bottom), { menu: [placed.menu.x, placed.menu.y], toggle: [placed.toggle.left, placed.toggle.bottom] });
    const firstSeen = await page.evaluate('window.__firstMenu');
    rec.check('launcher.placed-before-paint', 'and is there from the moment it is in the page, before it is first painted',
      firstSeen !== null && near(firstSeen.menu[0], firstSeen.toggle[0]) && near(firstSeen.menu[1], firstSeen.toggle[1]), firstSeen);
    rec.check('launcher.groups', 'the menu lists the types under their headings in the given order, without the two kept off it',
      same(placed.menu.groups, [
        { title: 'Work', entries: ['notes', 'tasks', 'controls'] },
        { title: 'Linked', entries: ['viewer', 'outline'] },
        { title: 'Checks', entries: ['pulse', 'fault', 'late', 'flaky'] },
      ]), placed.menu.groups);
    await page.shot('launcher-open');

    await page.evaluate(`dt.choose('pulse')`);
    await page.frames();
    let seen = await windows(page);
    rec.check('launcher.opens-here', 'a type chosen opens in the window whose "+" was pressed, in front and focused, and the menu closes',
      same(seen[1].titles, ['Outline', 'Pulse']) && seen[1].active === seen[1].tabs[1] && seen[1].focused && await page.evaluate('dt.menu() === null'), seen[1]);

    await page.evaluate(`dt.openLauncher(${JSON.stringify(top.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.press('Escape');
    rec.check('launcher.escape', 'Escape closes the menu', await page.settles('dt.menu() === null'));

    await page.evaluate(`dt.openLauncher(${JSON.stringify(top.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.mouse('mousePressed', left.x + 200, left.y + 400);
    await page.mouse('mouseReleased', left.x + 200, left.y + 400);
    rec.check('launcher.outside', 'a press outside the menu closes it', await page.settles('dt.menu() === null'));

    await page.evaluate(`dt.openLauncher(${JSON.stringify(bottom.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('notes')`);
    await page.frames();
    seen = await windows(page);
    const notes = seen.flatMap((w) => w.titles).filter((title) => title === 'Notes').length;
    rec.check('launcher.single-instance', 'a type that has one tab only is brought forward where it is, not opened again',
      notes === 1 && seen[0].titles[1] === 'Notes' && seen[0].active === seen[0].tabs[1] && seen[0].focused && !seen[2].titles.includes('Notes'), seen.map((w) => [w.titles, w.active, w.focused]));

    await page.evaluate(`dt.openLauncher(${JSON.stringify(bottom.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('viewer')`);
    await page.frames();
    seen = await windows(page);
    rec.check('launcher.multi-instance', 'a type that may have several tabs opens another each time',
      same(seen[2].titles, ['Tasks', 'Viewer']) && seen[2].focused, seen[2]);

    await page.evaluate(`dt.setValue(document.querySelector('.dotab-topbar__item select'), 'visitor')`);
    await page.frames();
    await page.evaluate(`dt.openLauncher(${JSON.stringify(top.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    const visitor = await page.evaluate('dt.menu().groups.map((g) => g.title)');
    rec.check('launcher.offers', 'a visitor is offered no check: what the launcher offers follows the program', same(visitor, ['Work', 'Linked']), visitor);
    await page.press('Escape');
    await page.evaluate(`dt.setValue(document.querySelector('.dotab-topbar__item select'), 'engineer')`);

    await page.evaluate(`${control(top.id, 'Split right')}.click()`);
    await page.frames();
    seen = await windows(page);
    const fresh = seen.find((w) => w.tabs.length === 0);
    const inline = fresh ? await page.evaluate(`(() => { const w = document.querySelector('.dotab-window[data-window-id="${fresh.id}"]'); return { inline: !!w.querySelector('.dotab-window__empty .dotab-launcher--inline .dotab-launcher__menu'), entries: dt.all('.dotab-window__empty .dotab-launcher__entry', w).length }; })()`) : null;
    rec.check('launcher.inline', 'a window just split open shows the launcher in its body', fresh !== undefined && inline.inline && inline.entries === 9, { fresh, inline });
    await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${fresh.id}"] .dotab-window__empty .dotab-launcher__entry[data-tab-type="controls"]').click()`);
    await page.frames();
    seen = await windows(page);
    rec.check('launcher.inline-opens', 'a type chosen there opens in that window',
      same(seen.find((w) => w.id === fresh.id)?.titles, ['Controls']), seen.map((w) => w.titles));
    await page.shot('controls-dark');

    // A strip whose tabs do not fit scrolls, and its "+" stands outside the scrolling part: tabs
    // enough for the strip to scroll, the strip scrolled to its end, and the menu opened there.
    const strip = `document.querySelector('.dotab-window[data-window-id="${top.id}"] .dotab-tab-strip')`;
    for (let opened = 0; opened < 12 && await page.evaluate(`${strip}.scrollWidth < ${strip}.clientWidth + 120`); opened += 1) {
      await page.evaluate(`dt.openLauncher(${JSON.stringify(top.id)})`);
      await page.waitFor('the menu', 'dt.menu() !== null');
      await page.evaluate(`dt.choose('pulse')`);
      await page.frames();
    }
    await page.evaluate(`${strip}.scrollLeft = ${strip}.scrollWidth`);
    await page.frames();
    await page.evaluate(`dt.openLauncher(${JSON.stringify(top.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    // Where the menu stands against its "+": under it, from its left edge or, near the right of
    // the viewport, with its right edge on the "+"'s; and inside the viewport either way.
    const anchor = (windowId) => page.evaluate(`(() => { const toggle = ${toggleOf(windowId)}.getBoundingClientRect(); const menu = dt.menu(); return { toggle: [Math.round(toggle.left), Math.round(toggle.right), Math.round(toggle.bottom)], menu: [menu.x, menu.x + menu.w, menu.y], inner: innerWidth }; })()`);
    const placedAt = (seen) => (near(seen.menu[0], seen.toggle[0]) || near(seen.menu[1], seen.toggle[1])) && near(seen.menu[2], seen.toggle[2]) && seen.menu[0] >= 0 && seen.menu[1] <= seen.inner;
    const under = `(() => { const toggle = ${toggleOf(top.id)}.getBoundingClientRect(); const menu = dt.menu(); return (Math.abs(menu.x - toggle.left) <= 1 || Math.abs(menu.x + menu.w - toggle.right) <= 1) && Math.abs(menu.y - toggle.bottom) <= 1; })()`;
    const atOpen = await anchor(top.id);
    await page.evaluate(`${strip}.scrollLeft -= 80`);
    await page.frames();
    const scrolled = await anchor(top.id);
    await page.viewport(1000, 900);
    await page.settles(under, 1000);
    const resized = await anchor(top.id);
    await page.press('Escape');
    await page.viewport(1440, 900);
    rec.check('launcher.follows', 'the "+" of a strip that scrolls stays where it is while the strip scrolls, and its menu follows it when the window is resized',
      placedAt(atOpen) && same(scrolled, atOpen) && placedAt(resized) && Math.abs(resized.toggle[0] - atOpen.toggle[0]) >= 40, { atOpen, scrolled, resized });

    // The rightmost window's "+" is near the right edge of the viewport.
    await page.viewport(1400, 900);
    const rightmost = (await windows(page)).reduce((a, b) => (b.x + b.w > a.x + a.w ? b : a));
    await page.evaluate(`dt.openLauncher(${JSON.stringify(rightmost.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    const edge = await anchor(rightmost.id);
    await page.press('Escape');
    rec.check('launcher.inside', 'opened from a "+" near the right of the viewport, the menu opens towards the left, its right edge on the "+"\'s, and stays inside the viewport',
      placedAt(edge) && near(edge.menu[1], edge.toggle[1]) && edge.toggle[0] + (edge.menu[1] - edge.menu[0]) > edge.inner - 4, edge);

    quiet(page, 'launcher');
    await page.close();
  },

  /* ── Windows ───────────────────────────────────────────────────────────────────────────── */
  async windows() {
    const page = await open();
    let seen = await windows(page);
    const [left, top] = seen;
    const notesId = left.tabs[1];
    const rendersBefore = await page.evaluate(`${inTab(notesId, '[data-testid="notes"]')}.dataset.renders`);

    await page.evaluate(`${control(left.id, 'Split right')}.click()`);
    await page.frames();
    seen = await windows(page);
    const halves = seen.filter((w) => w.y === left.y && w.x < top.x);
    rec.check('windows.split-right', 'Split right halves the window and puts an empty one to its right',
      // The boundary is in the middle; the half at the plane's edge keeps the half divider the other gives up.
      seen.length === 4 && halves.length === 2 && halves[0].id === left.id && halves[1].empty && halves[1].x === halves[0].x + halves[0].w + 6
        && near(halves[0].w + 6 + halves[1].w, left.w) && near(halves[0].w - halves[1].w, 3), halves);

    await page.evaluate(`${control(top.id, 'Split down')}.click()`);
    await page.frames();
    seen = await windows(page);
    const column = seen.filter((w) => w.x === top.x && w.y < top.y + top.h);
    rec.check('windows.split-down', 'Split down halves the window and puts an empty one below it',
      seen.length === 5 && column.length === 2 && column[1].empty && column[1].y === column[0].y + column[0].h + 6
        && near(column[0].h + 6 + column[1].h, top.h) && near(column[0].h - column[1].h, 3), column);

    // The first divider in the document is the root's: between the left half and the right.
    const divider = await page.evaluate(`dt.box(document.querySelector('.dotab-divider--row'))`);
    const plane = await page.evaluate(`dt.box(document.querySelector('.dotab-plane'))`);
    const rightBefore = (await windows(page)).find((w) => w.id === top.id);
    await page.mouse('mousePressed', divider.x + 3, divider.y + 200);
    await page.mouse('mouseMoved', divider.x + 83, divider.y + 200);
    await page.mouse('mouseMoved', divider.x + 153, divider.y + 200);
    await page.mouse('mouseReleased', divider.x + 153, divider.y + 200);
    await page.frames();
    let rightAfter = (await windows(page)).find((w) => w.id === top.id);
    rec.check('windows.resize', 'a divider dragged 150 pixels to the right moves the boundary by as much',
      near(rightAfter.x - rightBefore.x, 150, 2) && near(rightBefore.w - rightAfter.w, 150, 2), { before: rightBefore, after: rightAfter });

    const moved = await page.evaluate(`dt.box(document.querySelector('.dotab-divider--row'))`);
    await page.mouse('mousePressed', moved.x + 3, moved.y + 200);
    await page.mouse('mouseMoved', plane.x + plane.w + 500, moved.y + 200);
    await page.mouse('mouseReleased', plane.x + plane.w + 500, moved.y + 200);
    await page.frames();
    rightAfter = (await windows(page)).find((w) => w.id === top.id);
    rec.check('windows.resize-clamped', 'a divider dragged past the edge stops with a tenth of the split left to the other side',
      near(rightAfter.w, plane.w * 0.1 - 3, 2), { right: rightAfter, plane });

    const rendersAfter = await page.evaluate(`${inTab(notesId, '[data-testid="notes"]')}.dataset.renders`);
    rec.check('windows.no-render', 'splitting and resizing windows renders no surface again', rendersAfter === rendersBefore, { rendersBefore, rendersAfter });

    seen = await windows(page);
    const a = seen.find((w) => w.id === left.id);
    const b = seen.find((w) => w.id === top.id);
    await page.evaluate(`dt.drag(document.querySelector('.dotab-window[data-window-id="${a.id}"] .dotab-window__drag-handle'), document.querySelector('.dotab-window[data-window-id="${b.id}"]'))`);
    seen = await windows(page);
    const a2 = seen.find((w) => w.id === left.id);
    const b2 = seen.find((w) => w.id === top.id);
    rec.check('windows.swap', 'a window dragged by its handle onto another trades tabs with it, and the two keep their places',
      same(a2.titles, b.titles) && same(b2.titles, a.titles) && same([a2.x, a2.y, a2.w, a2.h], [a.x, a.y, a.w, a.h]) && same([b2.x, b2.y, b2.w, b2.h], [b.x, b.y, b.w, b.h]), { a, b, a2, b2 });

    const emptyOne = seen.find((w) => w.empty);
    await page.evaluate(`${control(emptyOne.id, 'Close window')}.click()`);
    await page.frames();
    const fewer = await windows(page);
    rec.check('windows.close', 'a window closed gives its room to its neighbour', fewer.length === seen.length - 1 && !fewer.some((w) => w.id === emptyOne.id), fewer.map((w) => w.id));

    const withTabs = fewer.find((w) => w.titles.includes('Tasks'));
    await page.evaluate(`${control(withTabs.id, 'Close window')}.click()`);
    await page.frames();
    const session = await stored(page);
    rec.check('windows.close-takes-tabs', 'the tabs of a closed window are closed with it',
      !session.tabs.some((tab) => tab.typeId === 'tasks') && !(await windows(page)).some((w) => w.titles.includes('Tasks')), session.tabs.map((tab) => tab.typeId));

    for (let rounds = 0; rounds < 8; rounds += 1) {
      const open_ = await windows(page);
      if (open_.length === 1 && open_[0].empty) break;
      await page.evaluate(`${control(open_[0].id, 'Close window')}.click()`);
      await page.frames();
    }
    const last = await windows(page);
    rec.check('windows.never-blank', 'closing every window leaves one empty window that offers the launcher',
      last.length === 1 && last[0].empty && await page.evaluate(`!!document.querySelector('.dotab-window__empty .dotab-launcher__menu')`), last);

    quiet(page, 'windows');
    await page.close();
  },

  /* ── Tabs ──────────────────────────────────────────────────────────────────────────────── */
  async tabs() {
    const page = await open();
    let seen = await windows(page);
    const [left, top, bottom] = seen;
    const [viewerId, notesId] = left.tabs;

    // What a person has set up in two tabs, to be found again after every move.
    await page.evaluate(`dt.select(${JSON.stringify(notesId)})`);
    await page.evaluate(`dt.setValue(${inTab(notesId, 'textarea')}, 'kept through every move')`);
    await page.evaluate(`${inTab(notesId, 'textarea')}.__mark = 'the same element'`);
    await page.evaluate(`dt.select(${JSON.stringify(viewerId)})`);
    await page.evaluate(`${inTab(viewerId, '[data-testid="viewer-lines"]')}.scrollTop = 420`);
    await page.frames();

    const dragged = await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(notesId)}), dt.tab(${JSON.stringify(viewerId)}))`);
    seen = await windows(page);
    rec.check('tabs.reorder', 'a tab dragged onto another of its strip takes that place', same(seen[0].tabs, [notesId, viewerId]), seen[0].tabs);
    rec.check('tabs.drag-payload', "a dragged tab's payload is of this desk's own type, and the plane lets the pointer through while it is dragged",
      dragged.types.length === 1 && /^application\/x-dotab-tab-[a-z0-9]+$/.test(dragged.types[0]) && dragged.dragging && await page.evaluate(`!document.querySelector('.dotab-plane--dragging')`), dragged);

    await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(notesId)}), document.querySelector('.dotab-window[data-window-id="${top.id}"] .dotab-tab-strip'))`);
    seen = await windows(page);
    rec.check('tabs.move', 'a tab dragged onto another window\'s strip moves there and comes to the front, and focus stays where it was',
      same(seen[1].tabs, [top.tabs[0], notesId]) && seen[1].active === notesId && same(seen[0].tabs, [viewerId]) && seen[0].focused, seen.map((w) => [w.tabs, w.active, w.focused]));

    let zone = await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(notesId)}), document.querySelector('.dotab-window[data-window-id="${bottom.id}"] .dotab-window__body'), 'right')`);
    seen = await windows(page);
    const split = seen.find((w) => w.tabs.includes(notesId));
    const beside = seen.find((w) => w.id === bottom.id);
    rec.check('tabs.drop-edge', 'a tab dropped on the right edge of a window splits it and takes the new half, focused',
      zone.zone === 'Split right' && seen.length === 4 && same(split.tabs, [notesId]) && split.focused && split.x === beside.x + beside.w + 6 && split.y === beside.y, { zone, split, beside });
    // The drop point lies over the tab in front of that window, and inside the zone lit for it.
    rec.check('tabs.drag-reaches-body', 'while a tab is dragged the browser finds the window body under the pointer: neither the tab body over it nor the lit zone takes the drag',
      zone.under === 'the target', zone);

    zone = await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(notesId)}), document.querySelector('.dotab-window[data-window-id="${left.id}"] .dotab-window__body'), 'centre')`);
    seen = await windows(page);
    rec.check('tabs.drop-centre', 'dropped on the middle it joins that window\'s strip, and the window it left empty goes',
      zone.zone === 'Move here' && seen.length === 3 && same(seen[0].tabs, [viewerId, notesId]) && seen[0].active === notesId, { zone, seen: seen.map((w) => w.tabs) });

    zone = await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(viewerId)}), document.querySelector('.dotab-window[data-window-id="${left.id}"] .dotab-window__body'), 'top')`);
    seen = await windows(page);
    const above = seen.find((w) => w.tabs.includes(viewerId));
    const below = seen.find((w) => w.id === left.id);
    rec.check('tabs.drop-own-window', 'a tab dropped on the top edge of its own window splits it upward',
      zone.zone === 'Split up' && seen.length === 4 && same(above.tabs, [viewerId]) && above.y + above.h + 6 === below.y && same(below.tabs, [notesId]), { zone, above, below });

    const kept = await page.evaluate(`({ mark: ${inTab(notesId, 'textarea')}.__mark, text: ${inTab(notesId, 'textarea')}.value, scroll: ${inTab(viewerId, '[data-testid="viewer-lines"]')}.scrollTop })`);
    rec.check('tabs.nothing-reset', 'through every move the notes are the same element with their text, and the viewer kept its place',
      kept.mark === 'the same element' && kept.text === 'kept through every move' && kept.scroll === 420, kept);

    const foreign = await page.evaluate(`(async () => {
      const data = new DataTransfer();
      data.setData('application/x-dotab-tab-another', 'window-1:tab-1');
      const body = document.querySelector('.dotab-window[data-window-id="${bottom.id}"] .dotab-window__body');
      const rect = body.getBoundingClientRect();
      const event = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data, clientX: rect.left + 20, clientY: rect.top + 60 });
      body.dispatchEvent(event);
      await new Promise((done) => setTimeout(done, 80));
      return { lit: !!document.querySelector('.dotab-window__drop-zone'), taken: event.defaultPrevented };
    })()`);
    rec.check('tabs.foreign-drag', 'a tab dragged from another desk lights no zone here and is not taken', !foreign.lit && !foreign.taken, foreign);

    await page.evaluate(`dt.close(${JSON.stringify(viewerId)})`);
    await page.frames();
    seen = await windows(page);
    rec.check('tabs.close-last', 'closing the only tab of a window beside others closes the window, and focus goes to the tab its neighbour shows',
      seen.length === 3 && seen[0].id === left.id && seen[0].focused && !seen.some((w) => w.tabs.includes(viewerId)), seen.map((w) => [w.id, w.tabs, w.focused]));

    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('controls')`);
    await page.frames();
    seen = await windows(page);
    const controlsId = seen[0].tabs[1];
    // A tab's body is its own scroll container: a place scrolled to is kept while another tab
    // is in front of it, and when the tab moves to another window.
    await page.viewport(1440, 500);
    await page.evaluate(`dt.body(${JSON.stringify(controlsId)}).scrollTop = 180`);
    await page.frames();
    const scrolledTo = await page.evaluate(`dt.body(${JSON.stringify(controlsId)}).scrollTop`);
    await page.evaluate(`dt.select(${JSON.stringify(notesId)})`);
    await page.frames();
    const whileHidden = await page.evaluate(`dt.body(${JSON.stringify(controlsId)}).hidden`);
    await page.evaluate(`dt.select(${JSON.stringify(controlsId)})`);
    await page.frames();
    const shownAgain = await page.evaluate(`dt.body(${JSON.stringify(controlsId)}).scrollTop`);
    await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(controlsId)}), document.querySelector('.dotab-window[data-window-id="${top.id}"] .dotab-tab-strip'))`);
    const movedTo = await page.evaluate(`dt.body(${JSON.stringify(controlsId)}).scrollTop`);
    await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(controlsId)}), document.querySelector('.dotab-window[data-window-id="${left.id}"] .dotab-tab-strip'))`);
    rec.check('tabs.scroll-kept', 'a tab keeps the place it was scrolled to behind another tab and in another window',
      scrolledTo === 180 && whileHidden && shownAgain === 180 && movedTo === 180, { scrolledTo, whileHidden, shownAgain, movedTo });
    await page.viewport(1440, 900);

    await page.evaluate(`dt.close(${JSON.stringify(controlsId)})`);
    await page.frames();
    seen = await windows(page);
    rec.check('tabs.close-neighbour', 'closing the tab in front brings its neighbour forward', same(seen[0].tabs, [notesId]) && seen[0].active === notesId, seen[0]);

    quiet(page, 'tabs');
    await page.close();
  },

  /* ── A desk that divides on a narrow screen, and a narrow window of a wide one ─────────── */
  async narrow() {
    const PLAIN = 'dotab.demo.plain.v1';
    const leaf = (id, tabIds, activeTabId = tabIds[0]) => ({ type: 'leaf', id, tabIds, activeTabId });
    const split = (id, direction, ratio, first, second) => ({ type: 'split', id, direction, ratio, first, second });
    const NAMES = { 'tab-1': 'Notes', 'tab-2': 'Count aisle 5, then every shelf', 'tab-3': 'Inbox', 'tab-4': 'Warehouse handbook', 'tab-5': 'Receiving and inspection', 'tab-6': 'Stocktake', 'tab-7': '초격차26-1' };
    // One, two and three windows; the third tree has divisions both ways.
    const TREES = {
      one: leaf('win-1', ['tab-1', 'tab-2', 'tab-3', 'tab-4', 'tab-5', 'tab-6', 'tab-7']),
      two: split('split-1', 'row', 0.4, leaf('win-1', ['tab-1', 'tab-2', 'tab-3']), leaf('win-2', ['tab-4', 'tab-5', 'tab-6', 'tab-7'])),
      three: split('split-1', 'row', 0.4, leaf('win-1', ['tab-1', 'tab-2']), split('split-2', 'column', 0.5, leaf('win-2', ['tab-3', 'tab-4']), leaf('win-3', ['tab-5', 'tab-6', 'tab-7']))),
    };
    /** The demo's desk with this tree; `control`: the page whose headings draw the link control. */
    const desk = async (tree, size, { control: linked = false, path = '?narrow=divide', only = Object.keys(NAMES), groups = linked, bare = [] } = {}) => {
      const page = await open(`${linked ? '/vanilla.html' : '/'}${path}`, size);
      const tabs = Object.entries(NAMES).filter(([id]) => only.includes(id)).map(([id, title], at) => ({ id, typeId: bare.includes(id) ? 'about' : linked ? 'counter' : 'pulse', title, state: linked && !bare.includes(id) ? { kind: 'counter', count: at } : null }));
      const linkGroups = groups ? [{ id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: null, members: ['tab-1', 'tab-4'], shared: { count: 0 } }] : [];
      await page.evaluate(`localStorage.setItem('${linked ? PLAIN : DESK_KEY}', ${JSON.stringify(JSON.stringify({ version: 1, tree, tabs, focusedTabId: 'tab-1', linkGroups }))})`);
      await page.reload();
      return page;
    };
    const treeOf = (page, key = DESK_KEY) => page.evaluate(`dt.stored('${key}').tree`);
    /** What the page and every heading show. */
    const look = (page) => page.evaluate(`(() => {
      const root = document.documentElement, plane = dt.box(document.querySelector('.dotab-plane'));
      return {
        page: [root.scrollWidth <= innerWidth, root.scrollHeight <= innerHeight, Math.round(document.querySelector('.dotab-frame').getBoundingClientRect().height) === innerHeight],
        stacked: document.querySelector('.dotab-desk').classList.contains('dotab-desk--stacked'), plane,
        windows: dt.all('.dotab-window').map((w) => {
          const box = dt.box(w), title = w.querySelector('.dotab-tab-strip__tab--active .dotab-tab-strip__title'), tab = title?.closest('.dotab-tab-strip__tab').getBoundingClientRect(), strip = w.querySelector('.dotab-tab-strip').getBoundingClientRect();
          const controls = dt.all('.dotab-window__control', w).map((c) => dt.box(c)), head = dt.box(w.querySelector('.dotab-window__header'));
          const link = w.querySelector('.dotab-window__link');
          // How high the tab in front, its close mark, the "+" and the menu control answer to a press.
          const answers = ['.dotab-tab-strip__tab--active .dotab-tab-strip__select', '.dotab-tab-strip__tab--active .dotab-tab-strip__close', '.dotab-launcher__toggle', '.dotab-window__control'].map((selector) => {
            const b = w.querySelector(selector);
            if (b === null) return 26;
            const r = b.getBoundingClientRect(), x = r.x + r.width / 2;
            return Array.from({ length: Math.round(r.height) }, (_, at) => b.contains(document.elementFromPoint(x, r.y + at + 0.5))).filter(Boolean).length;
          });
          return { id: w.dataset.windowId, ...box, answers, narrow: w.classList.contains('dotab-window--narrow'), head: head.h, controls: controls.map((c) => [c.w, c.h]), inside: controls.every((c) => c.x >= box.x && c.x + c.w <= box.x + box.w + 1),
            ...(title ? { name: title.getBoundingClientRect().width, whole: (() => { const probe = document.createElement('span'), s = getComputedStyle(title); for (const key of ['fontFamily', 'fontSize', 'fontWeight']) probe.style[key] = s[key]; probe.style.position = 'absolute'; probe.style.whiteSpace = 'nowrap'; probe.textContent = title.textContent; document.body.append(probe); const { width } = probe.getBoundingClientRect(); probe.remove(); return width; })(), cut: title.scrollWidth > title.clientWidth, front: [tab.left - strip.left, strip.right - tab.right] } : {}), strip: strip.width,
            link: link === null ? null : [Math.round(link.getBoundingClientRect().width), link.querySelectorAll('select, .dotab-link-control__pen').length], bodySideways: w.querySelector('.dotab-window__body').scrollWidth <= w.querySelector('.dotab-window__body').clientWidth };
        }),
      };
    })()`);
    const middle = (page, expression) => page.evaluate(`(() => { const r = ${expression}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const handleOf = (windowId) => `document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-window__drag-handle')`;
    const menuItems = (page) => page.evaluate(`dt.all('.dotab-menu[data-menu="window"] .dotab-menu__item').map((e) => ({ id: e.dataset.menuItem, label: e.textContent, h: Math.round(e.getBoundingClientRect().height), in: e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().right <= innerWidth }))`);
    const openMenu = async (page, windowId) => {
      await page.tap(...await middle(page, handleOf(windowId)));
      await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
      await page.frames();
    };
    const tapItem = async (page, id) => {
      await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="${id}"]').scrollIntoView({ block: 'nearest' })`);
      await page.tap(...await middle(page, `document.querySelector('.dotab-menu [data-menu-item="${id}"]')`));
    };

    /* Every size, with one, two and three windows, under a finger. */
    for (const [width, height] of [[360, 800], [485, 900], [485, 650], [600, 900], [767, 1000], [485, 350], [600, 360], [650, 485], [700, 400], [767, 485], [767, 650]]) {
      // Under 600 pixels whatever the height: a phone's keyboard may have taken half of it.
      const tall = height > width || width < 600;
      const seen = [];
      for (const [many, tree] of Object.entries(TREES)) {
        const page = await desk(tree, { width, height, touch: true });
        const shown = await look(page);
        const ids = ['win-1', 'win-2', 'win-3'].slice(0, Object.keys(TREES).indexOf(many) + 1);
        const { plane } = shown;
        const down = shown.windows.every((w, at) => near(w.x, plane.x) && near(w.w, plane.w) && (at === 0 || w.y > shown.windows[at - 1].y));
        const across = many === 'one' || (near(shown.windows[0].h, plane.h) && shown.windows[1].x > shown.windows[0].x && near(shown.windows[0].w, plane.w * 0.4 - 3, 2));
        const strips = [];
        for (const id of ids) strips.push(await readStrip(page, id));
        const holds = shown.page.every(Boolean) && shown.stacked === tall && same(shown.windows.map((w) => w.id), ids) && (tall ? down : across)
          && shown.windows.every((w) => w.narrow && w.head === 30 && w.controls.length === 1 && w.controls[0][0] >= 40 && w.controls[0][1] >= 24 && w.answers.every((high) => high >= 24 && high <= 29) && w.inside && w.front.every((room) => room >= -1) && w.name > 30)
          && strips.every(stripHolds) && same(await treeOf(page), tree);
        seen.push([many, holds, holds ? null : { shown, strips }]);
        quiet(page, `narrow.${width}x${height}-${many}`);
        if (many === 'two') await page.shot(`narrow-${width}x${height}`);
        await page.close();
      }
      rec.check(`narrow.${width}x${height}`, `at ${width} by ${height} one, two and three windows stand ${tall ? 'one below the other, each the whole width' : 'as they were divided'}; the page does not scroll, every heading has its front tab in view and its one control of 40 pixels' width, is 29 pixels high, and the session is as it was`,
        seen.every(([, holds]) => holds), seen.filter(([, holds]) => !holds));
    }

    /* Made wide, narrowed, and wide again; a divider dragged by a finger meanwhile. */
    const folding = await desk(TREES.three, { width: 1100, height: 800, touch: true });
    const wide = await look(folding);
    await folding.viewport(485, 900);
    const folded = await look(folding);
    const [x, y] = await middle(folding, `dt.all('.dotab-divider')[0]`);
    // Taken nine pixels above its middle, where a finger may land, and moved by 120.
    const reached = await folding.evaluate(`[-9, 0].map((by) => document.elementFromPoint(${x}, ${y} + by)?.className ?? null)`);
    await folding.swipe([x, y - 9], [x, y + 60], [x, y + 120]);
    const dragged = await look(folding);
    const ratio = (await treeOf(folding)).ratio;
    await folding.viewport(1100, 800);
    const unfolded = await look(folding);
    rec.check('narrow.folds', 'windows side by side stand one below the other on a narrow screen, a divider dragged there by a finger changes its own division, and wide again they stand side by side by that ratio',
      reached.every((name) => name === 'dotab-divider dotab-divider--column') && !wide.stacked && folded.stacked && folded.windows.every((w) => near(w.w, folded.plane.w)) && near(dragged.windows[0].h, folded.windows[0].h + 120, 3) && near(ratio, 0.4 + 120 / folded.plane.h, 0.01)
        && !unfolded.stacked && near(unfolded.windows[0].w, unfolded.plane.w * ratio - 3, 2) && near(unfolded.windows[0].h, unfolded.plane.h) && near(unfolded.windows[1].h, wide.windows[1].h), { reached, wide, folded, dragged, ratio, unfolded });
    quiet(folding, 'narrow.folds');
    await folding.close();

    /** Whether every split that follows stands by the shape of its room (nearly square room, either way). */
    const byShape = (node, w, h) => {
      if (node.type === 'leaf') return true;
      const across = node.direction === 'row', part = node.ratio;
      const stands = !node.id.startsWith('follow-') || (across ? w * 1.1 >= h : h * 1.1 >= w);
      return stands && byShape(node.first, across ? w * part : w, across ? h : h * part) && byShape(node.second, across ? w * (1 - part) : w, across ? h : h * (1 - part));
    };

    /* Every action of a heading, by a finger and by the keyboard. */
    const actions = await desk(TREES.two, { width: 485, height: 900, touch: true });
    await openMenu(actions, 'win-1');
    const offered = await menuItems(actions);
    const named = await actions.accessibleName(handleOf('win-1'));
    rec.check('narrow.menu', 'a tap on the control opens the window\'s menu, named after the window: split it in two, trade places, even, taller, shorter, close; each entry 40 pixels high, none that does not apply',
      same(offered.map((item) => item.id), ['split', 'swap:win-2', 'even', 'taller', 'shorter', 'close']) && offered.every((item) => item.h >= 40 && item.in) && offered[0].label === 'Split in two' && named === 'Menu of Window 1', { offered, named });
    await actions.shot('narrow-menu');
    await tapItem(actions, 'taller');
    const taller = (await treeOf(actions)).ratio;
    await openMenu(actions, 'win-1');
    await tapItem(actions, 'swap:win-2');
    const swapped = (await windows(actions)).map((w) => w.titles[0]);
    await openMenu(actions, 'win-1');
    await tapItem(actions, 'split');
    const three = await look(actions);
    const divided = await treeOf(actions);
    const empty = three.windows.length === 3 ? null : three;
    rec.check('narrow.actions', 'each does what it says: taller by a step, the places traded, the window split in two, one below the other, by a split that follows the shape of its room',
      near(taller, 0.45, 0.001) && same(swapped, ['Warehouse handbook', 'Notes']) && empty === null && three.windows.every((w) => near(w.w, three.plane.w)) && divided.id === 'split-1' && divided.direction === 'row' && (JSON.stringify(divided).match(/"follow-\d+","direction":"column"/g) ?? []).length === 1, { taller, swapped, divided, empty });
    const fresh = (await windows(actions)).find((w) => w.empty);
    await openMenu(actions, fresh.id);
    await tapItem(actions, 'close');
    const closed = await windows(actions);
    rec.check('narrow.close', 'and closed by the menu, the keyboard then on the tab in front of the desk', closed.length === 2 && await actions.evaluate(`document.activeElement?.getAttribute('role') === 'tab'`), closed);
    await actions.evaluate(`${handleOf('win-1')}.focus()`);
    await actions.press('Enter');
    await actions.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    await actions.frames();
    const first = await actions.evaluate('document.activeElement.dataset.menuItem');
    await actions.press('Enter');
    await actions.frames();
    const byKey = { windows: (await windows(actions)).length, back: await actions.evaluate(`document.activeElement === ${handleOf('win-1')}`) };
    rec.check('narrow.keyboard', 'by the keyboard Enter opens the menu on its first entry, Enter divides the window, and the control has the keyboard again', first === 'split' && byKey.windows === 3 && byKey.back, { first, byKey });
    await actions.evaluate(`dt.tab('tab-1').focus()`);
    await actions.press('F10', { shift: true });
    await actions.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="tab"]')`);
    const tabItems = await actions.evaluate(`dt.all('.dotab-menu[data-menu="tab"] .dotab-menu__item').map((e) => e.dataset.menuItem)`);
    rec.check('narrow.tab-menu', 'a tab\'s menu offers one split', same(tabItems.filter((id) => id.startsWith('split')), ['split']), tabItems);
    await actions.evaluate(`document.querySelector('.dotab-menu[data-menu="tab"] [data-menu-item="split"]').click()`);
    await actions.frames();
    const drop = await actions.evaluate(`dt.drag(dt.tab('tab-2'), document.querySelector('.dotab-window[data-window-id="win-2"] .dotab-window__body'), 'right')`);
    rec.check('narrow.drop', 'a tab dragged to the right edge of a body is offered the lower half', drop.zone === 'Split down', drop);
    // Unfolded, everything divided there stands side by side: the menu's splits and the tab dropped.
    const before = (await windows(actions)).map((w) => w.id);
    await actions.viewport(1300, 800);
    const opened = await look(actions);
    rec.check('narrow.unfolds', 'on a wide desk every division made there stands as the shape of its room has it, the windows in the same order', !opened.stacked && before.length === 5 && same(opened.windows.map((w) => w.id), before)
      && byShape(await treeOf(actions), opened.plane.w, opened.plane.h), { before, opened, tree: await treeOf(actions) });
    quiet(actions, 'narrow.actions');
    await actions.close();
    const landscape = await desk(TREES.one, { width: 767, height: 485, touch: true });
    await openMenu(landscape, 'win-1');
    const both = (await menuItems(landscape)).map((item) => item.id);
    await tapItem(landscape, 'split-right');
    const beside = await look(landscape);
    rec.check('narrow.split-right', 'on a narrow screen wider than tall a window divides both ways, and to the right by a tap', same(both, ['split-right', 'split-down', 'close']) && beside.windows.length === 2 && near(beside.windows[0].h, beside.plane.h), { both, beside });
    await landscape.close();

    /* The keyboard on a page that shrinks for it: nothing moves to the side, and all is back after. */
    const typing = await desk(TREES.two, { width: 485, height: 650, touch: true });
    const upright = await look(typing);
    await typing.viewport(485, 350);
    const typed = await look(typing);
    await typing.viewport(485, 650);
    rec.check('narrow.on-screen-keyboard', 'a page of 485 by 650 pixels cut to 350 by the on-screen keyboard keeps its windows one below the other, and has them as they were afterwards',
      typed.stacked && typed.windows[1].y > typed.windows[0].y && typed.windows.every((w) => near(w.w, typed.plane.w)) && typed.page.every(Boolean) && same(await look(typing), upright), { upright, typed });
    await typing.close();

    /* Two windows of 240 pixels beside a third, the link control in their headings. */
    for (const linked of [false, true]) {
      const page = await desk(split('split-1', 'row', 0.36, leaf('win-1', ['tab-1', 'tab-2', 'tab-3']), split('split-2', 'row', 0.56, leaf('win-2', ['tab-7', 'tab-4', 'tab-5']), leaf('win-3', ['tab-6']))), { width: 700, height: 400, touch: true }, { control: linked });
      const tiny = await look(page);
      const reached = await page.evaluate(`dt.all('.dotab-window').slice(0, 2).map((w) => ['.dotab-launcher__toggle', '.dotab-window__drag-handle', ...(${linked} ? ['.dotab-link-control__button'] : []), '.dotab-tab-bar__list'].map((selector) => { const b = w.querySelector(selector); if (!b) return selector; const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }))`);
      rec.check(`narrow.tiny${linked ? '-linked' : ''}`, `two windows of 240 pixels${linked ? ', the link control in each,' : ''} show the whole name of their tab in front, of five Latin letters or of seven signs of Hangul and digits, and every button of the heading, each reached at its middle`,
        tiny.windows.length === 3 && tiny.windows.slice(0, 2).every((w) => w.w <= 240 && w.inside && w.whole <= w.name + 0.001 && w.front.every((room) => room >= -1)) && tiny.page.every(Boolean) && reached.flat().every((one) => one === true)
          && (!linked || tiny.windows.every((w) => same(w.link, [33, 0]))), { tiny, reached });
      await page.shot(`narrow-tiny${linked ? '-linked' : ''}`);
      quiet(page, 'narrow.tiny');
      await page.close();
    }
    const blank = await desk(split('split-1', 'row', 0.58, leaf('win-1', Object.keys(NAMES)), { type: 'leaf', id: 'win-2', tabIds: [], activeTabId: null }), { width: 600, height: 400, touch: true });
    rec.check('narrow.empty', 'an empty window of 240 pixels lists what it opens without a sideways scroll', await blank.evaluate(`(() => { const e = document.querySelector('.dotab-window__empty'); return e.scrollWidth <= e.clientWidth; })()`), null);
    await blank.close();

    /* An item opened beside its list. */
    const list = async (size) => {
      const page = await open('/?narrow=divide', size);
      await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify({ version: 1, tree: leaf('win-1', ['tab-1']), tabs: [{ id: 'tab-1', typeId: 'tasks', title: null, state: null }], linkGroups: [], focusedTabId: 'tab-1' }))})`);
      await page.reload();
      return page;
    };
    const show = async (page, task) => {
      const button = `dt.body('tab-1').querySelector('[data-testid="task-show-${task}"]')`;
      await page.waitFor('the list', `!!${button}`);
      await page.evaluate(`${button}.scrollIntoView({ block: 'nearest' })`);
      await page.tap(...await middle(page, button));
      await page.frames();
      return look(page);
    };
    /* The page zoomed: its size changes, its shape does not, and no division turns. */
    for (const from of [[720, 1062], [806, 1189]]) {
      const page = await list({ width: from[0], height: from[1], touch: true });
      const seen = [];
      const place = async (at) => {
        const [one, two] = await windows(page);
        seen.push([at, two.y > one.y && near(two.x, one.x) ? 'below' : two.x > one.x && near(two.y, one.y) ? 'beside' : 'neither']);
      };
      await show(page, 't1');
      await place('pressed');
      for (const [width, height] of [[806, 1189], [1067, 1573], [1194, 1761], [720, 1062], [540, 797], [806, 1189]]) {
        await page.viewport(width, height);
        await place(`${width}x${height}`);
      }
      // The on-screen keyboard of a page that shrinks for it, while somebody types and after.
      await page.evaluate(`document.body.append(Object.assign(document.createElement('input'), { id: 'typed', style: 'position: fixed; top: 0' })), document.querySelector('#typed').focus()`);
      await page.viewport(806, 620);
      await place('typing');
      // The field left and something else pressed, with the keyboard still up.
      await page.evaluate(`document.querySelector('#typed').remove()`);
      await place('left');
      await page.evaluate(`dt.tab('tab-1').click()`);
      await page.frames();
      await show(page, 't2');
      await place('pressed under the keyboard');
      await page.evaluate(`dt.all('.dotab-tab-strip__close').at(-1).click()`);
      await page.frames();
      await show(page, 't3');
      await place('opened under the keyboard');
      await page.viewport(806, 1189);
      await place('typed');
      const upright = seen.map(([, stands]) => stands);
      await page.viewport(1189, 806);
      await place('on its side');
      rec.check(`narrow.zoom-${from[0]}`, `an item opened below its list at ${from[0]} by ${from[1]} stays below as the page is zoomed and while the on-screen keyboard is up, and stands beside it once the screen is turned`,
        upright.every((stands) => stands === 'below') && seen.at(-1)[1] === 'beside', seen);
      quiet(page, 'narrow.zoom');
      await page.close();
    }
    for (const [width, height, below] of [[485, 900, true], [485, 650, true], [360, 800, true], [640, 660, true], [767, 650, false], [650, 485, false]]) {
      const page = await list({ width, height, touch: true });
      const once = await show(page, 't1');
      const focused = await page.evaluate(`dt.windows().map((w) => w.focused)`);
      const twice = await show(page, 't2');
      const session = await stored(page);
      await page.viewport(1100, 800);
      const open_ = await windows(page);
      rec.check(`narrow.beside-${width}x${height}`, `at ${width} by ${height} an item tapped opens ${below ? 'below' : 'beside'} its list, half of it, focused and linked, the next one shows there, and on a wide desk the two stand side by side`,
        once.windows.length === 2 && twice.windows.length === 2 && session.tree.direction === (below ? 'column' : 'row') && /^follow-/.test(session.tree.id) && open_[1].x > open_[0].x && near(open_[0].h, open_[1].h) && session.tree.ratio === 0.5 && same(focused, [false, true]) && session.tabs.length === 2
          && (below ? twice.windows[1].y > twice.windows[0].y && near(twice.windows[1].w, twice.plane.w) : twice.windows[1].x > twice.windows[0].x)
          && session.linkGroups[0].id === 'beside-1' && session.linkGroups[0].shared.taskId === 't2', { once, twice, session, focused });
      quiet(page, 'narrow.beside');
      if (width === 485 && height === 900) await page.shot('narrow-beside');
      await page.close();
    }
    const small = await list({ width: 767, height: 390, touch: true });
    await small.viewport(390, 420);
    const under = await show(small, 't1');
    rec.check('narrow.beside-floor', 'under the least size the program names nothing opens beside: the item is a tab', under.windows.length === 1 && (await windows(small))[0].tabs.length === 2, under);
    await small.close();
    // The second kind of a list's items stands where the first does.
    const kinds = await desk(leaf('win-1', ['tab-1']), { width: 485, height: 900, touch: true }, { control: true, only: ['tab-1'], groups: false });
    const pressKind = async (typeId, alongside) => {
      await kinds.evaluate(`plainDemo.tabs['tab-1'].openListItem({ typeId: '${typeId}', alongside: ['${alongside}'], shared: () => ({ count: 1 }), name: 'Counters', steps: [{ from: 400, share: 0.5 }] })`);
      await kinds.frames();
      return windows(kinds);
    };
    const kindOne = await pressKind('counter', 'about');
    const kindTwo = await pressKind('about', 'counter');
    rec.check('narrow.alongside', 'an item of a second kind opens in the window below, where the first stands, and nothing divides again', kindOne.length === 2 && kindTwo.length === 2 && kindTwo[1].tabs.length === 2 && kindTwo[1].y > kindTwo[0].y && kindTwo[1].focused, { kindOne, kindTwo });
    await kinds.close();

    /* A narrow window of a wide desk, with a mouse: the same heading, by its own width. */
    for (const linked of [false, true]) {
      const page = await desk(TREES.two, { width: 1440, height: 900 }, { control: linked, path: '?narrow=headings' });
      const wrong = [], states = new Set();
      await page.evaluate(`window.__errors = []; window.addEventListener('error', (event) => __errors.push(event.message))`);
      for (let share = 0.16; share <= 0.55; share += 0.03) {
        const plane = await page.evaluate(`dt.box(document.querySelector('.dotab-plane'))`);
        const [fromX, fromY] = await middle(page, `document.querySelector('.dotab-divider')`);
        await page.mouse('mousePressed', fromX, fromY);
        await page.mouse('mouseMoved', plane.x + plane.w * share, fromY);
        await page.mouse('mouseReleased', plane.x + plane.w * share, fromY);
        await page.frames();
        const [one] = (await look(page)).windows;
        const fronts = [];
        for (const tab of ['tab-1', 'tab-2', 'tab-3', 'tab-1']) {
          await page.evaluate(`dt.select('${tab}')`);
          await page.frames();
          fronts.push(await readStrip(page, 'win-1'));
        }
        const model = plane.w * await page.evaluate(`dt.stored('${linked ? PLAIN : DESK_KEY}').tree.ratio`);
        const right = one.narrow === (model < 600) && one.controls.length === (one.narrow ? 1 : 4) && (!linked || same(one.link?.[1], one.narrow ? 0 : 2) && (!one.narrow || one.link[0] === 33))
          && fronts.every((seen) => (one.narrow ? stripHolds(seen) : !seen.alone && seen.glyphs === 3)) && new Set(fronts.map((seen) => seen.alone)).size === 1;
        states.add(`${one.narrow} ${fronts[0].alone}`);
        if (!right) wrong.push({ share, model, one, fronts });
      }
      const errors = await page.evaluate('__errors');
      rec.check(`narrow.wide-desk${linked ? '-linked' : ''}`, `on a desk of 1,440 pixels a window under 600 has the narrow heading${linked ? ', its link control one button,' : ''} and names alone exactly while its tabs would not fit with their glyphs, whichever is in front; a wider one has every control and its glyphs`,
        wrong.length === 0 && errors.length === 0 && ['true true', ...(linked ? [] : ['true false']), 'false false'].every((state) => states.has(state)), { wrong: wrong.slice(0, 2), states: [...states], errors });
      quiet(page, 'narrow.wide-desk');
      await page.close();
    }

    /* A program that stacks on a wide screen too: a wide heading has one split button. */
    const tower = await desk(TREES.one, { width: 1300, height: 900 }, { path: '?narrow=stack' });
    const towerButtons = await tower.evaluate(`dt.all('.dotab-window__control').map((c) => c.getAttribute('aria-label'))`);
    await tower.evaluate(`${control('win-1', 'Split in two')}?.click()`);
    await tower.frames();
    const towerLook = await windows(tower);
    rec.check('narrow.stacked-wide', 'on a wide desk a program stacks, a window has one button to split it in two, by a split that follows and stands down', same(towerButtons, ['Move window', 'Split in two', 'Close window']) && towerLook.length === 2 && towerLook[1].y > towerLook[0].y && (await treeOf(tower)).direction === 'column' && /^follow-/.test((await treeOf(tower)).id), { towerButtons, towerLook });
    await tower.close();

    /* The checks of `windows` and `entries` whose windows are narrow, with narrow headings: by the menu. */
    const twins = await open('/?narrow=headings');
    const [, right] = await windows(twins);
    await act(twins, right.id, 'Split right');
    const halved = await windows(twins);
    const blankOne = halved.find((w) => w.empty);
    await act(twins, blankOne.id, 'Close window');
    const fewer = await windows(twins);
    rec.check('narrow.close-by-menu', 'a narrow window closed by its menu gives its room to its neighbour', halved.length === 4 && blankOne.controls === 1 && fewer.length === 3 && near(fewer.find((w) => w.id === right.id).w, right.w), { halved, fewer });
    await act(twins, fewer.find((w) => w.titles.includes('Tasks')).id, 'Close window');
    const closedTabs = !(await stored(twins)).tabs.some((tab) => tab.typeId === 'tasks');
    for (let rounds = 0; rounds < 8; rounds += 1) {
      const [one, ...others] = await windows(twins);
      if (others.length === 0 && one.empty) break;
      await act(twins, one.id, 'Close window');
    }
    const lastOne = await windows(twins);
    rec.check('narrow.close-all', 'the tabs of a closed window are closed with it, and closing every window leaves one empty window that offers the launcher', closedTabs && lastOne.length === 1 && lastOne[0].empty && await twins.evaluate(`!!document.querySelector('.dotab-window__empty .dotab-launcher__menu')`), lastOne);
    quiet(twins, 'narrow.twins');
    await twins.close();
    const ragged = await open('/?launcher=ragged&narrow=headings');
    const raggedId = (await windows(ragged))[1].id;
    await act(ragged, raggedId, 'Split right');
    await act(ragged, raggedId, 'Split down');
    rec.check('narrow.ragged', 'a window divided to the right and down by its menu has two empty neighbours that list the launcher\'s good rows', (await windows(ragged)).length === 5 && same(await ragged.evaluate(`dt.all('.dotab-window__empty').map((w) => dt.all('.dotab-launcher__entry', w).length)`), [2, 2]), await windows(ragged));
    await ragged.close();

    /* Without the option nothing of a heading, a menu or a divider is what it was not. */
    for (const [touch, width] of [[false, 1000], [true, 1000], [true, 600]]) {
      const page = await desk(TREES.two, { width, height: 700, touch }, { path: '?collapse=never' });
      const plainLook = await look(page);
      await page.evaluate(`${handleOf('win-1')}.click()`);
      await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
      const plainMenu = await menuItems(page);
      const divider = await page.evaluate(`getComputedStyle(document.querySelector('.dotab-divider'), '::before').content`);
      rec.check(`narrow.off-${width}${touch ? '-touch' : ''}`, `a desk without the option has four controls in a window of ${width === 600 ? 'some 230' : 'some 380'} pixels${touch ? ', under a finger too' : ''}, its glyphs, menu entries of ${touch ? 31 : 27} pixels and a divider that is its bar`,
        plainLook.windows.every((w) => !w.narrow && w.controls.length === 4 && w.head < 40) && (await readStrip(page, 'win-1')).glyphs === 3 && plainMenu.every((item) => item.h === (touch ? 31 : 27)) && plainMenu[0].id === 'swap:win-2' && divider === 'none', { plainLook, plainMenu, divider });
      await page.close();
    }

    /* The keyboard on a control that goes as the heading takes its other form. */
    const keys = await desk(TREES.one, { width: 1100, height: 800 }, { control: true });
    const focusOn = () => keys.evaluate(`document.activeElement.closest('.dotab-window')?.dataset.windowId + ' ' + (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent)`);
    await keys.evaluate(`${control('win-1', 'Split right')}.focus()`);
    await keys.press('Enter');
    await keys.frames();
    const toMenu = await focusOn();
    await keys.press('F6');
    const byF6 = await keys.evaluate(`document.activeElement.closest('.dotab-window')?.dataset.windowId`);
    await keys.evaluate(`${handleOf('win-1')}.focus()`);
    rec.check('narrow.focus-split', 'Enter on "Split right" of a window whose halves are both narrow leaves the keyboard on the menu that holds the action, and F6 goes on from there', toMenu === 'win-1 Menu of Window 1' && byF6 !== undefined && byF6 !== 'win-1', { toMenu, byF6 });
    // Closed by its menu, the other window; then the browser's window narrowed and widened.
    const otherId = (await windows(keys)).find((w) => w.empty).id;
    await keys.evaluate(`${handleOf(otherId)}.focus()`);
    await keys.press('Enter');
    await keys.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    await keys.frames();
    await keys.press('End');
    await keys.press('Enter');
    await keys.frames();
    const afterClose = [await keys.evaluate(`document.activeElement.getAttribute('role')`), (await windows(keys)).length, (await windows(keys))[0].controls];
    rec.check('narrow.focus-close', 'after "Close window" by the menu the keyboard is on the tab in front of the window left, which has its buttons again', same(afterClose, ['tab', 1, 4]), afterClose);
    const closing = await desk(TREES.two, { width: 1600, height: 800 }, { path: '' });
    await closing.evaluate(`${control('win-2', 'Close window')}.focus()`);
    await closing.press('Enter');
    await closing.frames();
    const byButton = [(await windows(closing)).length, await closing.evaluate(`document.activeElement.getAttribute('role')`)];
    rec.check('narrow.focus-close-button', 'and after the button "Close window" of a wide heading', same(byButton, [1, 'tab']), byButton);
    await closing.close();
    const passed = [];
    for (const [from, name] of [['Split right', 'Split right'], ['Close window', 'Close window'], ['Move window', 'Move window']]) {
      await keys.evaluate(`${control('win-1', from)}.focus()`);
      await keys.viewport(600, 800);
      const narrowed = await focusOn();
      await keys.viewport(1100, 800);
      passed.push(narrowed === 'win-1 Menu of Window 1' && await focusOn() === `win-1 ${name}`);
    }
    rec.check('narrow.focus-both-ways', 'as the window narrows the keyboard goes from a button to the menu that holds its action, and as it widens back to that button', passed.every(Boolean), passed);
    await keys.evaluate(`document.querySelector('.dotab-window__link select').focus()`);
    await keys.viewport(600, 800);
    const smallButton = await keys.evaluate('document.activeElement.className');
    await keys.viewport(1100, 800);
    const whole = await keys.evaluate(`document.activeElement.matches('.dotab-window__link .dotab-select__button')`);
    rec.check('narrow.focus-link', 'and from the link control to its small button and back', smallButton === 'dotab-link-control__button' && whole, { smallButton, whole });
    // A menu open while the screen widens closes, and gives the keyboard back to what stands for its opener.
    const reopened = [];
    for (const [open_, menu, expected] of [
      [handleOf('win-1'), 'window', `document.activeElement === ${handleOf('win-1')}`],
      [`document.querySelector('.dotab-link-control__button')`, 'link', `document.activeElement.matches('.dotab-window__link .dotab-select__button')`],
      [`document.querySelector('.dotab-tab-bar__list')`, 'tabs', `document.activeElement.matches('[role="tab"], .dotab-tab-bar__list')`],
    ]) {
      await keys.viewport(600, 800);
      await keys.evaluate(`${open_}.focus()`);
      await keys.press('Enter');
      await keys.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="${menu}"]')`);
      await keys.frames();
      await keys.viewport(2200, 800);
      reopened.push([menu, await keys.evaluate(`!document.querySelector('.dotab-menu') && ${expected}`)]);
    }
    rec.check('narrow.focus-menu', 'a menu open while the screen widens closes and leaves the keyboard on what opened it, or on what stands for it', reopened.every(([, held]) => held), reopened);
    quiet(keys, 'narrow.focus');
    await keys.close();

    /* Some tabs with a link control and some without, in a narrow window: no tap flips the glyphs. */
    const mixed = await desk(TREES.three, { width: 1440, height: 900 }, { control: true, path: '?narrow=headings', bare: ['tab-1'], groups: false });
    const flips = [], widthsSeen = new Set();
    for (let width = 1440; width >= 1040; width -= 16) {
      await mixed.viewport(width, 900);
      const states = [];
      for (const tab of ['tab-1', 'tab-2', 'tab-1']) {
        await mixed.evaluate(`dt.select('${tab}')`);
        await mixed.frames();
        const now = await readStrip(mixed, 'win-1');
        states.push([now.alone, await mixed.evaluate(`document.querySelector('.dotab-window[data-window-id="win-1"] .dotab-tab-bar').getBoundingClientRect().width`)]);
      }
      widthsSeen.add(states[0][0]);
      if (new Set(states.map(String)).size !== 1) flips.push([width, states]);
    }
    rec.check('narrow.mixed', 'in a narrow window with a link control for some tabs only, the row is as wide whichever tab is in front, and no tab brought there drops the glyphs or brings them back', flips.length === 0 && widthsSeen.size === 2, flips.slice(0, 3));
    await mixed.close();

    /* By the keyboard the menu stands where the buttons did, its entries named as they were. */
    const order = await desk(TREES.two, { width: 1440, height: 900 }, { path: '?narrow=headings' });
    const stops = async (windowId) => {
      await order.evaluate(`document.querySelector('.dotab-window[data-window-id="${windowId}"] [role="tab"][tabindex="0"]').focus()`);
      const names = [];
      for (;;) {
        await order.press('Tab');
        const name = await order.evaluate(`document.activeElement.closest('.dotab-window')?.dataset.windowId === '${windowId}' && document.activeElement.matches('button') ? document.activeElement.getAttribute('aria-label') : null`);
        if (name === null) return names;
        names.push(name);
      }
    };
    const wideStops = await stops('win-2');
    const narrowStops = await stops('win-1');
    await order.evaluate(`${handleOf('win-1')}.focus()`);
    await order.press('Enter');
    await order.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    const entries = (await menuItems(order)).map((item) => item.label);
    const buttons = ['Split right', 'Split down', 'Close window'];
    rec.check('narrow.tab-order', 'by Tab the menu of a narrow heading comes where the move control and the three buttons of a wide one come, last in the heading, and holds an entry of each button\'s name',
      same(wideStops.slice(-4), ['Move window', ...buttons]) && same(narrowStops.slice(-1), ['Menu of Window 1']) && same(narrowStops.slice(0, -1), wideStops.slice(0, -4)) && buttons.every((name) => entries.includes(name)), { wideStops, narrowStops, entries });
    quiet(order, 'narrow.tab-order');
    await order.close();

    /* The window resized across the width: one state is painted, never the one before it. */
    const painted = await desk(TREES.two, { width: 1600, height: 800 }, { control: true, path: '?narrow=headings' });
    await painted.evaluate(`(() => {
      window.__errors = []; window.addEventListener('error', (event) => __errors.push(event.message));
      window.__painted = {};
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        const state = dt.all('.dotab-window').map((w) => (w.classList.contains('dotab-window--narrow') ? 'narrow' : 'wide') + w.querySelectorAll('.dotab-window__control').length + (w.querySelector('.dotab-link-control__button') ? 'button' : 'whole')).join(' ');
        (__painted[innerWidth] ??= []).includes(state) || __painted[innerWidth].push(state);
      };
      const frame = () => { channel.port2.postMessage(null); requestAnimationFrame(frame); };
      frame();
    })()`);
    for (let width = 1560; width >= 980; width -= 20) await painted.viewport(width, 800);
    const frames = await painted.evaluate(`({ stale: Object.entries(__painted).filter(([, states]) => states.length > 1), states: [...new Set(Object.values(__painted).flat())], errors: __errors })`);
    rec.check('narrow.painted', 'as the browser\'s window narrows each heading is painted in its form at every width, never in the one before for a frame', frames.stale.length === 0 && frames.errors.length === 0 && frames.states.length === 3, frames);
    quiet(painted, 'narrow.painted');
    await painted.close();
  },

  /* ── A strip whose tabs do not fit ─────────────────────────────────────────────────────── */
  async overflow() {
    const page = await open();
    const [left] = await windows(page);
    for (let opened = 0; opened < 14; opened += 1) {
      await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
      await page.waitFor('the menu', 'dt.menu() !== null');
      await page.evaluate(`dt.choose('pulse')`);
      await page.frames();
    }
    const win = `document.querySelector('.dotab-window[data-window-id="${left.id}"]')`;
    const strip = `${win}.querySelector('.dotab-tab-strip')`;
    const state = () => page.evaluate(`(() => {
      const w = ${win}, s = ${strip}, box = s.getBoundingClientRect(), wbox = w.getBoundingClientRect();
      const button = (selector) => { const b = w.querySelector(selector); return b ? { disabled: b.disabled, ...dt.box(b) } : null; };
      const toggle = w.querySelector('.dotab-launcher__toggle').getBoundingClientRect();
      const active = s.querySelector('.dotab-tab-strip__tab--active').getBoundingClientRect();
      return {
        tabs: dt.all('.dotab-tab-strip__tab', s).length, widths: dt.all('.dotab-tab-strip__tab', s).map((t) => Math.round(t.getBoundingClientRect().width)),
        scroll: [Math.round(s.scrollLeft), s.scrollWidth, s.clientWidth], start: button('.dotab-tab-bar__scroll--start'), end: button('.dotab-tab-bar__scroll--end'),
        list: w.querySelector('.dotab-tab-bar__list') ? { count: w.querySelector('.dotab-tab-bar__count').textContent, name: w.querySelector('.dotab-tab-bar__list').getAttribute('aria-label') } : null,
        plus: toggle.left >= wbox.left && toggle.right <= wbox.right && toggle.left >= box.right - 1,
        activeInView: active.left >= box.left - 1 && active.right <= box.right + 1,
        tips: dt.all('.dotab-tab-strip__select', s).every((b) => b.getAttribute('title') === b.querySelector('.dotab-tab-strip__title').textContent || /: /.test(b.getAttribute('title'))),
      };
    })()`);
    let seen = await state();
    rec.check('overflow.tooltips', 'of sixteen tabs in one window each has its whole name for a tooltip', seen.tabs === 16 && seen.tips, seen);
    rec.check('overflow.buttons', 'the strip scrolls, with a button at each end, the one towards the end it stands at disabled, and a button that counts every tab of the window',
      seen.scroll[1] > seen.scroll[2] && seen.start !== null && seen.end !== null && seen.list?.count === '16' && seen.list.name === 'All 16 tabs of this window'
        && (seen.scroll[0] + seen.scroll[2] >= seen.scroll[1] - 1 ? seen.end.disabled : !seen.end.disabled) && (seen.scroll[0] <= 1) === seen.start.disabled, seen);
    rec.check('overflow.front-in-view', 'the tab that came to the front last is in view, and the "+" stands after the scrolling part, inside its window', seen.activeInView && seen.plus, seen);

    // In the full strip the tab in front keeps its own width, its name whole, while the others give
    // up theirs down to the floor of their names (112 pixels, 8em of 14; a shorter name stays whole); a tab brought to the front takes the width, and the one that left gives it up.
    const widths = () => page.evaluate(`dt.all('.dotab-tab-strip__tab', ${strip}).map((t) => { const title = t.querySelector('.dotab-tab-strip__title'); return { id: t.dataset.tabId, front: t.classList.contains('dotab-tab-strip__tab--active'), w: Math.round(t.getBoundingClientRect().width), shown: Math.round(title.getBoundingClientRect().width), cut: title.scrollWidth > title.clientWidth + 1, name: title.textContent }; })`);
    const [named, other] = (await windows(page))[0].tabs;
    await page.evaluate(`dt.select(${JSON.stringify(named)})`);
    await page.frames();
    const namedFront = await widths();
    await page.evaluate(`dt.select(${JSON.stringify(other)})`);
    await page.frames();
    const otherFront = await widths();
    const holds = (seen, frontId) => seen.every((tab) => (tab.id === frontId ? tab.front && !tab.cut : !tab.front && (tab.id === named ? tab.cut && tab.shown === 104 : !tab.cut && tab.shown < 104)));
    rec.check('overflow.front-keeps-width', 'in a full strip the tab in front keeps its own width, its name whole ("Warehouse handbook"), and the others their short names whole; another brought to the front, the first gives up its width down to the floor of its name',
      namedFront.find((tab) => tab.id === named).name === 'Warehouse handbook' && holds(namedFront, named) && holds(otherFront, other),
      { namedFront, otherFront });

    await page.evaluate(`${strip}.scrollLeft = 0`);
    await page.frames();
    const atStart = await state();
    await page.evaluate(`${win}.querySelector('.dotab-tab-bar__scroll--end').click()`);
    const moved = await page.settles(`${strip}.scrollLeft > 100`, 2000);
    rec.check('overflow.scroll-button', 'at the start the back button is disabled, and the other scrolls the strip on', atStart.start.disabled && !atStart.end.disabled && moved, atStart);

    // The list of the window's tabs: opened from the keyboard, the focus is on the tab in front.
    const firstId = (await windows(page))[0].tabs[0];
    await page.evaluate(`${win}.querySelector('.dotab-tab-bar__list').focus()`);
    await page.press('Enter');
    await page.waitFor('the list', `!!document.querySelector('.dotab-menu[data-menu="tabs"]')`);
    await page.frames();
    const list = await page.evaluate(`(() => { const m = document.querySelector('.dotab-menu[data-menu="tabs"]'); const r = m.getBoundingClientRect(); return { entries: dt.all('.dotab-menu__item', m).length, checked: dt.all('[aria-checked="true"]', m).map((e) => e.dataset.menuItem), focused: document.activeElement.dataset.menuItem ?? null, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, role: m.getAttribute('role') }; })()`);
    rec.check('overflow.list', "the list holds every tab of the window, opens inside the viewport, and the keyboard lands on the tab in front",
      list.entries === 16 && list.checked.length === 1 && list.focused === list.checked[0] && list.inside && list.role === 'menu', list);
    await page.press('Home');
    const onFirst = await page.evaluate('document.activeElement.dataset.menuItem');
    await page.press('Enter');
    await page.frames();
    const chosen = await state();
    rec.check('overflow.list-chooses', 'Home goes to the first tab of the list, and choosing it brings it to the front, scrolled into view, with the keyboard on it',
      onFirst === firstId && (await windows(page))[0].active === firstId && chosen.activeInView && await page.evaluate(`document.activeElement === dt.tab(${JSON.stringify(firstId)})`), { onFirst, firstId, chosen });
    await page.evaluate(`${win}.querySelector('.dotab-tab-bar__list').click()`);
    await page.waitFor('the list', `!!document.querySelector('.dotab-menu[data-menu="tabs"]')`);
    await page.press('Escape');
    rec.check('overflow.list-escape', 'Escape closes the list and gives the keyboard back to its button',
      await page.settles(`!document.querySelector('.dotab-menu') && document.activeElement === ${win}.querySelector('.dotab-tab-bar__list')`), null);

    // Tab in a menu: it closes, and the keyboard goes on from where it was opened, not out of the page.
    await page.press('Enter');
    await page.waitFor('the list', `!!document.querySelector('.dotab-menu[data-menu="tabs"]')`);
    await page.frames();
    await page.press('Tab');
    const fromList = await page.evaluate(`({ menu: !!document.querySelector('.dotab-menu'), plus: document.activeElement === ${win}.querySelector('.dotab-launcher__toggle') })`);
    await page.evaluate(`${win}.querySelector('[role="tab"][tabindex="0"]').focus()`);
    await page.press('F10', { shift: true });
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="tab"]')`);
    await page.frames();
    await page.press('Tab');
    const fromTabMenu = await page.evaluate(`({ menu: !!document.querySelector('.dotab-menu'), list: document.activeElement === ${win}.querySelector('.dotab-tab-bar__list') })`);
    await page.evaluate(`${win}.querySelector('.dotab-launcher__toggle').focus()`);
    await page.press('Enter');
    await page.waitFor('the launcher', 'dt.menu() !== null');
    await page.frames();
    await page.press('Tab');
    const fromLauncher = await page.evaluate(`({ menu: dt.menu() !== null, control: !!document.activeElement?.closest('.dotab-window__controls') })`);
    rec.check('overflow.tab-from-menus', 'Tab in the list, in a tab\'s menu or in the launcher closes it and goes on from its opener: to the "+", to the list button, to the window\'s controls',
      same(fromList, { menu: false, plus: true }) && same(fromTabMenu, { menu: false, list: true }) && same(fromLauncher, { menu: false, control: true }), { fromList, fromTabMenu, fromLauncher });

    // A stored desk whose front tab is the last of an overflowing strip: after the first layout,
    // with the strip narrowed by its buttons, the tab lies wholly in view; and so after every change
    // of the strip's width, the window resized, a tab opened or closed.
    const edges = () => page.evaluate(`(() => { const s = ${strip}, box = s.getBoundingClientRect(), active = s.querySelector('.dotab-tab-strip__tab--active').getBoundingClientRect(); return { left: Math.round(active.left - box.left), right: Math.round(box.right - active.right), scroll: [Math.round(s.scrollLeft), s.scrollWidth - s.clientWidth], buttons: !!${win}.querySelector('.dotab-tab-bar__list') }; })()`);
    const whole = (seen) => seen.left >= -1 && seen.right >= -1 && seen.buttons;
    const lastId = (await windows(page))[0].tabs.at(-1);
    await page.evaluate(`dt.select(${JSON.stringify(lastId)})`);
    await page.frames();
    await page.reload();
    await page.frames();
    const loaded = await edges();
    await page.viewport(1200, 900);
    const narrower = await edges();
    await page.viewport(1440, 900);
    const wider = await edges();
    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('pulse')`);
    await page.frames();
    const opened = await edges();
    await page.evaluate(`dt.close((dt.windows()[0].tabs)[0])`);
    await page.frames();
    const closed = await edges();
    rec.check('overflow.front-in-view-loaded', 'a stored desk with the last of many tabs in front shows that tab wholly in view once laid out, and again after the window is resized and a tab opened or closed',
      [loaded, narrower, wider, opened, closed].every(whole), { loaded, narrower, wider, opened, closed });

    // A strip that scrolls is no Tab stop of its own (Firefox makes a scroller one); a strip that fits is left as it is.
    const stops = await page.evaluate(`dt.windows().map((w) => { const s = document.querySelector('.dotab-window[data-window-id="' + w.id + '"] .dotab-tab-strip'); return { overflows: s.scrollWidth > s.clientWidth + 1, tabindex: s.getAttribute('tabindex') }; })`);
    rec.check('overflow.scroller-no-stop', 'the tab list of a strip that scrolls is taken out of the Tab order (tabindex -1), and one that fits carries no tabindex',
      stops.some((w) => w.overflows) && stops.every((w) => (w.overflows ? w.tabindex === '-1' : w.tabindex === null)), stops);

    quiet(page, 'overflow');
    await page.close();
  },

  /* ── What a tab's name keeps in a full strip ───────────────────────────────────────────── */
  async floor() {
    const long = 'Count aisle 5, then every shelf of the cold store, twice over';
    const korean = '초격차 스타트업 육성 사업 시제품 제작 지원 결과보고';
    // A desk of one window with these tabs, the first in front, the second and third linked; the
    // strip read as it stands: every tab's width and its name's, beside the width of the whole
    // name in the weight of the tab in front, of 28 characters and of the floor, each measured
    // on its own in the name's type.
    const strip = `document.querySelector('.dotab-tab-strip')`;
    const read = (page) => page.evaluate(`(() => {
      const s = ${strip};
      const measured = (title, css, text) => {
        const style = getComputedStyle(title), probe = document.createElement('span');
        for (const name of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle']) probe.style[name] = style[name];
        probe.style.cssText += '; position: absolute; visibility: hidden; display: block; white-space: nowrap;' + css;
        probe.textContent = text;
        document.body.append(probe);
        const { width } = probe.getBoundingClientRect();
        probe.remove();
        return width;
      };
      return {
        scroll: [s.scrollWidth, s.clientWidth],
        tabs: dt.all('.dotab-tab-strip__tab', s).map((t) => {
          const title = t.querySelector('.dotab-tab-strip__title');
          const box = t.getBoundingClientRect(), close = t.querySelector('.dotab-tab-strip__close').getBoundingClientRect();
          return {
            name: title.textContent, front: t.getAttribute('aria-selected') === 'true', w: box.width, shown: title.getBoundingClientRect().width,
            cut: title.scrollWidth > title.clientWidth + 1, plain: measured(title, '', title.textContent), whole: Math.max(measured(title, 'font-weight: 600', title.textContent), measured(title, 'font-weight: 400', title.textContent)),
            heavier: measured(title, 'font-weight: 600', title.textContent) - measured(title, 'font-weight: 400', title.textContent),
            most: measured(title, 'width: 28ch', ''), floor: measured(title, 'width: 8em', ''), closeInside: close.right <= box.right + 1,
          };
        }),
      };
    })()`);
    // A name that has room is whole to the last fraction of a pixel, or it ends in an ellipsis.
    const uncut = (tab) => !tab.cut && tab.plain <= tab.shown + 0.001;
    const desk = async (names, size) => {
      const page = await open('/', size);
      const tabs = names.map((title, at) => ({ id: `tab-${at + 1}`, typeId: 'pulse', title, state: null }));
      const session = {
        version: 1, tree: { type: 'leaf', id: 'win-1', tabIds: tabs.map((tab) => tab.id), activeTabId: 'tab-1' }, tabs, focusedTabId: 'tab-1',
        linkGroups: [{ id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: null, members: ['tab-2', 'tab-3'], shared: { line: 0 } }],
      };
      await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(session))})`);
      await page.reload();
      return page;
    };

    const roomy = await desk(['Notes', long, '일', korean, 'Inbox'], { width: 1600, height: 900 });
    const room = await read(roomy);
    rec.check('floor.room', 'in a strip with room every name takes its whole width, up to that of 28 characters, whatever the floor',
      room.tabs.length === 5 && room.scroll[0] <= room.scroll[1] && room.tabs.every((tab) => near(tab.shown, Math.min(tab.whole, tab.most)) && (tab.whole > tab.most || uncut(tab))), room);
    await roomy.evaluate(`dt.select('tab-4')`);
    await roomy.frames();
    const moved = await read(roomy);
    rec.check('floor.room-front', 'and no tab but a cut one changes its width as another comes to the front',
      moved.tabs[3].front && [0, 2, 4].every((at) => near(moved.tabs[at].w, room.tabs[at].w, 0.1)), { room, moved });
    quiet(roomy, 'floor.room');
    await roomy.close();

    // A face whose plain weight is a little wider than its heavier one, as Pretendard's is for some
    // names: the same face twice, the plain one drawn a little larger.
    for (const width of [1600, 480]) {
      const page = await desk(['Notes', '사업 목록', '출장비', 'Tasks', long, korean, 'Inbox'], { width, height: 900 });
      await page.evaluate(`(async () => {
        const locals = ['DejaVu Sans', 'Arial', 'Helvetica', 'Liberation Sans', 'Noto Sans', 'Noto Sans CJK KR Regular'].map((name) => 'local("' + name + '")').join(', ');
        const face = (weight, size) => '@font-face { font-family: Leaning; font-weight: ' + weight + '; src: ' + locals + '; size-adjust: ' + size + '; }';
        dt.rules(face(400, '101%'), face(600, '100%'), ':root { --dotab-font-sans: Leaning, "Noto Sans CJK KR", sans-serif; }');
        await Promise.all(['400 14px Leaning', '600 14px Leaning'].map((font) => document.fonts.load(font, 'Notes')));
      })()`);
      await page.frames();
      await page.frames();
      const seen = [await read(page)];
      await page.evaluate(`dt.select('tab-4')`);
      await page.frames();
      seen.push(await read(page));
      const short = seen.flatMap((one) => one.tabs).filter((tab) => tab.whole < tab.floor);
      rec.check(`floor.plain-wider-${width}`, `at ${width} pixels, in a face whose plain weight is the wider one, no name with room for it is cut, in front or behind, and a tab is as wide in front as behind`,
        short.length === 10 && short.some((tab) => tab.heavier < -0.2) && short.every(uncut) && [0, 1, 2, 3, 6].every((at) => near(seen[0].tabs[at].w, seen[1].tabs[at].w, 0.05)), short.map((tab) => [tab.name, tab.front, tab.plain, tab.shown, tab.heavier]));
      quiet(page, `floor.plain-wider-${width}`);
      await page.close();
    }

    const names = ['Notes', long, '일', korean, 'Inbox', 'Warehouse handbook, second floor', '인박스', 'Receiving and inspection', '사업 목록', 'Stocktake of the cold store'];
    for (const width of [360, 480, 1024]) {
      const page = await desk(names, { width, height: 800 });
      const full = await read(page);
      const behind = full.tabs.filter((tab) => !tab.front);
      rec.check(`floor.full-${width}`, `at ${width} pixels every name behind shows the lesser of its whole width and the floor, and no more: a short one is whole and not padded`,
        behind.length === 9 && behind.every((tab) => near(tab.shown, Math.min(tab.whole, tab.floor)) && (tab.whole > tab.floor ? tab.cut : uncut(tab)) && tab.closeInside)
          && behind.some((tab) => tab.cut) && behind.some((tab) => !tab.cut), full);
      await page.evaluate(`${strip}.scrollLeft = 1e6`);
      await page.frames();
      const end = await page.evaluate(`(() => { const s = ${strip}, last = s.lastElementChild.getBoundingClientRect(), box = s.getBoundingClientRect(); return { left: s.scrollLeft, last: last.right - box.right, start: last.left - box.left }; })()`);
      rec.check(`floor.scrolls-${width}`, 'the strip then scrolls sideways, and its end is the last tab, wholly in view',
        full.scroll[0] > full.scroll[1] + 1 && end.left > 0 && near(end.last, 0) && end.start >= -1, { scroll: full.scroll, end });
      await page.shot(`floor-${width}`);

      if (width === 360) {
        await page.evaluate(`dt.select('tab-2')`);
        await page.frames();
        const front = await read(page);
        rec.check('floor.front-in-narrow', 'the tab in front of a strip narrower than its name is no wider than the strip, its close mark inside it',
          front.tabs[1].front && front.tabs[1].w <= front.scroll[1] + 1 && front.tabs[1].closeInside, front.tabs[1]);
        // A window narrower than one tab at its floor: the name of the tab in front gives way.
        await page.viewport(260, 800);
        const least = await read(page);
        rec.check('floor.front-in-least', 'and in one narrower than a tab at its floor its name gives way below it, the close mark still inside',
          least.tabs[1].shown < least.tabs[1].floor - 1 && least.tabs[1].w <= least.scroll[1] + 1 && least.tabs[1].closeInside, { scroll: least.scroll, front: least.tabs[1] });
      }
      if (width === 480) {
        await page.evaluate(`document.documentElement.style.setProperty('--dotab-tab-name-floor', '5em')`);
        await page.frames();
        const set = await read(page);
        rec.check('floor.token', 'a host that sets `--dotab-tab-name-floor` to 5em has every longer name cut there',
          set.tabs.filter((tab) => !tab.front).every((tab) => near(tab.shown, Math.min(tab.whole, tab.floor * 5 / 8))), set);
      }
      quiet(page, `floor.${width}`);
      await page.close();
    }
  },

  /* ── The tab in front, whose own width changes ─────────────────────────────────────────── */
  async grows() {
    const strip = `document.querySelector('.dotab-tab-strip')`;
    for (const width of [485, 1024]) {
      const page = await open('/', { width, height: 800 });
      const names = ['Receiving and inspection', 'Stocktake of the cold store', 'Warehouse handbook, second floor', 'Dispatch of the week', 'Returns and complaints', 'Labelling of the pallets'];
      const tabs = [...names.map((title, at) => ({ id: `tab-${at + 1}`, typeId: 'pulse', title, state: null })), { id: 'tab-7', typeId: 'task', title: null, state: { kind: 'task', taskId: 't1', title: '#31' } }];
      const session = { version: 1, tree: { type: 'leaf', id: 'win-1', tabIds: tabs.map((tab) => tab.id), activeTabId: 'tab-7' }, tabs, focusedTabId: 'tab-7', linkGroups: [] };
      await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(session))})`);
      await page.reload();
      await page.waitFor('the task', `!!${inTab('tab-7', '[data-testid="task-save"]')}`);
      const rename = async (title) => {
        await page.evaluate(`dt.setValue(${inTab('tab-7', '[data-testid="task-title"]')}, ${JSON.stringify(title)})`);
        await page.evaluate(`${inTab('tab-7', '[data-testid="task-save"]')}.click()`);
        await page.waitFor('the name on the strip', `dt.tab('tab-7').querySelector('.dotab-tab-strip__title').textContent === ${JSON.stringify(title)}`);
        await page.frames();
        return page.evaluate(`(() => { const s = ${strip}, box = s.getBoundingClientRect(), tab = dt.tab('tab-7').getBoundingClientRect(); return { w: tab.width, before: box.left - tab.left, after: tab.right - box.right, at: s.scrollLeft, most: s.scrollWidth - s.clientWidth }; })()`);
      };
      const inView = (seen) => seen.before <= 1 && seen.after <= 1;
      const short = await rename('#31');
      const long = await rename('Count aisle 5 and every shelf');
      rec.check(`grows.in-view-${width}`, `at ${width} pixels the tab in front, at the end of a strip that scrolls, is wholly in view after its name has grown`,
        short.most > 1 && inView(short) && long.w > short.w + 50 && inView(long), { short, long });
      // By its type alone, nothing drawn anew.
      await page.evaluate(`dt.tab('tab-7').querySelector('.dotab-tab-strip__select').style.letterSpacing = '0.1em'`);
      await page.frames();
      await page.frames();
      const spaced = await page.evaluate(`(() => { const box = ${strip}.getBoundingClientRect(), tab = dt.tab('tab-7').getBoundingClientRect(); return { w: tab.width, before: box.left - tab.left, after: tab.right - box.right }; })()`);
      rec.check(`grows.type-${width}`, 'and after its type has', spaced.w > long.w + 10 && inView(spaced), { long, spaced });
      // Scrolled away from it on purpose: the strip stays where the person left it.
      await page.evaluate(`${strip}.scrollLeft = 0`);
      await page.frames();
      const away = await rename('Count');
      const back = await rename('Count aisle 5 and every shelf');
      rec.check(`grows.left-alone-${width}`, 'a strip scrolled until that tab is out of view stays where it is as the name changes',
        away.at === 0 && back.at === 0 && !inView(back) && back.w > away.w + 50, { away, back });
      quiet(page, `grows.${width}`);
      await page.close();
    }
  },

  /* ── The names alone, in a collapsed desk ─────────────────────────────────────────────── */
  async names() {
    const all = ['Notes', 'Count aisle 5, then every shelf', '일', '초격차 스타트업 육성 사업', 'Inbox', 'Warehouse handbook', '인박스', 'Receiving and inspection'];
    const strip = `document.querySelector('.dotab-tab-strip')`;
    const read = readStrip;
    const holds = stripHolds;
    // `heading`: the desk whose heading draws the link control of the tab in front; 'mixed': the first
    // tab is of a type that has none.
    const desk = async (count, size, path = '/', linked = false, names = all, heading = false) => {
      const page = await open(heading ? path.replace('/', '/vanilla.html') : path, size);
      const tabs = names.slice(0, count).map((title, at) => ({ id: `tab-${at + 1}`, typeId: !heading ? 'pulse' : heading === 'mixed' && at === 0 ? 'about' : 'counter', title, state: heading && !(heading === 'mixed' && at === 0) ? { kind: 'counter', count: at } : null }));
      const session = { version: 1, tree: { type: 'leaf', id: 'win-1', tabIds: tabs.map((tab) => tab.id), activeTabId: 'tab-1' }, tabs, focusedTabId: 'tab-1', linkGroups: linked ? [{ id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: null, members: ['tab-1', 'tab-2', 'tab-3'].slice(0, count), shared: heading ? { count: 0 } : { line: 0 } }] : [] };
      await page.evaluate(`localStorage.setItem(${JSON.stringify(heading ? 'dotab.demo.plain.v1' : DESK_KEY)}, ${JSON.stringify(JSON.stringify(session))})`);
      await page.reload();
      return page;
    };

    const seenStates = new Set();
    // Each number of tabs on a page of its own, all at once: one after the other takes minutes.
    // Then with the first three linked: a group's colour takes no room, so every state is the same.
    // Both again with the link control in the heading, which takes its room from the strip's row.
    const plain = new Map(), costly = [];
    // Last with the first three wearing the dot, which does take room: measured by itself, as the copy
    // has it; and so in a heading with the link control, whose tab in front has none.
    for (const [heading, linked, dotted = false] of [[false, false], [false, true], [true, false], [true, true], [false, true, true], ['mixed', true, true]]) await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(async (count) => {
      const id = `names.sweep-${count}${heading === 'mixed' ? '-mixed' : heading ? '-control' : ''}${dotted ? '-dotted' : linked ? '-linked' : ''}`;
      const page = await desk(count, { width: 320, height: 800 }, dotted ? '/?settings=dots' : '/', linked, all, heading);
      const worn = await page.evaluate(`dt.all('.dotab-tab-strip__tab--${dotted ? 'dotted' : 'linked'}').length`);
      const controls = await page.evaluate(`dt.all('.dotab-link-control__button').length`);
      const wrong = [];
      const narrowing = new Map();
      const at = async (width, way) => {
        await page.viewport(width, 800);
        const first = await read(page);
        await page.frames();
        await page.frames();
        const second = await read(page);
        const right = width <= 767 ? holds(first) : !first.alone && first.glyphs === count;
        if (!same(first, second) || !right) wrong.push({ way, width, first, second });
        seenStates.add(`${first.alone}-${first.buttons}`);
        return first;
      };
      const widths = [];
      for (let width = 320; width <= 800; width += 12) widths.push(width);
      widths.push(766, 767, 768, 769);
      widths.sort((a, b) => a - b);
      for (const width of widths) narrowing.set(width, await at(width, 'widening'));
      for (const width of widths.toReversed()) {
        const seen = await at(width, 'narrowing');
        if (width <= 767 && !same(seen, narrowing.get(width))) wrong.push({ way: 'the two ways differ', width, seen, before: narrowing.get(width) });
      }
      if (dotted) {
        for (const [width, seen] of narrowing) if (seen.alone && !plain.get(`${count}${heading ? ' control' : ''}`).get(width).alone) costly.push([count, width]);
      } else if (linked) {
        // On a desk that is not collapsed the whole control is wider for a linked tab: it holds the name's field.
        for (const [width, seen] of narrowing) if ((!heading || width <= 767) && !same(seen, plain.get(`${count}${heading ? ' control' : ''}`).get(width))) wrong.push({ way: 'not as unlinked', width, seen, unlinked: plain.get(`${count}${heading ? ' control' : ''}`).get(width) });
      } else plain.set(`${count}${heading ? ' control' : ''}`, narrowing);
      rec.check(id, `${count} ${dotted ? 'tabs, with dots' : linked ? 'tabs, linked' : 'tabs'}${heading === 'mixed' ? ', the link control in the heading for all but the one in front' : heading ? ', the link control in the heading' : ''}, 320 to 800 pixels and back: names alone exactly while the tabs would not fit with their glyphs, whichever is in front, and the desk is collapsed, settled at once and the same both ways${linked && !dotted ? ', as with none linked' : ''}`,
        wrong.length === 0 && worn === (linked ? Math.min(count, 3) : 0) && controls === (heading === true ? 1 : 0), wrong.slice(0, 4));
      quiet(page, id);
      await page.close();
    }));
    rec.check('names.dots-room', 'the dots take room: at some widths they alone cost the tabs their glyphs', costly.length > 0, costly);
    rec.check('names.states', 'the sweep met all three: glyphs, names alone that fit, names alone that scroll', ['false-false', 'true-false', 'true-true'].every((state) => seenStates.has(state)), [...seenStates]);

    // Every tab brought to the front at every width. What is painted is read in a task of its own
    // after each frame, before the one in which React would draw what an observer asked for.
    const ordinary = {
      two: ['초격차26-1', '결과보고 시제품 제작 지원 용역'],
      three: ['사업 목록', '초격차26-1', '결과보고 시제품 제작 지원 용역'],
      four: ['Notes', 'Warehouse handbook', 'Inbox', 'Stocktake'],
      five: ['Notes', '인박스', 'Inbox', 'Tasks', '일'],
      mixed: ['사업 목록', '초격차26-1', '결과보고 시제품 제작 지원 용역'],
    };
    // Each again with dots on its first three tabs.
    await Promise.all(Object.entries(ordinary).flatMap(([many, names]) => [[many, names, false], [`${many}-dotted`, names, true]]).map(async ([many, names, dotted]) => {
      const page = await desk(names.length, { width: 360, height: 800 }, dotted ? '/?settings=dots' : '/', dotted, names, many.startsWith('mixed') && 'mixed');
      await page.evaluate(`(() => {
        window.__errors = [];
        window.addEventListener('error', (event) => __errors.push(event.message));
        window.__painted = {};
        const s = ${strip}, bar = s.parentElement, channel = new MessageChannel();
        channel.port1.onmessage = () => {
          const key = innerWidth + ' ' + s.querySelector('[aria-selected="true"]').dataset.tabId;
          const state = (s.classList.contains('dotab-tab-strip--names-alone') ? 'names' : 'glyphs') + (bar.querySelector('.dotab-tab-bar__list') ? ' buttons' : '');
          (__painted[key] ??= []).includes(state) || __painted[key].push(state);
        };
        const frame = () => { channel.port2.postMessage(null); requestAnimationFrame(frame); };
        frame();
      })()`);
      const seen = () => page.evaluate(`(() => { const s = ${strip}; return { alone: s.classList.contains('dotab-tab-strip--names-alone'), scrolls: s.scrollWidth > s.clientWidth + 1, cut: dt.all('.dotab-tab-strip__title', s).some((t) => t.scrollWidth > t.clientWidth + 1), tabs: [...s.children].map((t) => { const r = t.getBoundingClientRect(); return [r.x, r.width]; }) }; })()`);
      const swings = [], moves = [];
      let still = 0;
      for (let width = 360; width <= 767; width += 8) {
        await page.viewport(width, 800);
        let before = await seen();
        for (const at of [...names.keys(), 0]) {
          await page.evaluate(`dt.select('tab-${at + 1}')`);
          await page.frames();
          const after = await seen();
          if (after.alone !== before.alone) swings.push({ width, at });
          // With every name whole before and after, no tab has room to give or to take.
          if (![before, after].some((one) => one.scrolls || one.cut)) {
            still += 1;
            if (before.tabs.some(([x, w], index) => !near(x, after.tabs[index][0], 0.25) || !near(w, after.tabs[index][1], 0.25))) moves.push({ width, at, before, after });
          }
          before = after;
        }
      }
      rec.check(`names.front-${many}`, `${names.length} ordinary names${dotted ? ' with dots' : ''}${many.startsWith('mixed') ? ', the first of a tab that cannot be linked in a heading with the link control' : ''}, 360 to 767 pixels: no tab brought to the front drops the glyphs or brings them back, nor moves another while every name is whole`,
        swings.length === 0 && moves.length === 0 && still > 0, { swings: swings.slice(0, 4), moves: moves.slice(0, 2), still });
      for (let width = 767; width >= 360; width -= 3) await page.viewport(width, 800);
      const stale = await page.evaluate(`Object.entries(__painted).filter(([, states]) => states.length > 1)`);
      // The tabs' own widths changed with nothing drawn anew, as by a typeface that comes late: the
      // strip follows, both ways. At a width with just the room for the glyphs.
      await page.viewport({ two: 496, three: 624, four: 688, five: 640, mixed: 664 }[many.replace('-dotted', '')] + (dotted ? 16 * Math.min(names.length, 3) : 0), 800);
      const spaced = [];
      for (const spacing of ['2em', '']) {
        await page.evaluate(`dt.all('.dotab-tab-strip__select', ${strip}).forEach((button) => { button.style.letterSpacing = '${spacing}'; })`);
        await page.frames();
        await page.frames();
        spaced.push((await seen()).alone);
      }
      rec.check(`names.tabs-grow-${many}`, 'tabs grown by their type alone lose their glyphs where they no longer fit, and have them back', same(spaced, [true, false]), spaced);
      const painted = await page.evaluate(`({ widths: Object.keys(__painted).length, errors: __errors })`);
      rec.check(`names.painted-${many}`, 'at every width and with every tab in front one state is painted, never the one before it for a frame, and the page hears of no error',
        stale.length === 0 && painted.errors.length === 0 && painted.widths > 100, { ...painted, stale: stale.slice(0, 6) });
      quiet(page, `names.front-${many}`);
      await page.close();
    }));

    // In a face whose line is lower than a glyph, as some browsers set the names.
    const low = await desk(3, { width: 400, height: 800 });
    await low.evaluate(`dt.rules('.dotab-tab-strip__select { line-height: 16px; }')`);
    const heading = () => low.evaluate(`({ alone: !!document.querySelector('.dotab-tab-strip--names-alone'), h: document.querySelector('.dotab-window__header').getBoundingClientRect().height, glyph: document.querySelector('.dotab-tab-strip__glyph').getBoundingClientRect().height })`);
    await low.frames();
    const without = await heading();
    await low.viewport(767, 800);
    const having = await heading();
    rec.check('names.heading-height', "the window's heading is as high with the names alone as with the glyphs, also where a name's line is lower than a glyph",
      without.alone && !having.alone && having.glyph > 16 && without.h === having.h, { without, having });
    await low.close();

    const page = await desk(8, { width: 480, height: 800 });
    await page.shot('names-alone-480');
    // At its end, a press on a tab wholly in view (its name and that of the tab leaving are short)
    // leaves the strip where it is: measuring its room does not move it.
    await page.evaluate(`${strip}.scrollLeft = 1e6`);
    await page.frames();
    const atEnd = await page.evaluate(`${strip}.scrollLeft`);
    await page.evaluate(`dt.select('tab-7')`);
    await page.frames();
    const pressed = await page.evaluate(`${strip}.scrollLeft`);
    rec.check('names.stays', 'a press on a tab in view leaves a strip that stands at its end where it is', atEnd > 100 && near(pressed, atEnd), { atEnd, pressed });
    await page.evaluate(`dt.select('tab-1')`);
    await page.frames();
    const tips = await page.evaluate(`dt.all('.dotab-tab-strip__select', ${strip}).map((b) => b.getAttribute('title'))`);
    await page.evaluate(`document.querySelector('.dotab-tab-bar__list').click()`);
    await page.waitFor('the list', `!!document.querySelector('.dotab-menu[data-menu="tabs"]')`);
    const listed = await page.evaluate(`dt.all('.dotab-menu[data-menu="tabs"] .dotab-menu__glyph').filter((glyph) => glyph.getClientRects().length > 0).length`);
    rec.check('names.list-keeps', 'the list of a strip of names alone shows every glyph, and every tab has its tooltip', listed === 8 && same(tips, all), { listed, tips });
    await page.press('Escape');
    // Scrolled on by its button, the strip is not pulled back by a measurement on the way.
    await page.evaluate(`${strip}.scrollLeft = 0`);
    await page.frames();
    await page.evaluate(`document.querySelector('.dotab-tab-bar__scroll--end').click()`);
    const travelled = await page.settles(`${strip}.scrollLeft >= ${strip}.clientWidth * 0.8 - 2`);
    rec.check('names.scrolls', 'a press of the scroll button moves such a strip by its whole step', travelled, await page.evaluate(`[${strip}.scrollLeft, ${strip}.clientWidth]`));
    // Tabs closed until the rest fit: the glyphs are back, and gone again with tabs opened.
    const closing = [];
    for (let left = 7; left >= 1; left -= 1) {
      await page.evaluate(`dt.close('tab-${left + 1}')`);
      await page.frames();
      closing.push(await read(page));
    }
    for (let opened = 0; opened < 5; opened += 1) {
      await page.evaluate(`document.querySelector('.dotab-launcher__toggle').click()`);
      await page.waitFor('the menu', 'dt.menu() !== null');
      await page.evaluate(`dt.choose('pulse')`);
      await page.frames();
      closing.push(await read(page));
    }
    rec.check('names.tabs-come-and-go', 'as tabs close the glyphs come back once the rest fit with them, and go again as tabs open',
      closing.every(holds) && closing[0].alone && !closing[6].alone && closing.at(-1).alone, closing);
    quiet(page, 'names');
    await page.close();

    const fixed = await desk(8, { width: 480, height: 800 }, '/?collapse=never');
    const never = await read(fixed);
    rec.check('names.never', 'a desk that never collapses keeps its glyphs in a full strip at 480 pixels', never.scrolls && !never.alone && never.glyphs === 8, never);
    await fixed.close();
    const fitted = await desk(8, { width: 480, height: 800 }, '/?collapse=never&narrow=headings');
    const alone = await read(fitted);
    rec.check('names.never-narrow', 'with narrow headings it draws the names alone there', alone.scrolls && holds(alone) && alone.alone, alone);
    await fitted.close();
  },

  /* ── The keyboard ──────────────────────────────────────────────────────────────────────── */
  async keyboard() {
    const page = await open();
    let seen = await windows(page);
    const [left, top] = seen;
    const [viewerId, notesId] = left.tabs;
    const focusedTab = () => page.evaluate(`document.activeElement?.closest('[role="tab"]')?.dataset.tabId ?? document.activeElement?.className ?? null`);

    const aria = await page.evaluate(`dt.windows().map((w) => { const strip = document.querySelector('.dotab-window[data-window-id="' + w.id + '"] .dotab-tab-strip'); return { name: strip.getAttribute('aria-label'), tabs: dt.all('[role="tab"]', strip).map((t) => { const body = document.getElementById(t.getAttribute('aria-controls')); return { tabbable: t.tabIndex === 0, front: t.getAttribute('aria-selected') === 'true', panel: body?.getAttribute('role') ?? null, named: body?.getAttribute('aria-labelledby') === t.id && t.id !== '', same: body?.dataset.tabId === t.dataset.tabId, inner: dt.all('button', t).every((b) => b.tabIndex === -1), close: t.querySelector('.dotab-tab-strip__close').getAttribute('aria-hidden') }; }) }; })`);
    rec.check('keyboard.roles', "each strip is named after its window and is one stop of the Tab order, at the tab in front; each tab names its body, a tab panel named by the tab, and its buttons take no stop",
      same(aria.map((s) => s.name), ['Tabs of Window 1', 'Tabs of Window 2', 'Tabs of Window 3'])
        && aria.every((s) => s.tabs.filter((t) => t.tabbable).length === 1 && s.tabs.every((t) => t.tabbable === t.front && t.panel === 'tabpanel' && t.named && t.same && t.inner && t.close === 'true')), aria);

    // How many presses of Tab take the keyboard from the first window's strip to the second's.
    const stopsBetween = async () => {
      await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${left.id}"] [role="tab"][tabindex="0"]').focus()`);
      for (let presses = 1; presses <= 20; presses += 1) {
        await page.press('Tab');
        if (await page.evaluate(`!!document.activeElement?.closest('.dotab-window[data-window-id="${top.id}"] .dotab-tab-strip')`)) return presses;
      }
      return null;
    };
    // Counted in a strip that has room for them all: a full one has the button of its list as one stop more.
    await page.viewport(1800, 900);
    const fewTabs = await stopsBetween();
    for (let opened = 0; opened < 3; opened += 1) {
      await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
      await page.waitFor('the menu', 'dt.menu() !== null');
      await page.evaluate(`dt.choose('pulse')`);
      await page.frames();
    }
    const moreTabs = await stopsBetween();
    await page.viewport(1440, 900);
    const fullStrip = [];
    for (let opened = 0; opened <= 3; opened += 1) {
      const full = await page.evaluate(`!!document.querySelector('.dotab-window[data-window-id="${left.id}"] .dotab-tab-bar__list')`);
      fullStrip.push({ full, stops: await stopsBetween() });
      await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
      await page.waitFor('the menu', 'dt.menu() !== null');
      await page.evaluate(`dt.choose('pulse')`);
      await page.frames();
    }
    rec.check('keyboard.tab-order-full', 'nor do they in a full strip, whose list button is one stop more whatever the number of its tabs',
      fullStrip.filter((seen) => seen.full).length >= 3 && fullStrip.every((seen) => seen.stops === fewTabs + (seen.full ? 1 : 0)), { fewTabs, fullStrip });
    rec.check('keyboard.tab-order', 'the presses of Tab from one strip to the next do not grow with the tabs of the first', fewTabs !== null && fewTabs === moreTabs && fewTabs <= 6, { fewTabs, moreTabs });
    for (const tabId of (await windows(page))[0].tabs.slice(2)) {
      await page.evaluate(`dt.close(${JSON.stringify(tabId)})`);
      await page.frames();
    }

    await page.evaluate(`dt.select(${JSON.stringify(viewerId)})`);
    await page.frames();
    const clicked = await focusedTab();
    await page.press('ArrowRight');
    const moved = { focus: await focusedTab(), front: (await windows(page))[0].active };
    await page.press('Enter');
    await page.frames();
    const entered = { focus: await focusedTab(), front: (await windows(page))[0].active };
    await page.press('Home');
    await page.press(' ');
    await page.frames();
    const spaced = { focus: await focusedTab(), front: (await windows(page))[0].active };
    await page.press('End');
    const ended = await focusedTab();
    await page.press('ArrowRight');
    const wrapped = await focusedTab();
    rec.check('keyboard.arrows', 'a tab pressed takes the keyboard; Right moves it on without bringing the tab forward, Enter and Space bring it forward, Home and End go to the ends, and Right past the end comes round to the start',
      clicked === viewerId && same(moved, { focus: notesId, front: viewerId }) && same(entered, { focus: notesId, front: notesId }) && same(spaced, { focus: viewerId, front: viewerId }) && ended === notesId && wrapped === viewerId,
      { clicked, moved, entered, spaced, ended, wrapped });

    await page.press('ArrowRight');
    await page.press('Delete');
    await page.frames();
    seen = await windows(page);
    rec.check('keyboard.delete', 'Delete closes the tab the keyboard is on, and the keyboard goes to its neighbour',
      same(seen[0].tabs, [viewerId]) && await focusedTab() === viewerId, { tabs: seen[0].tabs, focus: await focusedTab() });

    // The divider between the first window and the others, taken by the keyboard.
    const divider = `document.querySelector('.dotab-divider--row')`;
    const before = (await windows(page))[0].w;
    await page.evaluate(`${divider}.focus()`);
    await page.press('ArrowRight');
    await page.press('ArrowRight');
    await page.frames();
    const wider = { w: (await windows(page))[0].w, now: await page.evaluate(`${divider}.getAttribute('aria-valuenow')`) };
    await page.press('ArrowDown');
    const ignored = await page.evaluate(`${divider}.getAttribute('aria-valuenow')`);
    await page.press('Home');
    await page.frames();
    const least = await page.evaluate(`${divider}.getAttribute('aria-valuenow')`);
    await page.press('End');
    await page.frames();
    const most = await page.evaluate(`${divider}.getAttribute('aria-valuenow')`);
    const plane = await page.evaluate(`dt.box(document.querySelector('.dotab-plane'))`);
    rec.check('keyboard.divider', 'a divider between windows side by side moves by Right and Left, a twentieth at a press, takes no notice of Up and Down, and goes to its limits by Home and End',
      near(wider.w - before, plane.w * 0.1, 2) && wider.now === '60' && ignored === '60' && least === '10' && most === '90', { before, wider, ignored, least, most });
    await page.press('Home');
    await page.evaluate(`dt.all('.dotab-divider').forEach((d) => d.blur())`);

    // F6 and Shift+F6, from inside a tab's body and from a strip.
    seen = await windows(page);
    await page.evaluate(`${inTab(viewerId, '[data-line="3"]')}.focus()`);
    await page.press('F6');
    const fromBody = await page.evaluate(`document.activeElement?.closest('.dotab-window')?.dataset.windowId ?? null`);
    await page.press('F6');
    const onward = await page.evaluate(`document.activeElement?.closest('.dotab-window')?.dataset.windowId ?? null`);
    await page.press('F6');
    const round = await page.evaluate(`document.activeElement?.closest('.dotab-window')?.dataset.windowId ?? null`);
    await page.press('F6', { shift: true });
    const back = { window: await page.evaluate(`document.activeElement?.closest('.dotab-window')?.dataset.windowId ?? null`), tab: await focusedTab() };
    rec.check('keyboard.f6', 'F6 takes the keyboard from a tab\'s body to the tab in front of the next window, and on round the desk; Shift+F6 goes back',
      fromBody === seen[1].id && onward === seen[2].id && round === seen[0].id && back.window === seen[2].id && back.tab === seen[2].active, { fromBody, onward, round, back, order: seen.map((w) => w.id) });

    // F6 taken already by what a tab holds, and F6 come through a portal from a menu, are not the desk's.
    await page.evaluate(`(() => { window.__takeF6 = (event) => { if (event.key === 'F6') event.preventDefault(); }; dt.body(${JSON.stringify(viewerId)}).addEventListener('keydown', window.__takeF6); return true; })()`);
    await page.evaluate(`${inTab(viewerId, '[data-line="3"]')}.focus()`);
    await page.press('F6');
    const taken = await page.evaluate(`document.activeElement?.closest('.dotab-tab-body')?.dataset.tabId ?? null`);
    await page.evaluate(`dt.body(${JSON.stringify(viewerId)}).removeEventListener('keydown', window.__takeF6)`);
    await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${seen[0].id}"] .dotab-window__drag-handle').focus()`);
    await page.press('Enter');
    await page.waitFor('the window menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    await page.frames();
    await page.press('F6');
    const inMenu = await page.evaluate(`document.activeElement?.closest('.dotab-menu') ? document.activeElement.dataset.menuItem : null`);
    await page.press('Escape');
    rec.check('keyboard.f6-guarded', 'F6 that something in a tab has taken already, or that comes through a portal from one of the desk\'s menus, moves nothing',
      taken === viewerId && inMenu !== null, { taken, inMenu });

    // With Alt, Ctrl or the command key, and Delete with Shift, a key is not the strip's.
    const modified = await page.evaluate(`(() => {
      const tab = document.querySelector('.dotab-window [role="tab"][tabindex="0"]');
      tab.focus();
      const seen = {};
      for (const [name, init] of [['alt', { key: 'ArrowRight', altKey: true }], ['ctrl', { key: 'End', ctrlKey: true }], ['meta', { key: 'Home', metaKey: true }], ['shift-delete', { key: 'Delete', shiftKey: true }]]) {
        const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
        tab.dispatchEvent(event);
        seen[name] = [event.defaultPrevented, document.activeElement === tab, tab.isConnected];
      }
      return seen;
    })()`);
    await page.frames();
    rec.check('keyboard.modifiers', 'Alt+Left or Right (the browser\'s Back and Forward), Ctrl+Home or End, the command key, and Shift+Delete are left to the browser: the strip neither takes them nor acts',
      Object.values(modified).every((seen) => same(seen, [false, true, true])) && (await windows(page)).length === 3, modified);

    // Delete on a window's last tab: the window goes, and the keyboard goes where the desk's focus is.
    seen = await windows(page);
    const lone = seen[2].tabs[0];
    await page.evaluate(`dt.tab(${JSON.stringify(lone)}).focus()`);
    await page.press('Delete');
    await page.frames();
    await page.frames();
    const afterLast = { windows: (await windows(page)).length, role: await page.evaluate(`document.activeElement?.getAttribute('role') ?? document.activeElement?.nodeName`), tab: await focusedTab() };
    await page.evaluate(`dt.close(dt.windows()[1].tabs[0])`);
    await page.frames();
    const only = (await windows(page))[0].tabs[0];
    await page.evaluate(`dt.tab(${JSON.stringify(only)}).focus()`);
    await page.press('Delete');
    await page.frames();
    await page.frames();
    const afterAll = await page.evaluate(`({ empty: !!document.querySelector('.dotab-window__empty'), launcher: !!document.activeElement?.closest('.dotab-window__empty .dotab-launcher'), body: document.activeElement === document.body })`);
    rec.check('keyboard.delete-last', "Delete on a window's last tab takes the keyboard to the desk's focused tab, and on the desk's last tab to the empty window's launcher, never to the page's body",
      afterLast.windows === 2 && afterLast.role === 'tab' && afterLast.tab !== null && afterAll.empty && afterAll.launcher && !afterAll.body, { afterLast, afterAll });

    quiet(page, 'keyboard');
    await page.close();

    // A launcher that offers nothing: the desk's last tab deleted, the keyboard goes to the window's first control.
    const bare = await open('/?offers=none');
    for (let rounds = 0; rounds < 4 && (await windows(bare)).length > 1; rounds += 1) {
      await bare.evaluate(`${control((await windows(bare))[1].id, 'Close window')}.click()`);
      await bare.frames();
    }
    for (const tabId of (await windows(bare))[0].tabs.slice(1)) {
      await bare.evaluate(`dt.close(${JSON.stringify(tabId)})`);
      await bare.frames();
    }
    await bare.evaluate(`dt.tab(dt.windows()[0].tabs[0]).focus()`);
    await bare.press('Delete');
    await bare.frames();
    await bare.frames();
    const offersNothing = await bare.evaluate(`({ entries: dt.all('.dotab-window__empty button').length, control: document.activeElement === document.querySelector('.dotab-window__controls button'), body: document.activeElement === document.body })`);
    rec.check('keyboard.delete-last-bare', "with a launcher that offers nothing, Delete on the desk's last tab takes the keyboard to the window's first control, not to the page's body",
      offersNothing.entries === 0 && offersNothing.control && !offersNothing.body, offersNothing);
    quiet(bare, 'keyboard.bare');
    await bare.close();

    // The window's controls hidden by a program's sheet refuse the focus: the keyboard goes to the desk itself.
    const hidden = await open('/?offers=none');
    await hidden.evaluate(`dt.rules('.dotab-window__controls { display: none; }')`);
    for (let rounds = 0; rounds < 4 && (await windows(hidden)).length > 1; rounds += 1) {
      await hidden.evaluate(`${control((await windows(hidden))[1].id, 'Close window')}.click()`);
      await hidden.frames();
    }
    for (const tabId of (await windows(hidden))[0].tabs.slice(1)) {
      await hidden.evaluate(`dt.close(${JSON.stringify(tabId)})`);
      await hidden.frames();
    }
    await hidden.evaluate(`dt.tab(dt.windows()[0].tabs[0]).focus()`);
    await hidden.press('Delete');
    await hidden.frames();
    await hidden.frames();
    const refused = await hidden.evaluate(`({ desk: document.activeElement === document.querySelector('.dotab-desk'), body: document.activeElement === document.body })`);
    await hidden.press('Tab');
    const after = await hidden.evaluate(`document.querySelector('.dotab-desk').hasAttribute('tabindex')`);
    rec.check('keyboard.delete-last-hidden', "with the window's controls hidden by a program's sheet, Delete on the desk's last tab takes the keyboard to the desk itself, which is focusable only for that moment",
      refused.desk && !refused.body && after === false, { refused, after });
    quiet(hidden, 'keyboard.hidden');
    await hidden.close();
  },

  /* ── The mouse's middle button ─────────────────────────────────────────────────────────── */
  async middle() {
    // Real presses of each button, and what the page hears of them: whether each event's default
    // was prevented by the time it reached the window.
    const page = await open();
    const places = async (expression) => page.evaluate(`(() => { const r = (${expression}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const label = (tabId) => places(`dt.tab('${tabId}').querySelector('.dotab-tab-strip__select')`);
    const press = async (button, from, to = from) => {
      const held = { left: 1, right: 2, middle: 4 }[button];
      await page.mouse('mousePressed', ...from, held, button);
      if (to !== from) await page.mouse('mouseMoved', ...to, held, button);
      await page.mouse('mouseReleased', ...to, held, button);
      await page.frames();
    };
    const heard = async () => page.evaluate('middleHeard.splice(0)');
    await page.evaluate(`(() => {
      window.middleHeard = [];
      for (const type of ['mousedown', 'mouseup', 'auxclick']) addEventListener(type, (event) => middleHeard.push([type, event.button, event.defaultPrevented]));
      return true;
    })()`);
    const [viewer, outline, tasks] = await windows(page);
    const [viewerId, notesId] = viewer.tabs;
    const layout = async () => (await windows(page)).map((w) => [w.tabs, w.active]);
    const before = await layout();

    // Nowhere but on a tab, and never across two of them.
    const strip = await page.evaluate(`(() => { const r = document.querySelector('.dotab-tab-bar').getBoundingClientRect(); const last = document.querySelector('.dotab-launcher__toggle').getBoundingClientRect(); return [(last.right + r.right) / 2, r.y + r.height / 2, r.right - last.right]; })()`);
    await press('middle', strip.slice(0, 2));
    await press('middle', await places(`document.querySelector('.dotab-launcher__toggle')`));
    await press('middle', await places(`document.querySelector('.dotab-window__control')`));
    await press('middle', [viewer.x + 200, viewer.y + 400]);
    const elsewhere = { layout: await layout(), menu: await page.evaluate('dt.menu()'), prevented: (await heard()).filter(([, , prevented]) => prevented) };
    await press('middle', await label(notesId), await label(viewerId));
    const across = await layout();
    await heard();
    rec.check('middle.elsewhere', "the middle button on the strip beside its tabs, on the \"+\", on a window's control and in a tab's body does nothing and is left to the browser; pressed on one tab and released on another it closes, moves and brings forward neither",
      strip[2] > 20 && same(elsewhere, { layout: before, menu: null, prevented: [] }) && same(across, before), { strip, elsewhere, across });

    await press('left', await label(notesId));
    const left = await layout();
    await press('left', await label(viewerId));
    await press('right', await label(notesId));
    const right = { layout: await layout(), menu: await page.evaluate(`!!document.querySelector('.dotab-menu[data-menu="tab"]')`) };
    await page.press('Escape');
    await page.frames();
    const others = await heard();
    rec.check('middle.others', 'the main button still brings a tab forward and the other one opens its menu, neither closes it, and the default of neither press is prevented',
      same(left[0], [viewer.tabs, notesId]) && same(right, { layout: before, menu: true }) && others.every(([, , prevented]) => !prevented), { left, right, others });

    // The tab behind, with the keyboard in a field of another: neither the front nor the keyboard moves.
    await page.evaluate(`(() => { const field = document.createElement('input'); field.id = 'middle-field'; dt.body('${viewerId}').append(field); field.focus(); return true; })()`);
    await press('middle', await label(notesId));
    const behind = { layout: await layout(), focus: await page.evaluate('document.activeElement.id'), typed: await page.evaluate(`document.querySelector('#middle-field').value`), heard: await heard() };
    rec.check('middle.behind', 'the middle button on a tab behind another closes it alone; the tab in front and the keyboard stay, and the defaults of the press, the release and the click are prevented',
      same(behind, { layout: [[[viewerId], viewerId], ...before.slice(1)], focus: 'middle-field', typed: '', heard: [['mousedown', 1, true], ['mouseup', 1, true], ['auxclick', 1, true]] }), behind);

    // On the close mark: once, so the tab that slides under the pointer stays.
    await page.evaluate(`dt.openLauncher('${viewer.id}')`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('notes')`);
    await page.frames();
    const opened = (await windows(page))[0].tabs;
    await press('middle', await places(`dt.tab('${viewerId}').querySelector('.dotab-tab-strip__close')`));
    const mark = (await windows(page))[0].tabs;
    rec.check('middle.mark', 'the middle button on the close mark closes that tab, once', opened.length === 2 && same(mark, [opened[1]]), { opened, mark });

    // A window's last tab: its window goes, as by the close mark; the desk's last leaves it empty.
    await press('middle', await label(outline.tabs[0]));
    const collapsed = (await windows(page)).map((w) => w.tabs);
    await press('middle', await label(tasks.tabs[0]));
    await press('middle', await label(opened[1]));
    const last = await windows(page);
    rec.check('middle.last', "the middle button on a window's last tab takes the window with it, and on the desk's last tab leaves an empty window",
      same(collapsed, [[opened[1]], tasks.tabs]) && last.length === 1 && last[0].empty, { collapsed, last });

    quiet(page, 'middle');
    await page.close();
  },

  /* ── A tab's menu ──────────────────────────────────────────────────────────────────────── */
  async tabmenu() {
    const page = await open();
    let seen = await windows(page);
    const [left, top, bottom] = seen;
    const [viewerId, notesId] = left.tabs;
    const menu = () => page.evaluate(`(() => { const m = document.querySelector('.dotab-menu'); if (!m) return null; const r = m.getBoundingClientRect(); return { kind: m.dataset.menu, name: m.getAttribute('aria-label'), x: Math.round(r.left), y: Math.round(r.top), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, entries: dt.all('.dotab-menu__item', m).map((e) => [e.dataset.menuItem, e.textContent, e.disabled]), focused: document.activeElement?.dataset?.menuItem ?? null }; })()`);
    const focusedTab = () => page.evaluate(`document.activeElement?.closest('[role="tab"]')?.dataset.tabId ?? null`);

    // Along the strip without a drag: Move left and Move right, each disabled at its end.
    const openOn = async (tabId) => {
      await page.evaluate(`(() => { const r = dt.tab(${JSON.stringify(tabId)}).getBoundingClientRect(); dt.tab(${JSON.stringify(tabId)}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 })); return true; })()`);
      await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
      await page.frames();
      return menu();
    };
    const atEnd = await openOn(notesId);
    await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="move-left"]').click()`);
    await page.frames();
    const movedLeft = { tabs: (await windows(page))[0].tabs, front: (await windows(page))[0].active, focus: await focusedTab() };
    const atStart = await openOn(notesId);
    await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="move-right"]').click()`);
    await page.frames();
    const movedRight = (await windows(page))[0].tabs;
    const disabled = (seen) => seen.entries.filter(([, , off]) => off).map(([id]) => id);
    rec.check('tabmenu.roving', 'the tab moved by the menu, which holds the keyboard, is its strip\'s one stop of the Tab order',
      await page.evaluate(`dt.tab(${JSON.stringify(notesId)}).tabIndex === 0 && dt.all('[role="tab"][tabindex="0"]', dt.tab(${JSON.stringify(notesId)}).parentElement).length === 1`), null);
    rec.check('tabmenu.reorder', 'Move left puts the tab one place left along its strip, as a drag does, without bringing it forward and with the keyboard on it; Move right puts it back; each is disabled at its end of the strip',
      same(disabled(atEnd), ['move-right']) && same(movedLeft, { tabs: [notesId, viewerId], front: viewerId, focus: notesId })
        && same(disabled(atStart), ['move-left']) && same(movedRight, [viewerId, notesId]),
      { atEnd: disabled(atEnd), movedLeft, atStart: disabled(atStart), movedRight });

    // The pointer's other button, on a tab behind another.
    const at = await page.evaluate(`(() => { const r = dt.tab(${JSON.stringify(notesId)}).getBoundingClientRect(); dt.tab(${JSON.stringify(notesId)}).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 })); return [Math.round(r.left + 20), Math.round(r.top + 10)]; })()`);
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    await page.frames();
    const opened = await menu();
    rec.check('tabmenu.pointer', "the pointer's other button opens a tab's menu where it stands: to each other window by its name, left and right along the strip, split to the right and downwards, close, close the others",
      opened.kind === 'tab' && opened.name === 'Menu of Notes' && opened.x === at[0] && opened.y === at[1] && opened.inside
        && same(opened.entries.map(([id]) => id), [`move:${top.id}`, `move:${bottom.id}`, 'move-left', 'move-right', 'split-right', 'split-down', 'close', 'close-others'])
        && opened.entries[0][1] === 'Move to Window 2: Outline' && opened.entries[1][1] === 'Move to Window 3: Tasks' && same(disabled(opened), ['move-right']), opened);
    await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="move:${top.id}"]').click()`);
    await page.frames();
    seen = await windows(page);
    rec.check('tabmenu.move', 'Move to another window moves the tab there, in front and focused, with the keyboard on it',
      same(seen[1].tabs, [top.tabs[0], notesId]) && seen[1].active === notesId && seen[1].focused && await focusedTab() === notesId && await menu() === null, { seen, focus: await focusedTab() });

    await page.press('F10', { shift: true });
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    await page.frames();
    const byKeys = await menu();
    const tabBox = await page.evaluate(`dt.box(dt.tab(${JSON.stringify(notesId)}))`);
    for (let step = 0; step < 6 && (await menu()).focused !== 'split-right'; step += 1) await page.press('ArrowDown');
    await page.press('Enter');
    await page.frames();
    seen = await windows(page);
    const split = seen.find((w) => w.tabs.includes(notesId));
    const from = seen.find((w) => w.id === top.id);
    rec.check('tabmenu.keyboard', 'Shift+F10 opens the menu under the tab with the keyboard on its first entry, and Split to the right, chosen by the keys, puts the tab in a new window at the right',
      byKeys.focused === `move:${left.id}` && byKeys.y === tabBox.y + tabBox.h && same(split.tabs, [notesId]) && split.x === from.x + from.w + 6 && split.y === from.y && split.focused && await focusedTab() === notesId,
      { byKeys, tabBox, split, from });

    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('pulse')`);
    await page.frames();
    await page.evaluate(`dt.tab(${JSON.stringify(viewerId)}).focus()`);
    await page.press('ContextMenu');
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    await page.press('Escape');
    const escaped = { menu: await menu(), focus: await focusedTab() };
    await page.press('ContextMenu');
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="close-others"]').click()`);
    await page.frames();
    seen = await windows(page);
    const alone = seen.find((w) => w.id === left.id);
    await page.press('ContextMenu');
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    const single = await menu();
    await page.press('Escape');
    rec.check('tabmenu.close-others', 'the Menu key opens it too, and Escape closes it with the keyboard back on the tab; Close the other tabs leaves the tab alone in its window, where moving along the strip, a split and closing the others are then not offered',
      escaped.menu === null && escaped.focus === viewerId && same(alone.tabs, [viewerId])
        && same(disabled(single), ['move-left', 'move-right', 'split-right', 'split-down', 'close-others']), { escaped, alone, single });

    // The collapsed strip stands for every window: moving along it and closing alone.
    await page.viewport(700, 900);
    const strip = (await windows(page))[0].tabs;
    const collapsedMenu = await openOn(strip[1]);
    await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="move-left"]').click()`);
    await page.frames();
    const collapsedMoved = (await windows(page))[0].tabs;
    await page.viewport(1440, 900);
    rec.check('tabmenu.collapsed', 'on the collapsed strip a tab\'s menu moves it along the strip and closes it, and Move left moves it there as a drag along the strip does',
      same(collapsedMenu.entries.map(([id]) => id), ['move-left', 'move-right', 'close']) && same(collapsedMoved, [strip[1], strip[0], ...strip.slice(2)]), { collapsedMenu, strip, collapsedMoved });

    quiet(page, 'tabmenu');
    await page.close();
  },

  /* ── A window's menu ───────────────────────────────────────────────────────────────────── */
  async windowmenu() {
    const page = await open();
    let seen = await windows(page);
    const [left, top, bottom] = seen;
    const plane = await page.evaluate(`dt.box(document.querySelector('.dotab-plane'))`);
    const handleOf = (windowId) => `document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-window__drag-handle')`;
    const menu = () => page.evaluate(`(() => { const m = document.querySelector('.dotab-menu'); return m ? { kind: m.dataset.menu, name: m.getAttribute('aria-label'), entries: dt.all('.dotab-menu__item', m).map((e) => [e.dataset.menuItem, e.textContent, e.disabled]), focused: document.activeElement?.dataset?.menuItem ?? null } : null; })()`);
    const choose = async (windowId, entry) => {
      await page.evaluate(`${handleOf(windowId)}.click()`);
      await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
      await page.evaluate(`document.querySelector('.dotab-menu [data-menu-item="${entry}"]').click()`);
      await page.frames();
      return windows(page);
    };

    await page.evaluate(`${handleOf(left.id)}.click()`);
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    const opened = await menu();
    rec.check('windowmenu.entries', 'the move control pressed without a drag opens the window\'s menu: trade places with each other window by its name, make the sides equal, widen, narrow, taller, shorter; what does not apply disabled',
      opened.kind === 'window' && opened.name === 'Menu of Window 1'
        && same(opened.entries.map(([id]) => id), [`swap:${top.id}`, `swap:${bottom.id}`, 'even', 'widen', 'narrow', 'taller', 'shorter'])
        && opened.entries[0][1] === 'Trade places with Window 2: Outline'
        && same(opened.entries.filter(([, , disabled]) => disabled).map(([id]) => id), ['even', 'taller', 'shorter'])
        && await page.evaluate(`${handleOf(left.id)}.getAttribute('aria-expanded')`) === 'true', opened);
    await page.evaluate(`${handleOf(left.id)}.click()`);
    rec.check('windowmenu.toggle', 'a second press of the control closes the menu', await page.settles(`!document.querySelector('.dotab-menu')`), null);

    seen = await choose(left.id, 'widen');
    const widened = seen.find((w) => w.id === left.id);
    seen = await choose(left.id, 'even');
    const evened = seen.find((w) => w.id === left.id);
    seen = await choose(bottom.id, 'taller');
    const taller = seen.find((w) => w.id === bottom.id);
    rec.check('windowmenu.sizes', 'Widen gives the window a twentieth more of its split, Make both sides equal halves it again, and Make taller grows a window below another',
      near(widened.w - left.w, plane.w * 0.05, 2) && near(evened.w, left.w, 1) && near(taller.h - bottom.h, (top.h + bottom.h + 6) * 0.05, 2),
      { left: left.w, widened: widened.w, evened: evened.w, bottom: bottom.h, taller: taller.h });

    seen = await choose(left.id, `swap:${top.id}`);
    rec.check('windowmenu.swap', 'Trade places with another window trades the two windows\' tabs, the windows keeping their places',
      same(seen.find((w) => w.id === left.id).titles, top.titles) && same(seen.find((w) => w.id === top.id).titles, left.titles), seen.map((w) => [w.id, w.titles]));

    await page.evaluate(`${handleOf(left.id)}.focus()`);
    await page.press('Enter');
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu')`);
    await page.frames();
    const byKeys = await menu();
    await page.press('Escape');
    rec.check('windowmenu.keyboard', 'Enter on the control opens the menu with the keyboard on its first entry, and Escape gives the keyboard back to the control',
      byKeys.focused === `swap:${top.id}` && await page.settles(`!document.querySelector('.dotab-menu') && document.activeElement === ${handleOf(left.id)}`), byKeys);

    await page.viewport(700, 900);
    const collapsed = await page.evaluate(`(() => { const h = document.querySelector('.dotab-window__drag-handle'); h.click(); return { popup: h.getAttribute('aria-haspopup'), menu: !!document.querySelector('.dotab-menu') }; })()`);
    await page.viewport(1440, 900);
    rec.check('windowmenu.collapsed', 'the collapsed strip, which stands for every window, has no window menu', collapsed.popup === null && !collapsed.menu, collapsed);

    // A window menu open while a program closes the other window: it closes, the keyboard on the move control, and stays closed.
    for (let rounds = 0; rounds < 4 && (await windows(page)).length > 2; rounds += 1) {
      await page.evaluate(`${control((await windows(page))[2].id, 'Close window')}.click()`);
      await page.frames();
    }
    const [keep, other] = await windows(page);
    await page.evaluate(`${handleOf(keep.id)}.focus()`);
    await page.press('Enter');
    await page.waitFor('the window menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    await page.frames();
    await page.evaluate(`${control(other.id, 'Close window')}.click()`);
    await page.frames();
    await page.frames();
    const gone = await page.evaluate(`({ menu: !!document.querySelector('.dotab-menu'), handle: document.activeElement === ${handleOf(keep.id)} })`);
    await page.evaluate(`${control(keep.id, 'Split right')}.click()`);
    await page.frames();
    await page.frames();
    const back = { windows: (await windows(page)).length, menu: await page.evaluate(`!!document.querySelector('.dotab-menu')`) };
    rec.check('windowmenu.withdrawn', 'a window menu that stops being offered while open (the other window closed) closes, gives the keyboard to the move control, and does not come back with a second window',
      same(gone, { menu: false, handle: true }) && same(back, { windows: 2, menu: false }), { gone, back });

    // The lone window of a desk would offer nothing to choose: it has no menu.
    for (let rounds = 0; rounds < 4 && (await windows(page)).length > 1; rounds += 1) {
      await page.evaluate(`${control((await windows(page))[1].id, 'Close window')}.click()`);
      await page.frames();
    }
    const lone = await page.evaluate(`(() => { const h = document.querySelector('.dotab-window__drag-handle'); h.click(); return { windows: dt.windows().length, popup: h.getAttribute('aria-haspopup'), menu: !!document.querySelector('.dotab-menu') }; })()`);
    rec.check('windowmenu.lone', "the lone window has no window menu, since nothing in it could be chosen: its move control is a drag handle alone", lone.windows === 1 && lone.popup === null && !lone.menu, lone);

    // A menu with no entry to choose holds the keyboard itself, so Escape closes it; over a menu the other button opens nothing.
    await page.evaluate(`demoMenu([{ id: 'none', label: 'Nothing to choose', disabled: true }])`);
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="check"]')`);
    await page.frames();
    const held = await page.evaluate(`({ self: document.activeElement === document.querySelector('.dotab-menu[data-menu="check"]'), ring: getComputedStyle(document.querySelector('.dotab-menu')).outlineStyle, other: (() => { const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true }); document.querySelector('.dotab-menu').dispatchEvent(event); return event.defaultPrevented; })() })`);
    await page.press('Escape');
    rec.check('windowmenu.nothing-to-choose', 'a menu with no entry to choose takes the keyboard itself, shows the ring of the keyboard, and closes on Escape; the other button over a menu opens no menu of the browser\'s',
      held.self && held.ring === 'solid' && held.other && await page.settles(`!document.querySelector('.dotab-menu')`), held);

    quiet(page, 'windowmenu');
    await page.close();
  },

  /* ── A launcher of two levels ──────────────────────────────────────────────────────────── */
  async nested() {
    const shape = `(m) => { const box = (e) => e.getBoundingClientRect(); const r = box(m); const all = dt.all('.dotab-launcher__entry', m); const group = m.querySelector('.dotab-launcher__children'); return {
      order: all.map((e) => e.dataset.entryId), role: group?.getAttribute('role') ?? null,
      named: group ? document.getElementById(group.getAttribute('aria-labelledby'))?.textContent ?? null : null,
      under: group ? dt.all('.dotab-launcher__entry', group).map((e) => e.dataset.entryId) : [],
      set: group ? Math.round(box(group.querySelector('.dotab-launcher__entry')).left - box(all[0]).left) : 0,
      heights: all.map((e) => Math.round(box(e).height)), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
      wide: all.every((e) => box(e).right <= r.right + 0.5) && m.scrollWidth <= m.clientWidth, line: group ? getComputedStyle(group).borderLeftStyle : null }; }`;
    const plus = `document.querySelector('.dotab-launcher__toggle')`;
    const menu = `document.querySelector('body > .dotab-launcher__menu')`;
    const at = (page) => page.evaluate('document.activeElement?.dataset?.entryId ?? null');
    const openByKey = async (page) => {
      await page.evaluate(`${plus}.focus()`);
      await page.press('Enter');
      await page.waitFor('the menu', `!!${menu}`);
      await page.frames();
    };
    const order = ['projects', 'alpha', 'chogyeok', 'long', 'calculator', 'archive'];
    const page = await open('/?launcher=nested');
    await openByKey(page);
    const drawn = await page.evaluate(`(${shape})(${menu})`);
    rec.check('nested.drawn', "an entry's children stand under it, set in, in a group named by it, before the entry that follows it", same(drawn.order, order) && drawn.role === 'group' && drawn.named === 'Projects' && same(drawn.under, ['alpha', 'chogyeok', 'long']) && drawn.set >= 16 && drawn.line === 'solid' && drawn.inside && drawn.wide, drawn);
    const walked = [await at(page)];
    for (let step = 0; step < order.length; step += 1) {
      await page.press('ArrowDown');
      walked.push(await at(page));
    }
    await page.press('End');
    const end = await at(page);
    await page.press('ArrowUp');
    await page.press('ArrowUp');
    const up = await at(page);
    await page.press('Home');
    rec.check('nested.arrows', 'the arrows, Home and End walk both levels in the order seen, round the ends', same(walked, [...order, 'projects']) && end === 'archive' && up === 'long' && await at(page) === 'projects', { walked, end, up });
    const type = async (key, more = {}) => {
      await page.evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true, ...${JSON.stringify(more)} }))`);
      return at(page);
    };
    const pause = () => page.evaluate('new Promise((done) => setTimeout(done, 750))');
    const letters = [await type('a'), await type('a'), await type('a')];
    await pause();
    const hangul = await type('ㅊ');
    await pause();
    const word = [await type('a'), await type('s')];
    await pause();
    const left = [await type('c', { isComposing: true }), await type('ArrowDown', { isComposing: true }), await type('c', { ctrlKey: true })];
    rec.check('nested.letters', 'a typed letter goes to the next entry of either level that begins with it, a Hangul consonant to its syllable, letters typed together to the entry they begin; a composition and a command are left alone',
      same(letters, ['alpha', 'long', 'archive']) && hangul === 'chogyeok' && same(word, ['long', 'long']) && same(left, ['long', 'long', 'long']), { letters, hangul, word, left });
    // As some browsers send a composition's keys: the code 229 and no word of a composition.
    await page.press('ArrowDown', { composed: true });
    const unmoved = await at(page);
    await page.evaluate(`window.reached = []; document.addEventListener('keydown', (event) => window.reached.push(event.key))`);
    await type('a');
    await type('z');
    await page.press('Home');
    const reached = await page.evaluate('window.reached');
    rec.check('nested.keys-kept', 'the code of a composition alone moves nothing; a letter that finds an entry does not reach the page, one that finds none does', unmoved === 'long' && !reached.includes('a') && reached.includes('z'), { unmoved, reached });
    await page.press('Escape', { composed: true });
    const kept = await page.evaluate(`!!${menu}`);
    await page.press('Escape');
    rec.check('nested.escape', 'the Escape of a composition leaves the menu open, any other closes it and gives the focus back', kept && await page.settles(`!${menu} && document.activeElement === ${plus}`), kept);
    await openByKey(page);
    await page.evaluate(`${menu}.querySelector('[data-entry-id="chogyeok"]').click()`);
    await page.frames();
    const [first] = await windows(page);
    rec.check('nested.choose', 'a child chosen is handed to the program as any entry is', same(await page.evaluate('demoLog.chosen.map((c) => ({ ...c }))'), [{ id: 'chogyeok', windowId: first.id }]));
    await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${first.id}"] [aria-label="Split right"]').click()`);
    await page.frames();
    await page.evaluate(`${plus}.click()`);
    await page.waitFor('the menu', `!!${menu}`);
    const inline = await page.evaluate(`(${shape})(document.querySelector('.dotab-window__empty .dotab-launcher__menu'))`);
    const twice = await page.evaluate(`(() => { const ids = dt.all('.dotab-launcher__menu [id]').map((e) => e.id); return { ids: ids.length, own: new Set(ids).size }; })()`);
    rec.check('nested.inline', 'an empty window lists the same two levels, and two launchers drawn at once share no id', same(inline.order, order) && inline.named === 'Projects' && inline.role === 'group' && inline.wide && twice.ids === 2 && twice.own === 2, { inline, twice });
    // The program's list changes above the entry with the keyboard: it keeps its element and the focus.
    const empty = `document.querySelector('.dotab-window__empty .dotab-launcher__menu')`;
    await page.press('Escape');
    const heldIn = async (id, gone) => {
      await page.evaluate(`(() => { demoLog.without = []; const e = ${empty}.querySelector('[data-entry-id="${id}"]'); e.focus(); window.held = e; demoLog.without = ['${gone}']; })()`);
      await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${first.id}"] [aria-label="Split down"]').click()`);
      await page.frames();
      return page.evaluate(`({ gone: !${empty}.querySelector('[data-entry-id="${gone}"]'), same: window.held.isConnected, focused: document.activeElement === window.held })`);
    };
    const childHeld = await heldIn('long', 'alpha');
    const entryHeld = await heldIn('archive', 'calculator');
    rec.check('nested.focus-kept', 'an entry or a child keeps its element, and the keyboard its place, when one above it leaves the list', [childHeld, entryHeld].every((held) => held.gone && held.same && held.focused), { childHeld, entryHeld });
    quiet(page, 'nested');
    await page.close();

    for (const size of [{ width: 320, height: 640, touch: true }, { width: 320, height: 150, touch: true }, { width: 1000, height: 150 }]) {
      const small = await open('/?launcher=nested', size);
      await openByKey(small);
      const seen = await small.evaluate(`(${shape})(${menu})`);
      await small.press('End');
      const last = await small.evaluate(`(() => { const e = document.activeElement.getBoundingClientRect(); const m = ${menu}.getBoundingClientRect(); return e.top >= m.top - 1 && e.bottom <= m.bottom + 1; })()`);
      rec.check(`nested.small-${size.width}x${size.height}`, 'the menu stays inside a small screen, scrolls to its last entry, cuts a very long name, and under a finger every entry is 40 pixels high', seen.inside && seen.wide && last && seen.heights.every((h) => h >= (size.touch ? 40 : 27)), { seen, last });
      quiet(small, `nested.small-${size.width}x${size.height}`);
      await small.close();
    }

    // A program without children: no class, no element and no id of the second level.
    const flat = await open('/?launcher=documents', { width: 600, height: 600, touch: true });
    await openByKey(flat);
    const plain = await flat.evaluate(`({ nested: ${menu}.className, children: dt.all('.dotab-launcher__children', ${menu}).length, ids: dt.all('.dotab-launcher__label[id]', ${menu}).length, heights: dt.all('.dotab-launcher__entry', ${menu}).map((e) => Math.round(e.getBoundingClientRect().height)) })`);
    rec.check('nested.none', 'a launcher without children is drawn as before, under a finger too', plain.nested === 'dotab-launcher__menu dotab-launcher__menu--entries' && plain.children === 0 && plain.ids === 0 && plain.heights.every((h) => h < 48), plain);
    quiet(flat, 'nested.none');
    await flat.close();
  },

  /* ── A launcher of the program's own entries ───────────────────────────────────────────── */
  async entries() {
    const toggleOf = (windowId) => `document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-launcher__toggle')`;
    const menuOf = `(() => { const m = document.querySelector('body > .dotab-launcher__menu'); if (!m) return null; const r = m.getBoundingClientRect(); return {
      entries: m.classList.contains('dotab-launcher__menu--entries'), role: m.getAttribute('role'),
      groups: dt.all('.dotab-launcher__category', m).map((c) => ({ title: c.querySelector('.dotab-launcher__category-title')?.textContent ?? null, entries: dt.all('.dotab-launcher__entry', c).map((e) => e.dataset.entryId) })),
      first: (() => { const e = m.querySelector('.dotab-launcher__entry'); return e ? { role: e.getAttribute('role'), label: e.querySelector('.dotab-launcher__label').textContent, detail: e.querySelector('.dotab-launcher__detail')?.textContent ?? null, glyph: e.querySelector('.dotab-launcher__glyph')?.textContent ?? null } : null; })(),
      heights: dt.all('.dotab-launcher__entry', m).map((e) => Math.round(e.getBoundingClientRect().height)),
      inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, scrolls: m.scrollHeight > m.clientHeight + 1, focused: document.activeElement?.dataset?.entryId ?? null,
      empty: m.querySelector('.dotab-launcher__empty') ? { text: m.querySelector('.dotab-launcher__empty').textContent, role: m.querySelector('.dotab-launcher__empty').getAttribute('role'), disabled: m.querySelector('.dotab-launcher__empty').getAttribute('aria-disabled'), focused: document.activeElement === m.querySelector('.dotab-launcher__empty') } : null,
    }; })()`;
    const chosen = (page) => page.evaluate('demoLog.chosen.map((c) => ({ ...c }))');

    const page = await open('/?launcher=documents');
    const [left, top, bottom] = await windows(page);
    const readsBefore = await page.evaluate('demoLog.reads');
    await page.evaluate(`${toggleOf(top.id)}.click()`);
    await page.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    const listed = await page.evaluate(menuOf);
    rec.check('entries.listed', "with a launcher of the program's own, the \"+\" lists its entries in place of the types, under their groups in the order given, each with its label, muted second line and glyph, at least 24 pixels tall, inside the viewport",
      listed.entries && listed.role === 'menu' && same(listed.groups, [{ title: 'Handbooks', entries: ['handbook', 'safety'] }, { title: 'Audits', entries: ['audit'] }])
        && listed.first.role === 'menuitem' && listed.first.label === 'Warehouse handbook' && /^\d+ lines$/.test(listed.first.detail) && listed.first.glyph === 'DO' && listed.heights.every((h) => h >= 24) && listed.inside
        && await page.evaluate('demoLog.reads') > readsBefore, listed);

    await page.evaluate(`document.querySelector('body > .dotab-launcher__menu [data-entry-id="audit"]').click()`);
    await page.frames();
    await page.evaluate(`${toggleOf(bottom.id)}.click()`);
    await page.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    await page.evaluate(`document.querySelector('body > .dotab-launcher__menu [data-entry-id="safety"]').click()`);
    await page.frames();
    const seen = await windows(page);
    rec.check('entries.choose', 'choosing an entry tells the program which entry and the window whose launcher was used; the program opens it there (dotab opens nothing itself)',
      same(await chosen(page), [{ id: 'audit', windowId: top.id }, { id: 'safety', windowId: bottom.id }])
        && seen[1].titles.includes('Audit checklist') && seen[2].titles.includes('Safety notes'), await chosen(page));

    // The keyboard: Enter opens with the first entry in hand, the arrows, Home and End walk, Escape gives "+" back, Space chooses.
    await page.evaluate(`${toggleOf(left.id)}.focus()`);
    await page.press('Enter');
    await page.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    await page.frames();
    const walk = [(await page.evaluate(menuOf)).focused];
    for (const key of ['ArrowDown', 'End', 'Home', 'ArrowUp']) {
      await page.press(key);
      walk.push(await page.evaluate(`document.activeElement?.dataset?.entryId ?? null`));
    }
    await page.press('Escape');
    const escaped = await page.evaluate(`({ menu: !!document.querySelector('body > .dotab-launcher__menu'), plus: document.activeElement === ${toggleOf(left.id)} })`);
    await page.press('Enter');
    await page.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    await page.frames();
    await page.press('ArrowDown');
    await page.press(' ');
    await page.frames();
    rec.check('entries.keyboard', 'from the keyboard the menu of entries is worked as the menu of types: the first entry in hand, Down, End, Home and Up walk it, Escape gives the "+" back, Space chooses',
      same(walk, ['handbook', 'safety', 'audit', 'handbook', 'audit']) && same(escaped, { menu: false, plus: true })
        && same((await chosen(page)).at(-1), { id: 'safety', windowId: left.id }), { walk, escaped, chosen: await chosen(page) });

    // The inline launcher of an empty window lists the same entries in the same order, and chooses there.
    await page.evaluate(`${control(top.id, 'Split right')}.click()`);
    await page.frames();
    const fresh = (await windows(page)).find((w) => w.empty);
    const inline = await page.evaluate(`dt.all('.dotab-window[data-window-id="${fresh.id}"] .dotab-window__empty .dotab-launcher__entry').map((e) => e.dataset.entryId)`);
    await page.evaluate(`document.querySelector('.dotab-window[data-window-id="${fresh.id}"] .dotab-window__empty [data-entry-id="handbook"]').click()`);
    await page.frames();
    rec.check('entries.inline', "an empty window's launcher lists the same entries in the same order, and an entry chosen there is told that window",
      same(inline, ['handbook', 'safety', 'audit']) && same((await chosen(page)).at(-1), { id: 'handbook', windowId: fresh.id }), { inline, chosen: await chosen(page) });
    quiet(page, 'entries');
    await page.close();

    // No entry: the words, as a disabled entry that takes the keyboard, and Escape still closes.
    const empty = await open('/?launcher=empty');
    const [first] = await windows(empty);
    await empty.evaluate(`${toggleOf(first.id)}.focus()`);
    await empty.press('Enter');
    await empty.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    await empty.frames();
    const none = await empty.evaluate(menuOf);
    await empty.press('Escape');
    rec.check('entries.empty', 'a launcher with no entry shows its words as a disabled entry that holds the keyboard, and Escape closes it',
      same(none.empty, { text: 'No document to open', role: 'menuitem', disabled: 'true', focused: true }) && none.groups.length === 0
        && await empty.settles(`!document.querySelector('body > .dotab-launcher__menu')`), none);
    quiet(empty, 'entries.empty');
    await empty.close();

    // Forty entries in a 900-pixel viewport: the menu stays inside it and scrolls, and the keyboard reaches the last.
    const many = await open('/?launcher=many');
    const [one] = await windows(many);
    await many.evaluate(`${toggleOf(one.id)}.focus()`);
    await many.press('Enter');
    await many.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    await many.frames();
    const long = await many.evaluate(menuOf);
    await many.press('End');
    await many.frames();
    const last = await many.evaluate(`(() => { const m = document.querySelector('body > .dotab-launcher__menu'); const e = document.activeElement; const r = e.getBoundingClientRect(), b = m.getBoundingClientRect(); const detail = e.querySelector('.dotab-launcher__detail'); return { id: e.dataset.entryId, inView: r.top >= b.top - 1 && r.bottom <= b.bottom + 1, cut: detail.scrollWidth > detail.clientWidth, ellipsis: getComputedStyle(detail).textOverflow }; })()`);
    await many.press('Enter');
    await many.frames();
    rec.check('entries.many', 'forty entries at 900 pixels: the menu stays inside the viewport and scrolls inside, every entry at least 24 pixels, a long second line cut with an ellipsis, and End reaches the last entry in view, which Enter chooses',
      long.inside && long.scrolls && long.heights.length === 40 && long.heights.every((h) => h >= 24)
        && same(last, { id: 'entry-40', inView: true, cut: true, ellipsis: 'ellipsis' }) && same((await chosen(many)).at(-1), { id: 'entry-40', windowId: one.id }), { long: { inside: long.inside, scrolls: long.scrolls, count: long.heights.length }, last });
    quiet(many, 'entries.many');
    await many.close();

    // However many windows are empty, the entries are read once a redraw and the same list handed to
    // each: with entries that say how often they were read, two empty windows say the same.
    const counting = await open('/?launcher=counting');
    const firstWindow = (await windows(counting))[0].id;
    await counting.evaluate(`${control(firstWindow, 'Split down')}.click()`);
    await counting.frames();
    await counting.evaluate(`${control(firstWindow, 'Split right')}.click()`);
    await counting.frames();
    await counting.evaluate(`dt.select(dt.windows()[0].tabs[1])`);
    await counting.frames();
    const said = await counting.evaluate(`dt.windows().filter((w) => w.empty).map((w) => document.querySelector('.dotab-window[data-window-id="' + w.id + '"] .dotab-window__empty .dotab-launcher__detail').textContent)`);
    rec.check('entries.read-once', 'the entries are read once a redraw of the desk, whatever the number of empty windows, and every empty window is handed the same list',
      said.length === 2 && said[0] === said[1], said);
    quiet(counting, 'entries.counting');
    await counting.close();

    // A program's entries() that throws costs the launcher its entries, not the desk: the empty
    // words, in the "+" and in an empty window, and the failure told once on the console.
    const throwing = await open('/?launcher=throwing');
    const throwingWindows = await windows(throwing);
    await throwing.evaluate(`document.querySelector('.dotab-window[data-window-id="${throwingWindows[1].id}"] .dotab-launcher__toggle').click()`);
    await throwing.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    const broken = await throwing.evaluate(`({ empty: document.querySelector('body > .dotab-launcher__menu .dotab-launcher__empty')?.textContent ?? null })`);
    await throwing.press('Escape');
    await throwing.evaluate(`${control(throwingWindows[1].id, 'Split right')}.click()`);
    await throwing.frames();
    await throwing.evaluate(`document.querySelector('.dotab-window[data-window-id="${throwingWindows[2].id}"] .dotab-launcher__toggle').click()`);
    await throwing.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    await throwing.press('Escape');
    const stood = { windows: (await windows(throwing)).length, inline: await throwing.evaluate(`document.querySelector('.dotab-window__empty .dotab-launcher__empty')?.textContent ?? null`), told: throwing.problems.filter((problem) => problem.includes('entries() threw')).length, others: throwing.problems.filter((problem) => !problem.includes('entries() threw') && !problem.includes('broke its entries')).length };
    throwing.forget();
    rec.check('entries.throwing', "an entries() that throws leaves the desk standing: the \"+\" and an empty window show the empty words, and the failure is told once on the console",
      broken.empty === 'Nothing to open' && stood.windows === 4 && stood.inline === 'Nothing to open' && stood.told === 1 && stood.others === 0, { broken, stood });
    await throwing.close();

    // An entries() array holding a null and a row without a label among good rows: the good rows
    // show, in the "+" and in an empty window, the desk stands, and the dropped rows are told once.
    const ragged = await open('/?launcher=ragged');
    const raggedWindows = await windows(ragged);
    await ragged.evaluate(`document.querySelector('.dotab-window[data-window-id="${raggedWindows[1].id}"] .dotab-launcher__toggle').click()`);
    await ragged.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    const shown = await ragged.evaluate(`dt.all('body > .dotab-launcher__menu .dotab-launcher__entry').map((e) => e.dataset.entryId)`);
    await ragged.press('Escape');
    await ragged.evaluate(`${control(raggedWindows[1].id, 'Split right')}.click()`);
    await ragged.frames();
    await ragged.evaluate(`${control(raggedWindows[1].id, 'Split down')}.click()`);
    await ragged.frames();
    const kept = { windows: (await windows(ragged)).length, inline: await ragged.evaluate(`dt.all('.dotab-window__empty').map((w) => dt.all('.dotab-launcher__entry', w).map((e) => e.dataset.entryId))`), told: ragged.problems.filter((problem) => problem.includes('rows that cannot be drawn')).length, others: ragged.problems.filter((problem) => !problem.includes('rows that cannot be drawn')).length };
    ragged.forget();
    rec.check('entries.ragged', 'an entries() array with a null and a row without a label among good rows: the good rows show in the "+" and in empty windows, the desk stands, and the dropped rows are told once',
      same(shown, ['first', 'second']) && kept.windows === 5 && kept.inline.length === 2 && kept.inline.every((ids) => same(ids, ['first', 'second'])) && kept.told === 1 && kept.others === 0, { shown, kept });
    await ragged.close();

    // A program's onChoose that throws costs the choice, not the desk, and is told once.
    const refusing = await open('/?launcher=refusing');
    const refusingWindow = (await windows(refusing))[0].id;
    for (let tries = 0; tries < 2; tries += 1) {
      await refusing.evaluate(`document.querySelector('.dotab-window[data-window-id="${refusingWindow}"] .dotab-launcher__toggle').click()`);
      await refusing.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
      await refusing.evaluate(`document.querySelector('body > .dotab-launcher__menu [data-entry-id="audit"]').click()`);
      await refusing.frames();
    }
    const refused = { windows: (await windows(refusing)).length, menu: await refusing.evaluate(`!!document.querySelector('body > .dotab-launcher__menu')`), chosen: (await chosen(refusing)).length, told: refusing.problems.filter((problem) => problem.includes('onChoose() threw')).length, uncaught: refusing.problems.filter((problem) => problem.startsWith('exception')).length };
    refusing.forget();
    rec.check('entries.refusing', 'an onChoose that throws leaves the desk standing and the menu closed, and the failure is told once on the console, never as an uncaught error',
      refused.windows === 3 && !refused.menu && refused.chosen === 2 && refused.told === 1 && refused.uncaught === 0, refused);
    await refusing.close();

    // A choice by the keyboard gives the keyboard back to the "+" when the program opens nothing
    // there (Enter, then Space), and the menu of types does the same.
    const keys = await open('/?launcher=many');
    const keysWindow = (await windows(keys))[0].id;
    const plusOf = (windowId) => `document.querySelector('.dotab-window[data-window-id="${windowId}"] .dotab-launcher__toggle')`;
    const afterKey = async (target, windowId, key, path = '') => {
      await target.evaluate(`${plusOf(windowId)}.focus()`);
      await target.press('Enter');
      await target.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
      await target.frames();
      if (path !== '') await target.press(path);
      await target.press(key);
      await target.frames();
      return target.evaluate(`({ menu: !!document.querySelector('body > .dotab-launcher__menu'), plus: document.activeElement === ${plusOf(windowId)} })`);
    };
    const byEnter = await afterKey(keys, keysWindow, 'Enter');
    const bySpace = await afterKey(keys, keysWindow, ' ', 'ArrowDown');
    const chosenByKeys = (await chosen(keys)).map((c) => c.id);
    quiet(keys, 'entries.keys');
    await keys.close();
    const typed = await open('/');
    const typedWindow = (await windows(typed))[1].id;
    const byType = await afterKey(typed, typedWindow, 'Enter', 'Home');
    quiet(typed, 'entries.types');
    await typed.close();
    rec.check('entries.focus-after-choice', 'after a choice by Enter or by Space the keyboard is back on the "+", in a launcher of entries whose program opens nothing and in the launcher of types alike, never on the page',
      same(byEnter, { menu: false, plus: true }) && same(bySpace, { menu: false, plus: true }) && same(chosenByKeys, ['entry-1', 'entry-2']) && same(byType, { menu: false, plus: true }),
      { byEnter, bySpace, chosenByKeys, byType });

    // The list read as the "+" opened holds while it stays open, whatever entries() would answer now.
    const held = await open('/?launcher=counting');
    const heldWindow = (await windows(held))[1].id;
    await held.evaluate(`${plusOf(heldWindow)}.click()`);
    await held.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    const atOpen = await held.evaluate(`document.querySelector('body > .dotab-launcher__menu .dotab-launcher__detail').textContent`);
    await held.evaluate(`(() => { demoLog.reads += 5; dt.select(dt.windows()[0].tabs[1]); return true; })()`);
    await held.frames();
    await held.frames();
    const whileOpen = await held.evaluate(`document.querySelector('body > .dotab-launcher__menu')?.querySelector('.dotab-launcher__detail').textContent ?? null`);
    await held.evaluate(`${plusOf(heldWindow)}.click()`);
    await held.frames();
    await held.evaluate(`${plusOf(heldWindow)}.click()`);
    await held.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
    const reopened = await held.evaluate(`document.querySelector('body > .dotab-launcher__menu .dotab-launcher__detail').textContent`);
    await held.press('Escape');
    quiet(held, 'entries.held');
    await held.close();
    rec.check('entries.held-while-open', 'the list read as the "+" opened holds while it stays open, though the desk redraws and entries() would answer otherwise; opened again, it is read again',
      atOpen === whileOpen && reopened !== atOpen, { atOpen, whileOpen, reopened });

    // A group of a launcher's menu is a group named by its heading, and the lists between the menu
    // and its entries say nothing of their own: in the launcher of entries and in that of types.
    const groupsOf = async (target, windowId) => {
      await target.evaluate(`${plusOf(windowId)}.click()`);
      await target.waitFor('the menu', `!!document.querySelector('body > .dotab-launcher__menu')`);
      const shape = await target.evaluate(`(() => { const m = document.querySelector('body > .dotab-launcher__menu'); return {
        groups: dt.all('.dotab-launcher__category', m).map((c) => ({ role: c.getAttribute('role'), named: c.getAttribute('aria-labelledby') !== null && document.getElementById(c.getAttribute('aria-labelledby'))?.textContent === c.querySelector('.dotab-launcher__category-title')?.textContent })),
        lists: dt.all('.dotab-launcher__list, .dotab-launcher__list > li', m).every((e) => e.getAttribute('role') === 'none'),
        tags: dt.all('.dotab-launcher__category', m).every((c) => c.tagName === 'SECTION' && c.querySelector(':scope > h3.dotab-launcher__category-title') !== null && c.querySelector(':scope > ul.dotab-launcher__list') !== null),
      }; })()`);
      const name = await target.accessibleName(`document.querySelector('body > .dotab-launcher__menu .dotab-launcher__category[role="group"]')`);
      await target.press('Escape');
      return { ...shape, name };
    };
    const grouped = await open('/?launcher=documents');
    const ofEntries = await groupsOf(grouped, (await windows(grouped))[0].id);
    quiet(grouped, 'entries.grouped');
    await grouped.close();
    const typesGrouped = await open('/');
    const ofTypes = await groupsOf(typesGrouped, (await windows(typesGrouped))[0].id);
    quiet(typesGrouped, 'entries.types-grouped');
    await typesGrouped.close();
    rec.check('entries.groups-named', "each heading's entries are a group named by the heading, the lists between say nothing of their own, and the elements and classes are those they were, in both launchers",
      [ofEntries, ofTypes].every((shape) => shape.groups.length > 0 && shape.groups.every((g) => g.role === 'group' && g.named) && shape.lists && shape.tags)
        // Chrome gives the name as the heading is drawn, in its small capitals.
        && ofEntries.name?.toLowerCase() === 'handbooks' && ofTypes.name?.toLowerCase() === 'work', { ofEntries, ofTypes });

    // F6 reaches an empty window whose launcher lists nothing: the words of the empty list, or with
    // a launcher of types that offers nothing, the window's first control.
    const f6Into = async (path) => {
      const target = await open(path);
      const [from] = await windows(target);
      await target.evaluate(`${control(from.id, 'Split right')}.click()`);
      await target.frames();
      const fresh = (await windows(target)).find((w) => w.empty);
      await target.evaluate(`document.querySelector('.dotab-window[data-window-id="${from.id}"] [role="tab"][tabindex="0"]').focus()`);
      await target.press('F6');
      const landed = await target.evaluate(`({ window: document.activeElement?.closest('.dotab-window')?.dataset.windowId ?? null, what: document.activeElement?.classList.contains('dotab-launcher__empty') ? 'empty words' : document.activeElement?.closest('.dotab-window__controls') ? 'control' : document.activeElement?.nodeName })`);
      quiet(target, `entries.f6 ${path}`);
      await target.close();
      return { ...landed, fresh: fresh.id };
    };
    const intoEmpty = await f6Into('/?launcher=empty');
    const intoBare = await f6Into('/?offers=none');
    rec.check('entries.f6-empty', 'F6 reaches an empty window whose launcher lists nothing: the words of an empty list of entries, or the first control of a window whose launcher of types offers nothing',
      intoEmpty.window === intoEmpty.fresh && intoEmpty.what === 'empty words' && intoBare.window === intoBare.fresh && intoBare.what === 'control', { intoEmpty, intoBare });

    // Without the option the launcher is the launcher of types it was.
    const plain = await open('/');
    const [any] = await windows(plain);
    await plain.evaluate(`${toggleOf(any.id)}.click()`);
    await plain.waitFor('the menu', 'dt.menu() !== null');
    const types = await plain.evaluate(`(() => { const m = document.querySelector('body > .dotab-launcher__menu'); return { className: m.className, entryIds: dt.all('[data-entry-id]', m).length, types: dt.all('[data-tab-type]', m).length, texts: dt.all('.dotab-launcher__text, .dotab-launcher__detail', m).length }; })()`);
    rec.check('entries.absent', 'a desk without the option lists the types as before: no class, entry or part of the launcher of entries',
      types.className === 'dotab-launcher__menu' && types.entryIds === 0 && types.types === 9 && types.texts === 0, types);
    await plain.press('Escape');
    quiet(plain, 'entries.absent');
    await plain.close();
  },

  /* ── Tabs that move together ───────────────────────────────────────────────────────────── */
  async links() {
    const page = await open();
    let seen = await windows(page);
    const [left, top, bottom] = seen;
    const viewerId = left.tabs[0];
    const outlineId = top.tabs[0];
    const lineOf = (tabId) => page.evaluate(`${inTab(tabId, '[data-testid="viewer-line"]')}.textContent`);
    const currentHeading = () => page.evaluate(`${inTab(outlineId, '.demo-outline__heading--current')}?.textContent ?? null`);

    await page.evaluate(`${inTab(viewerId, '[data-line="30"]')}.click()`);
    await page.frames();
    rec.check('links.viewer-drives', 'a line chosen in the viewer moves the outline to the section it is in',
      await lineOf(viewerId) === 'line 31' && await currentHeading() === '2. Inspection', [await lineOf(viewerId), await currentHeading()]);

    await page.evaluate(`${inTab(outlineId, '[data-line="100"]')}.click()`);
    await page.frames();
    await page.frames();
    const followed = await page.evaluate(`(() => { const lines = ${inTab(viewerId, '[data-testid="viewer-lines"]')}; const line = lines.querySelector('[data-line="100"]'); const a = lines.getBoundingClientRect(), b = line.getBoundingClientRect(); return { cursor: line.classList.contains('demo-document__line--cursor'), inView: b.top >= a.top - 1 && b.bottom <= a.bottom + 1 }; })()`);
    rec.check('links.outline-drives', 'a heading chosen in the outline moves the viewer\'s cursor there and brings it into view',
      await lineOf(viewerId) === 'line 101' && followed.cursor && followed.inView && await currentHeading() === '5. Packing', { line: await lineOf(viewerId), followed });
    let session = await stored(page);
    rec.check('links.shared-kept', 'what the group shares is kept with the desk', session.linkGroups.length === 1 && session.linkGroups[0].shared.line === 100 && session.linkGroups[0].scope === 'doc:handbook', session.linkGroups);

    await page.evaluate(`dt.openLauncher(${JSON.stringify(bottom.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('viewer')`);
    await page.frames();
    seen = await windows(page);
    const secondId = seen[2].tabs[1];
    await page.evaluate(`dt.setValue(${inTab(secondId, '[data-testid="viewer-document"]')}, 'handbook')`);
    await page.frames();
    const offered = await page.evaluate(`[...${inTab(secondId, '.dotab-link-control select')}.options].map((o) => o.textContent)`);
    rec.check('links.control-offers', 'the link control offers no group, the groups over the same document, and a new group', same(offered, ['No link group', 'Amber', 'New group']), offered);

    const groupId = session.linkGroups[0].id;
    // What a linked tab shows on the strip, read before it joins, while it is in the group and once it has left.
    const worn = (tabId) => page.evaluate(`(() => { const t = dt.tab(${JSON.stringify(tabId)}); const s = getComputedStyle(t); return { linked: t.classList.contains('dotab-tab-strip__tab--linked'), slot: t.getAttribute('data-link-slot'), ground: s.backgroundColor, shadow: s.boxShadow, circles: t.querySelectorAll('.dotab-link-badge').length, width: t.getBoundingClientRect().width, title: t.querySelector('.dotab-tab-strip__select').title, described: t.getAttribute('aria-describedby'), text: t.textContent }; })()`);
    const alone = await worn(secondId);
    await page.evaluate(`dt.setValue(${inTab(secondId, '.dotab-link-control select')}, ${JSON.stringify(`g:${groupId}`)})`);
    await page.frames();
    await page.frames();
    const joined = await worn(secondId);
    const said = async (tabId) => ({ tab: await page.accessibleName(`dt.tab(${JSON.stringify(tabId)})`), group: await page.accessibleDescription(`dt.tab(${JSON.stringify(tabId)})`), body: await page.accessibleName(`dt.body(${JSON.stringify(tabId)})`) });
    const spoken = { linked: await said(secondId), plain: await said(bottom.tabs[0]) };
    rec.check('links.tab-hooks', 'a tab that joins a group is marked as linked, with its palette slot',
      !alone.linked && alone.slot === null && joined.linked && joined.slot === '0', { alone, joined });
    rec.check('links.tab-ground', "its ground and its lines are not an unlinked tab's", joined.ground !== alone.ground && joined.shadow !== alone.shadow, { alone, joined });
    rec.check('links.tab-no-circle', 'it holds no circle, and is as wide as it was', joined.circles === 0 && near(joined.width, alone.width, 0.5), { alone, joined });
    rec.check('links.tab-named', "its tooltip gives its whole name, then the group's; for a screen reader the group is its description, and its name, its body's and its text are its own alone (a body behind has none)",
      joined.title === `${alone.title} (Link group: Amber)` && joined.text === alone.text && alone.described === null
        && same(spoken, { linked: { tab: 'Warehouse handbook', group: 'Link group: Amber', body: 'Warehouse handbook' }, plain: { tab: 'Tasks', group: null, body: null } }), { alone, joined, spoken });
    // The colours are told by the system's names, which must be three on this page for the check to mean anything.
    const drawn = (tabId) => page.evaluate(`(() => { const probe = document.body.appendChild(document.createElement('i')); const named = ['Highlight', 'CanvasText', 'Canvas'].map((name) => { probe.style.color = name; return [getComputedStyle(probe).color, name]; }); probe.remove(); const systemColour = (seen) => (new Set(named.map(([colour]) => colour)).size === 3 ? named.find(([colour]) => colour === seen)?.[1] ?? seen : 'names not apart'); const t = dt.tab(${JSON.stringify(tabId)}); return ['::before', '::after'].map((part) => { const s = getComputedStyle(t, part); return s.content === 'none' ? null : [s.borderTopStyle, s.borderTopWidth, s.top, systemColour(s.borderTopColor)].join(' '); }); })()`);
    const own = await drawn(secondId);
    await page.forcedColours(true);
    const forced = { linkedFront: await drawn(secondId), linkedBehind: null, plainBehind: await drawn(bottom.tabs[0]) };
    await page.evaluate(`dt.select(${JSON.stringify(left.tabs[1])})`);
    await page.frames();
    Object.assign(forced, { linkedBehind: await drawn(viewerId), plainFront: await drawn(left.tabs[1]) });
    await page.evaluate(`dt.select(${JSON.stringify(viewerId)})`);
    await page.forcedColours(false);
    rec.check('links.tab-forced-colours', 'in forced colours, which drop a ground, a linked tab has a dashed line along its top and the tab in front a solid one, a linked tab in front both, one under the other; a tab that is neither has none, nor has any tab in its own colours',
      same(own, [null, null]) && same(forced, { linkedFront: ['solid 3px 0px Highlight', 'dashed 2px 4px CanvasText'], linkedBehind: [null, 'dashed 3px 0px CanvasText'], plainBehind: [null, null], plainFront: ['solid 3px 0px Highlight', null] }), { own, forced });

    // A tab held over another: the outline, on a linked tab's tint and on a tab of no group.
    const outlined = (tabId) => page.evaluate(`(async () => {
      const t = dt.tab(${JSON.stringify(tabId)}), data = new DataTransfer();
      const fire = (element, type) => element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
      const drawnNow = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const source = dt.tab(${JSON.stringify(outlineId)});
      fire(source, 'dragstart'); fire(t, 'dragover'); await drawnNow();
      const s = getComputedStyle(t), probe = document.body.appendChild(document.createElement('i'));
      const token = (name) => { probe.style.color = 'var(' + name + ')'; return getComputedStyle(probe).color; };
      const names = { [token('--dotab-accent')]: 'accent', [token('--dotab-accent-strong')]: 'accent-strong' };
      const seen = [s.outlineStyle, s.outlineWidth, names[s.outlineColor] ?? s.outlineColor].join(' ');
      probe.remove(); fire(t, 'dragleave'); fire(source, 'dragend'); await drawnNow();
      return seen;
    })()`);
    const targets = { linked: await outlined(secondId), plain: await outlined(bottom.tabs[0]) };
    rec.check('links.tab-drop-target', "a tab held over a linked one outlines it in the accent's strong tone, which reads on every tint, and one of no group in the accent",
      same(targets, { linked: 'dashed 1px accent-strong', plain: 'dashed 1px accent' }), targets);

    await page.evaluate(`${inTab(viewerId, '[data-testid="viewer-lines"]')}.scrollTop = 900`);
    const scrolled = await page.settles(`Math.abs(${inTab(secondId, '[data-testid="viewer-lines"]')}.scrollTop - 900) <= 1`, 2000);
    rec.check('links.scroll-together', 'scrolling one linked viewer scrolls the other at once', scrolled, await page.evaluate(`[${inTab(viewerId, '[data-testid="viewer-lines"]')}.scrollTop, ${inTab(secondId, '[data-testid="viewer-lines"]')}.scrollTop]`));
    session = await stored(page);
    rec.check('links.scroll-not-kept', 'the shared scroll is not written to the stored desk', !JSON.stringify(session).includes('scrollTop'), null);
    await page.shot('linked-viewers');

    await page.evaluate(`dt.setValue(${inTab(secondId, '.dotab-link-control select')}, '')`);
    await page.frames();
    await page.frames();
    const leftAlone = await lineOf(secondId);
    const parted = await worn(secondId);
    rec.check('links.tab-leave', "a tab that leaves its group has its own ground again, and neither the mark nor the group's name", same(parted, alone), { alone, parted });
    await page.evaluate(`${inTab(viewerId, '[data-line="104"]')}.click()`);
    await page.frames();
    rec.check('links.leave', 'a viewer that leaves the group keeps its place and follows no more',
      leftAlone === 'line 101' && await lineOf(secondId) === 'line 101' && await lineOf(viewerId) === 'line 105' && await page.evaluate(`dt.link(${JSON.stringify(secondId)})`) === null, [leftAlone, await lineOf(secondId), await lineOf(viewerId)]);

    // The viewer that left stands where the group last scrolled it (900) and has not been scrolled
    // since. Its cursor is put on a line in view from there, so nothing has a reason to scroll.
    await page.evaluate(`${inTab(secondId, '[data-line="50"]')}.click()`);
    await page.frames();
    await page.evaluate(`dt.setValue(${inTab(secondId, '.dotab-link-control select')}, '+new')`);
    await page.frames();
    await page.frames();
    rec.check('links.new-group', 'a new group takes the next colour and name of the palette',
      same(await page.evaluate(`dt.link(${JSON.stringify(secondId)})`), { slot: 1, name: 'Cyan' }), await page.evaluate(`dt.link(${JSON.stringify(secondId)})`));
    const afterNew = await page.evaluate(`[${inTab(secondId, '[data-testid="viewer-lines"]')}.scrollTop, ${inTab(viewerId, '[data-testid="viewer-lines"]')}.scrollTop]`);
    rec.check('links.new-group-still', 'making a group moves nothing: the tab that left a group kept the place it last showed, and gives it to the group it makes',
      Math.abs(afterNew[0] - 900) <= 1 && Math.abs(afterNew[1] - 900) > 1, afterNew);
    const tints = await page.evaluate(`(() => { const line = (tabId) => getComputedStyle(dt.tab(tabId)).boxShadow; const badge = ${inTab(secondId, '.dotab-link-control__current .dotab-link-badge')}; return { control: badge ? getComputedStyle(badge).backgroundColor : null, strip: line(${JSON.stringify(secondId)}), amber: line(${JSON.stringify(viewerId)}) }; })()`);
    rec.check('links.control-badge', "the link control wears its group's colour beside the name: that of the line along the tab's top, not another group's",
      tints.control !== null && tints.strip.includes(tints.control) && !tints.amber.includes(tints.control), tints);

    // The lines a tab draws are its inset shadows with a height: [colour, height], the top's above nought.
    const lines = (tabId) => page.evaluate(`[...getComputedStyle(dt.tab(${JSON.stringify(tabId)})).boxShadow.matchAll(/(rgba?\\([^)]*\\)) 0px (-?\\d+)px 0px 0px inset/g)].filter((m) => m[2] !== '0').map((m) => [m[1], Number(m[2])])`);
    const lined = { front: await lines(secondId), behind: null };
    await page.evaluate(`dt.select(${JSON.stringify(bottom.tabs[0])})`);
    await page.frames();
    lined.behind = await lines(secondId);
    await page.evaluate(`dt.select(${JSON.stringify(secondId)})`);
    await page.frames();
    rec.check('links.tab-line', "a linked tab draws one line, along its top and in its group's colour, thicker in front, and none along its foot",
      same(lined, { front: [[tints.control, 3]], behind: [[tints.control, 2]] }), { lined, control: tints.control });

    // The pen opens the field in the select's place; Enter keeps what was typed and gives the keyboard back to it.
    const rename = inTab(secondId, '.dotab-link-control__rename'), pen = inTab(secondId, '.dotab-link-control__pen');
    const shut = await page.evaluate(`${rename} === null && ${pen}.getAttribute('aria-label')`);
    const retype = async (name, key) => {
      await page.evaluate(`${pen}.click()`);
      await page.frames();
      await page.type(name);
      if (key === null) await page.evaluate(`${rename}.blur()`); else await page.press(key);
      await page.frames();
      return { name: (await page.evaluate(`dt.link(${JSON.stringify(secondId)})`)).name, open: await page.evaluate(`${rename} !== null`), onPen: await page.evaluate(`document.activeElement === ${pen}`) };
    };
    const dropped = await retype('Not this', 'Escape'), onLeaving = await retype('On leaving', null), kept = await retype('Second glance', 'Enter');
    rec.check('links.rename-enter', 'the name of a group is a field only once its pen is pressed: Enter and leaving it keep what was typed, Escape does not, and a key gives the keyboard back to the pen',
      /^Rename /.test(shut) && dropped.name !== 'Not this' && !dropped.open && dropped.onPen && same(onLeaving, { name: 'On leaving', open: false, onPen: false }) && same(kept, { name: 'Second glance', open: false, onPen: true }) && (await stored(page)).linkGroups.some((group) => group.name === 'Second glance'), { shut, dropped, onLeaving, kept });

    // The desk's own key goes on to the next window from the field, which keeps the name as it is left.
    const windowOf = `document.activeElement.closest('.dotab-window')?.dataset.windowId`;
    await page.evaluate(`${pen}.click()`);
    await page.frames();
    await page.type('By F6');
    const from = await page.evaluate(windowOf);
    await page.press('F6');
    await page.frames();
    const to = await page.evaluate(windowOf);
    rec.check('links.rename-f6', 'F6 goes from the field to the next window, and the name is kept', to !== undefined && to !== from && (await page.evaluate(`dt.link(${JSON.stringify(secondId)})`)).name === 'By F6', { from, to });

    await retype('Second look', 'Enter');
    session = await stored(page);
    rec.check('links.rename', 'a group renamed in the control is renamed on the strip and in the stored desk',
      (await page.evaluate(`dt.link(${JSON.stringify(secondId)})`)).name === 'Second look' && session.linkGroups.some((group) => group.name === 'Second look'), session.linkGroups.map((group) => group.name));

    // A third viewer joins the second's group, which nobody has scrolled since it was made: it is
    // taken to the place the group's first tab gave the group.
    await page.evaluate(`dt.openLauncher(${JSON.stringify(bottom.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('viewer')`);
    await page.frames();
    const thirdId = (await windows(page)).find((w) => w.id === bottom.id).active;
    await page.evaluate(`dt.setValue(${inTab(thirdId, '[data-testid="viewer-document"]')}, 'handbook')`);
    await page.frames();
    const secondGroup = session.linkGroups.find((group) => group.name === 'Second look').id;
    await page.evaluate(`dt.setValue(${inTab(thirdId, '.dotab-link-control select')}, ${JSON.stringify(`g:${secondGroup}`)})`);
    const taken = await page.settles(`Math.abs(${inTab(thirdId, '[data-testid="viewer-lines"]')}.scrollTop - 900) <= 1`, 2000);
    rec.check('links.join-takes-place', 'a tab that joins a group is taken to the place the group\'s first tab gave it',
      taken, await page.evaluate(`${inTab(thirdId, '[data-testid="viewer-lines"]')}.scrollTop`));

    await page.evaluate(`dt.setValue(${inTab(secondId, '[data-testid="viewer-document"]')}, 'audit')`);
    await page.frames();
    const elsewhere = await page.evaluate(`[...${inTab(secondId, '.dotab-link-control select')}.options].map((o) => o.textContent)`);
    rec.check('links.scoped', 'a viewer on another document is not offered the group over the first', !elsewhere.includes('Amber'), elsewhere);

    await page.evaluate(`dt.setValue(${inTab(viewerId, '[data-testid="viewer-document"]')}, 'safety')`);
    await page.frames();
    await page.frames();
    session = await stored(page);
    const turned = await page.evaluate(`[${inTab(viewerId, '[data-testid="viewer-document"]')}.value, ${inTab(outlineId, '[data-testid="outline-document"]')}.value]`);
    const documents = Object.fromEntries(session.tabs.map((tab) => [tab.id, tab.state?.docId ?? null]));
    rec.check('links.rescope', 'another document chosen in a linked viewer turns the whole group to it, and no tab outside the group',
      same(turned, ['safety', 'safety']) && session.linkGroups.find((group) => group.name === 'Amber')?.scope === 'doc:safety' && await lineOf(viewerId) === 'line 1'
        && await page.evaluate(`dt.tab(${JSON.stringify(viewerId)}).querySelector('.dotab-tab-strip__title').textContent`) === 'Safety notes'
        && documents[viewerId] === 'safety' && documents[outlineId] === 'safety' && documents[secondId] === 'audit'
        && await page.evaluate(`${inTab(secondId, '[data-testid="viewer-document"]')}.value`) === 'audit', { turned, documents, groups: session.linkGroups });

    await page.evaluate(`dt.close(${JSON.stringify(viewerId)})`);
    await page.frames();
    await page.evaluate(`dt.close(${JSON.stringify(outlineId)})`);
    await page.frames();
    session = await stored(page);
    rec.check('links.pruned', 'a group whose last member closes is gone', !session.linkGroups.some((group) => group.name === 'Amber') && session.linkGroups.length === 1, session.linkGroups.map((group) => group.name));

    await page.evaluate(`document.querySelector('[data-testid="demo-linked-pair"]').click()`);
    await page.frames();
    session = await stored(page);
    const pair = session.linkGroups.find((group) => group.scope === 'doc:audit' && group.name !== 'Second look' && group.members.length === 2);
    seen = await windows(page);
    const holders = pair ? pair.members.map((member) => seen.find((w) => w.tabs.includes(member))) : [];
    rec.check('links.pair-gesture', 'one press opens a viewer and an outline side by side, already linked',
      pair !== undefined && holders[0] && holders[1] && holders[0].id !== holders[1].id && holders[0].y === holders[1].y && holders[1].x === holders[0].x + holders[0].w + 6, { pair, holders });

    quiet(page, 'links');
    await page.close();
  },

  /* ── The link control of a collapsed desk ──────────────────────────────────────────────── */
  async compact() {
    const page = await open('/vanilla.html', { width: 900, height: 700 });
    const key = 'dotab.demo.plain.v1';
    const names = ['Count of the cold store', 'Second shelf', 'Third'];
    const tabs = names.map((title, at) => ({ id: `tab-${at + 1}`, typeId: 'counter', title, state: { kind: 'counter', count: at } }));
    const group = (id, name, paletteIndex, members) => ({ id, name, paletteIndex, scope: null, members, shared: { count: 0 } });
    const session = { version: 1, tree: { type: 'leaf', id: 'win-1', tabIds: tabs.map((tab) => tab.id), activeTabId: 'tab-1' }, tabs, focusedTabId: 'tab-1', linkGroups: [group('lg-1', 'Amber', 0, ['tab-1', 'tab-2']), group('lg-2', 'Cyan', 1, ['tab-3'])] };
    await page.evaluate(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(session))})`);
    await page.reload();
    const button = `document.querySelector('.dotab-link-control__button')`;
    const read = () => page.evaluate(`(() => {
      const wide = (selector) => document.querySelector(selector)?.getBoundingClientRect().width ?? null, b = ${button};
      return {
        link: wide('.dotab-window__link'), bar: wide('.dotab-tab-bar'), heading: wide('.dotab-window__header'), high: document.querySelector('.dotab-window__header').getBoundingClientRect().height,
        whole: document.querySelectorAll('.dotab-window__link select, .dotab-window__link .dotab-link-control__pen').length,
        button: b ? dt.box(b) : null, mark: !!b?.querySelector('svg'), swatch: b?.querySelector('.dotab-link-badge')?.className ?? null, title: b?.title ?? null,
      };
    })()`);
    const inGroup = async () => (await page.evaluate(`dt.stored(${JSON.stringify(key)})`)).linkGroups.map((each) => [each.name, each.members]);

    const wide = await read();
    rec.check('compact.whole-when-wide', 'in a desk that is not collapsed the heading draws the whole control: the select and the pen of the name', wide.whole === 2 && wide.button === null, wide);
    await page.viewport(485, 700);
    const narrow = await read();
    rec.check('compact.one-button', "in a collapsed desk it is one button of at least 24 pixels each way, with the group's mark, no select and no field",
      narrow.whole === 0 && narrow.button?.w >= 24 && narrow.button.h >= 24 && narrow.link <= 40 && !narrow.mark && /--0$/.test(narrow.swatch ?? '') && narrow.high <= 34, narrow);
    // The room the whole control would take in this heading, laid out in it for the measure alone.
    const strip = await page.evaluate(`(() => {
      const bar = document.querySelector('.dotab-tab-bar'), link = document.querySelector('.dotab-window__link'), now = bar.getBoundingClientRect().width;
      link.style.width = '${wide.link}px'; const before = bar.getBoundingClientRect().width; link.style.width = '';
      return { now, before, again: bar.getBoundingClientRect().width };
    })()`);
    rec.check('compact.room', 'the strip takes the room this frees: all that the whole control took but the button',
      near(strip.now - strip.before, wide.link - narrow.link) && strip.now - strip.before > 120 && strip.again === strip.now, { wide: wide.link, narrow: narrow.link, strip });
    const named = [await page.accessibleName(button), narrow.title];

    // From the keyboard: Enter opens the menu on the choice in force, an arrow and Enter choose.
    const menu = () => page.evaluate(`(() => { const m = document.querySelector('.dotab-menu[data-menu="link"]'); return m ? { name: m.getAttribute('aria-label'), entries: dt.all('.dotab-menu__item', m).map((e) => [e.dataset.menuItem, e.textContent, e.getAttribute('aria-checked'), e.querySelector('.dotab-link-badge')?.className.split('--')[1] ?? null]), on: document.activeElement.dataset.menuItem, inside: m.getBoundingClientRect().right <= innerWidth } : null; })()`);
    await page.evaluate(`${button}.focus()`);
    await page.press('Enter');
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="link"]')`);
    await page.frames();
    const opened = await menu();
    rec.check('compact.menu', 'it opens the same choices, each group by its mark and its name, on the one in force',
      same(opened, { name: 'Link group', entries: [['none', 'No link group', 'false', 'none'], ['g:lg-1', 'Amber', 'true', '0'], ['g:lg-2', 'Cyan', 'false', '1'], ['+new', 'New group', null, null]], on: 'g:lg-1', inside: true }), opened);
    await page.press('Escape');
    await page.frames();
    rec.check('compact.escape', 'Escape closes the menu and gives the keyboard back to the button, with nothing changed',
      await menu() === null && await page.evaluate(`document.activeElement === ${button}`) && same(await inGroup(), [['Amber', ['tab-1', 'tab-2']], ['Cyan', ['tab-3']]]), await inGroup());
    // The button pressed twice with the pointer: the second press closes what the first opened.
    const at = await page.evaluate(`(() => { const r = ${button}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    const presses = [];
    for (let press = 0; press < 2; press += 1) {
      await page.mouse('mousePressed', ...at);
      await page.mouse('mouseReleased', ...at);
      await page.frames();
      presses.push([await menu() !== null, await page.evaluate(`document.activeElement === ${button}`)]);
    }
    rec.check('compact.second-press', 'a press opens the menu, and a second one closes it and leaves the keyboard on the button', same(presses, [[true, false], [false, true]]), presses);
    const choose = async (id) => {
      await page.evaluate(`${button}.click()`);
      await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="link"]')`);
      await page.evaluate(`document.querySelector('.dotab-menu[data-menu="link"] [data-menu-item="${id}"]').click()`);
      await page.frames();
      return { groups: await inGroup(), ...(await read()), name: await page.accessibleName(button), focused: await page.evaluate(`document.activeElement === ${button}`) };
    };
    const joined = await choose('g:lg-2');
    rec.check('compact.join', 'a group chosen is joined, its mark on the button and the keyboard there', /--1$/.test(joined.swatch ?? '') && joined.focused && same(joined.groups, [['Amber', ['tab-2']], ['Cyan', ['tab-3', 'tab-1']]]), joined);
    const none = await choose('none');
    rec.check('compact.leave', 'no group chosen, the tab leaves it: the button shows a link, and is as wide as before',
      none.mark && none.swatch === null && none.link === narrow.link && same(none.groups, [['Amber', ['tab-2']], ['Cyan', ['tab-3']]]), none);
    const made = await choose('+new');
    rec.check('compact.new', 'and a new group is made from there', made.groups.length === 3 && same(made.groups[2][1], ['tab-1']) && /--2$/.test(made.swatch ?? ''), made);
    rec.check('compact.named', "the button's name and its tooltip say the group, and that there is none",
      same([...named, joined.name, none.name, none.title, made.name], ['Link group: Amber', 'Link group: Amber', 'Link group: Cyan', 'No link group', 'No link group', 'Link group: Violet']), [...named, joined.name, none.name, made.name]);
    await page.forcedColours(true);
    const forced = await page.evaluate(`(() => { const s = getComputedStyle(${button}.querySelector('.dotab-link-badge')), probe = document.body.appendChild(document.createElement('i')); const token = (value) => { probe.style.cssText = 'forced-color-adjust: none; color: ' + value; return getComputedStyle(probe).color; }; const seen = [s.backgroundColor === token('var(--dotab-link-2)'), s.borderTopStyle, s.borderTopWidth, s.borderTopColor === token('CanvasText')]; probe.remove(); return seen; })()`);
    await page.forcedColours(false);
    rec.check('compact.forced-colours', "in forced colours the mark keeps its group's colour, inside a ring of the system's ink", same(forced, [true, 'solid', '1px', true]), forced);
    await page.viewport(900, 700);
    const back = await read();
    rec.check('compact.back', 'the desk wide again, the whole control is back', back.whole === 2 && back.button === null, back);
    quiet(page, 'compact');
    await page.close();
  },

  /* ── Tabs that read again ──────────────────────────────────────────────────────────────── */
  async topics() {
    const page = await open();
    let seen = await windows(page);
    const tasksId = seen[2].tabs[0];
    const rows = () => page.evaluate(`dt.all('tr[data-task]', dt.body(${JSON.stringify(tasksId)})).map((row) => [row.dataset.task, row.cells[0].textContent, row.cells[1].textContent])`);
    await page.waitFor('the tasks', `dt.all('tr[data-task]', dt.body(${JSON.stringify(tasksId)})).length === 3`);

    await page.evaluate(`dt.body(${JSON.stringify(tasksId)}).querySelector('tr[data-task="t1"] button').click()`);
    await page.frames();
    seen = await windows(page);
    const taskWindow = seen.find((w) => w.titles.includes('Count aisle 4'));
    const firstTask = taskWindow?.tabs[0];
    rec.check('topics.open-beside', 'a task opened from the list opens beside it, named by the task',
      taskWindow !== undefined && taskWindow.x > seen.find((w) => w.tabs.includes(tasksId)).x && taskWindow.focused, seen.map((w) => w.titles));
    await page.waitFor('the task', `!!${inTab(firstTask, '[data-testid="task-title"]')}`);

    await page.evaluate(`dt.body(${JSON.stringify(tasksId)}).querySelector('tr[data-task="t1"] button').click()`);
    await page.frames();
    seen = await windows(page);
    const secondTask = seen.flatMap((w) => w.tabs).find((id) => id !== firstTask && seen.some((w) => w.tabs.includes(id) && w.titles[w.tabs.indexOf(id)] === 'Count aisle 4'));
    rec.check('topics.two-tabs', 'the same task opens in a second tab', secondTask !== undefined, seen.map((w) => w.titles));
    await page.waitFor('the second task', `!!${inTab(secondTask, '[data-testid="task-title"]')}`);

    await page.evaluate(`dt.setValue(${inTab(firstTask, '[data-testid="task-title"]')}, 'Count aisle 5')`);
    await page.evaluate(`${inTab(firstTask, '[data-testid="task-save"]')}.click()`);
    const listFollowed = await page.settles(`dt.body(${JSON.stringify(tasksId)}).querySelector('tr[data-task="t1"]').cells[0].textContent === 'Count aisle 5'`);
    rec.check('topics.list-follows', 'a task saved in its tab shows in the list without anything being pressed', listFollowed, await rows());
    const otherFollowed = await page.settles(`${inTab(secondTask, '[data-testid="task-title"]')}.value === 'Count aisle 5'`);
    rec.check('topics.other-tab-follows', 'and in the other tab open on the same task', otherFollowed, null);
    const titled = await page.settles(`dt.tab(${JSON.stringify(firstTask)}).querySelector('.dotab-tab-strip__title').textContent === 'Count aisle 5' && dt.tab(${JSON.stringify(secondTask)}).querySelector('.dotab-tab-strip__title').textContent === 'Count aisle 5'`);
    rec.check('topics.strip-named', 'and both strips name their tab by the task\'s new title', titled, (await windows(page)).map((w) => w.titles));

    await page.evaluate(`${inTab(secondTask, '[data-testid="task-toggle"]')}.click()`);
    const done = await page.settles(`${inTab(firstTask, '[data-testid="task-state"]')}.textContent === 'done' && dt.body(${JSON.stringify(tasksId)}).querySelector('tr[data-task="t1"]').cells[1].textContent === 'done'`);
    rec.check('topics.mutual', 'a change made in the second tab reaches the first and the list as well', done, await rows());

    const long = 'Count aisle 5, then every shelf of the cold store, twice over';
    await page.evaluate(`dt.setValue(${inTab(firstTask, '[data-testid="task-title"]')}, ${JSON.stringify(long)})`);
    await page.evaluate(`${inTab(firstTask, '[data-testid="task-save"]')}.click()`);
    await page.waitFor('the long name on the strip', `dt.tab(${JSON.stringify(firstTask)}).querySelector('.dotab-tab-strip__title').textContent === ${JSON.stringify(long)}`);
    await page.frames();
    // The width of 28 characters in the title's own face, measured beside it.
    const cut = await page.evaluate(`(() => {
      const title = dt.tab(${JSON.stringify(firstTask)}).querySelector('.dotab-tab-strip__title');
      const style = getComputedStyle(title);
      const probe = document.createElement('span');
      probe.style.cssText = 'position: absolute; visibility: hidden; display: inline-block; width: 28ch';
      for (const name of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle']) probe.style[name] = style[name];
      document.body.append(probe);
      const width28 = probe.getBoundingClientRect().width;
      probe.remove();
      return { width: title.getBoundingClientRect().width, width28, cut: title.scrollWidth > title.clientWidth, overflow: style.textOverflow, tip: title.closest('.dotab-tab-strip__select').getAttribute('title') };
    })()`);
    rec.check('topics.strip-long-name', 'a long name is cut with an ellipsis at no more than the width of 28 characters, and its tooltip holds the kind and the whole name',
      cut.width <= cut.width28 + 1 && cut.cut && cut.overflow === 'ellipsis' && cut.tip === `Task: ${long}`, cut);

    // A name that already begins with its kind keeps it once in the tooltip.
    const prefixed = 'Task: count aisle 6';
    await page.evaluate(`dt.setValue(${inTab(firstTask, '[data-testid="task-title"]')}, ${JSON.stringify(prefixed)})`);
    await page.evaluate(`${inTab(firstTask, '[data-testid="task-save"]')}.click()`);
    await page.waitFor('the prefixed name on the strip', `dt.tab(${JSON.stringify(firstTask)}).querySelector('.dotab-tab-strip__title').textContent === ${JSON.stringify(prefixed)}`);
    const onceTip = await page.evaluate(`dt.tab(${JSON.stringify(firstTask)}).querySelector('.dotab-tab-strip__select').getAttribute('title')`);
    rec.check('topics.tooltip-once', 'a name that already begins with its kind ("Task: …") has its tooltip say the kind once', onceTip === prefixed, onceTip);

    const readsBefore = await page.evaluate(`${inTab(tasksId, '[data-testid="tasks-reads"]')}.textContent`);
    await page.evaluate(`document.querySelector('[data-testid="dotab-refresh"]').click()`);
    const rested = await page.evaluate(`document.querySelector('[data-testid="dotab-refresh"]').disabled`);
    const readAgain = await page.settles(`${inTab(tasksId, '[data-testid="tasks-reads"]')}.textContent !== ${JSON.stringify(readsBefore)}`);
    const back = await page.settles(`!document.querySelector('[data-testid="dotab-refresh"]').disabled`, 2000);
    rec.check('topics.refresh', 'the top bar\'s refresh makes the list read again, and the button rests for a moment and comes back', readAgain && rested && back, { readsBefore, rested, back });
    rec.check('topics.refresh-told', 'and the program is told of the press, once', await page.evaluate('demoLog.refreshes') === 1, await page.evaluate('demoLog.refreshes'));

    const readsNow = await page.evaluate(`${inTab(tasksId, '[data-testid="tasks-reads"]')}.textContent`);
    await page.evaluate(`demoTopics.announce('tasks')`);
    const heard = await page.settles(`${inTab(tasksId, '[data-testid="tasks-reads"]')}.textContent !== ${JSON.stringify(readsNow)}`);
    rec.check('topics.from-outside', 'a topic announced on the page\'s bus by what is no component reaches the desk\'s tabs', heard, readsNow);

    quiet(page, 'topics');
    await page.close();
  },

  /* ── Tabs that rest, fail alone and load late ──────────────────────────────────────────── */
  async resilience() {
    const page = await open();
    let seen = await windows(page);
    const [left, top] = seen;
    const viewerId = left.tabs[0];
    const openIn = async (windowId, typeId) => {
      await page.evaluate(`dt.openLauncher(${JSON.stringify(windowId)})`);
      await page.waitFor('the menu', 'dt.menu() !== null');
      await page.evaluate(`dt.choose(${JSON.stringify(typeId)})`);
      await page.frames();
      const now = await windows(page);
      return now.find((w) => w.id === windowId).active;
    };

    const lateId = await openIn(top.id, 'late');
    const loading = await page.evaluate(`${inTab(lateId, '.dotab-tab-loading')}?.textContent ?? null`);
    const arrived = await page.settles(`!!${inTab(lateId, '[data-testid="late-arrived"]')}`);
    rec.check('resilience.late', 'a surface loaded on demand says so while it comes, then shows', loading === 'Loading…' && arrived, { loading, arrived });

    // The registry is built anew when the language changes; the surface, loaded by the same function, stays.
    await page.evaluate(`${inTab(lateId, '[data-testid="late-arrived"]')}.__mark = 'the same element'`);
    // A surface loaded again shows its fallback meanwhile and then takes up the same element, so
    // the element alone does not tell: every "Loading…" that appears in the tab is counted.
    await page.evaluate(`(() => { window.__loadings = 0; new MutationObserver((records) => { for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1 && (node.matches('.dotab-tab-loading') || node.querySelector('.dotab-tab-loading'))) window.__loadings += 1; }).observe(dt.body(${JSON.stringify(lateId)}), { childList: true, subtree: true }); return true; })()`);
    await page.evaluate(`dt.setValue(document.querySelector('.dotab-locale-switch select'), 'ko')`);
    await page.frames();
    const retitled = await page.evaluate(`dt.tab(${JSON.stringify(lateId)}).querySelector('.dotab-tab-strip__title').textContent`);
    // Longer than the surface takes to load, so a load begun by the change would have shown by now.
    await sleep(900);
    const keptThrough = await page.evaluate(`${inTab(lateId, '[data-testid="late-arrived"]')}?.__mark ?? null`);
    await page.evaluate(`dt.setValue(document.querySelector('.dotab-locale-switch select'), 'en')`);
    await page.frames();
    const loadings = await page.evaluate('window.__loadings');
    rec.check('resilience.language-keeps', 'a change of language gives the tab its new title and loads no surface again', retitled === '필요할 때 불러오기' && keptThrough === 'the same element' && loadings === 0, { retitled, keptThrough, loadings });

    const faultId = await openIn(top.id, 'fault');
    page.forget();
    await page.evaluate(`${inTab(faultId, '[data-testid="fault-break"]')}.click()`);
    await page.frames();
    const failed = await page.evaluate(`(() => { const panel = ${inTab(faultId, '.dotab-tab-failed')}; return panel ? { title: panel.querySelector('.dotab-tab-failed__title').textContent, detail: panel.querySelector('.dotab-tab-failed__detail').textContent, role: panel.getAttribute('role') } : null; })()`);
    rec.check('resilience.fails-alone', 'a surface that throws shows a panel saying so, in its own tab',
      failed !== null && failed.title === 'This tab failed to render.' && failed.detail === 'The demo broke this tab on purpose.' && failed.role === 'alert', failed);
    // The failure is reported on the console by design; it is the only thing there.
    rec.check('resilience.reported', 'the failure is reported once on the console and nothing else is', page.problems.length > 0 && page.problems.every((problem) => problem.includes('broke this tab on purpose') || problem.includes('a tab surface failed') || problem.includes('error boundary')), page.problems);
    const told = await page.evaluate('demoLog.errors.map((entry) => ({ ...entry }))');
    rec.check('resilience.told', 'the program is told which tab failed and why', same(told, [{ tab: faultId, message: 'The demo broke this tab on purpose.' }]), told);
    page.forget();
    await page.evaluate(`${inTab(viewerId, '[data-line="7"]')}.click()`);
    await page.frames();
    rec.check('resilience.others-work', 'every other tab goes on working', await page.evaluate(`${inTab(viewerId, '[data-testid="viewer-line"]')}.textContent`) === 'line 8', null);
    await page.evaluate(`${inTab(faultId, '.dotab-tab-failed__retry')}.click()`);
    await page.frames();
    rec.check('resilience.retry', 'Retry mounts the surface afresh', await page.evaluate(`!!${inTab(faultId, '[data-testid="fault-break"]')} && !${inTab(faultId, '.dotab-tab-failed')}`), null);

    const flakyId = await openIn(top.id, 'flaky');
    const refused = await page.settles(`${inTab(flakyId, '.dotab-tab-failed__detail')}?.textContent === 'The demo failed this load on purpose.'`);
    await page.evaluate(`${inTab(flakyId, '.dotab-tab-failed__retry')}.click()`);
    const loadedAgain = await page.settles(`!!${inTab(flakyId, '[data-testid="late-arrived"]')}`);
    rec.check('resilience.flaky', 'a surface whose load failed says so, and Retry loads it again', refused && loadedAgain, { refused, loadedAgain });
    // Closed again: after the reload further on its first load would fail once more, by design.
    await page.evaluate(`dt.close(${JSON.stringify(flakyId)})`);
    await page.frames();
    page.forget();

    const pulseId = await openIn(left.id, 'pulse');
    const seconds = () => page.evaluate(`Number(${inTab(pulseId, '[data-testid="pulse-seconds"]')}.textContent)`);
    await page.waitFor('a second counted', `Number(${inTab(pulseId, '[data-testid="pulse-seconds"]')}.textContent) >= 1`, 4000);
    await page.evaluate(`dt.select(${JSON.stringify(viewerId)})`);
    await page.frames();
    const hiddenAt = await seconds();
    const hidden = await page.evaluate(`dt.body(${JSON.stringify(pulseId)}).hidden`);
    await sleep(2300);
    const stillAt = await seconds();
    await page.evaluate(`dt.select(${JSON.stringify(pulseId)})`);
    const resumed = await page.settles(`Number(${inTab(pulseId, '[data-testid="pulse-seconds"]')}.textContent) > ${stillAt}`, 3000);
    rec.check('resilience.rests-hidden', 'a tab behind another stays mounted, rests while hidden and goes on from where it was',
      hidden && stillAt === hiddenAt && resumed, { hiddenAt, stillAt, resumed });

    // The tab is in front again; now the browser's own tab is hidden.
    await page.pageHidden(true);
    const pageHiddenAt = await seconds();
    await sleep(2300);
    const pageStillAt = await seconds();
    await page.pageHidden(false);
    const pageResumed = await page.settles(`Number(${inTab(pulseId, '[data-testid="pulse-seconds"]')}.textContent) > ${pageStillAt}`, 3000);
    rec.check('resilience.rests-page-hidden', "the tab in front of its window rests too while the browser's own tab is hidden, and goes on when it is shown again",
      pageStillAt === pageHiddenAt && pageResumed, { pageHiddenAt, pageStillAt, pageResumed });

    const session = await stored(page);
    session.tabs.push({ id: 'tab-900', typeId: 'retired', title: null, state: null });
    const firstLeaf = (node) => (node.type === 'leaf' ? node : firstLeaf(node.first));
    firstLeaf(session.tree).tabIds.push('tab-900');
    await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(session))})`);
    page.forget();
    await page.reload();
    await page.evaluate(`dt.select('tab-900')`);
    await page.frames();
    const unknown = await page.evaluate(`({ title: dt.tab('tab-900').querySelector('.dotab-tab-strip__title').textContent, glyph: dt.tab('tab-900').querySelector('.dotab-tab-strip__glyph').textContent, body: dt.body('tab-900').querySelector('.dotab-tab-unknown')?.textContent ?? null })`);
    rec.check('resilience.unknown-type', 'a stored tab of a type this build does not know stays on the desk and shows its type\'s id', same(unknown, { title: 'retired', glyph: '??', body: 'retired' }), unknown);

    quiet(page, 'resilience');
    await page.close();
  },

  /* ── What a reload brings back ─────────────────────────────────────────────────────────── */
  async persistence() {
    const page = await open();
    let seen = await windows(page);
    const [left, top, bottom] = seen;
    const [viewerId, notesId] = left.tabs;

    await page.evaluate(`${inTab(viewerId, '[data-line="57"]')}.click()`);
    await page.evaluate(`dt.select(${JSON.stringify(notesId)})`);
    await page.evaluate(`dt.setValue(${inTab(notesId, 'textarea')}, 'still here after a reload')`);
    await page.evaluate(`dt.setValue(${inTab(notesId, '[data-testid="notes-title"]')}, 'Monday')`);
    await page.frames();
    const renamed = await page.evaluate(`dt.tab(${JSON.stringify(notesId)}).querySelector('.dotab-tab-strip__title').textContent`);
    await page.evaluate(`dt.setValue(${inTab(notesId, '[data-testid="notes-title"]')}, '')`);
    await page.frames();
    const restored = await page.evaluate(`dt.tab(${JSON.stringify(notesId)}).querySelector('.dotab-tab-strip__title').textContent`);
    rec.check('persistence.title', 'a tab takes the title a person gives it, and its type\'s again when that is cleared', renamed === 'Monday' && restored === 'Notes', { renamed, restored });
    await page.evaluate(`dt.setValue(${inTab(notesId, '[data-testid="notes-title"]')}, 'Monday')`);
    await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(notesId)}), document.querySelector('.dotab-window[data-window-id="${bottom.id}"] .dotab-window__body'), 'left')`);
    const divider = await page.evaluate(`dt.box(document.querySelector('.dotab-divider--row'))`);
    await page.mouse('mousePressed', divider.x + 3, divider.y + 300);
    await page.mouse('mouseMoved', divider.x - 117, divider.y + 300);
    await page.mouse('mouseReleased', divider.x - 117, divider.y + 300);
    await page.evaluate(`dt.select(${JSON.stringify(top.tabs[0])})`);
    await page.frames();
    const before = { windows: await windows(page), shown: await page.evaluate('dt.shownBodies()'), groups: (await stored(page)).linkGroups };

    await page.reload();
    const after = { windows: await windows(page), shown: await page.evaluate('dt.shownBodies()'), groups: (await stored(page)).linkGroups };
    rec.check('persistence.arrangement', 'a reload brings back every window where it was, with its tabs, the one in front and the focus', same(after.windows, before.windows), { before: before.windows, after: after.windows });
    rec.check('persistence.groups', 'and the link groups with what they share', same(after.groups, before.groups) && after.groups[0].shared.line === 57, after.groups);
    rec.check('persistence.state', 'and what each tab held: the notes\' text and the title it was given, the viewer\'s line',
      await page.evaluate(`${inTab(notesId, 'textarea')}.value`) === 'still here after a reload' && await page.evaluate(`${inTab(viewerId, '[data-testid="viewer-line"]')}.textContent`) === 'line 58'
        && await page.evaluate(`dt.tab(${JSON.stringify(notesId)}).querySelector('.dotab-tab-strip__title').textContent`) === 'Monday', null);

    await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, '{"version":1,"tree":')`);
    await page.reload();
    seen = await windows(page);
    rec.check('persistence.unreadable', 'a stored desk that cannot be read gives way to a first visit\'s, without an error',
      same(seen.map((w) => w.titles), [['Warehouse handbook', 'Notes'], ['Outline'], ['Tasks']]), seen.map((w) => w.titles));

    const session = await stored(page);
    session.tabs[0].state = { kind: 'document', docId: 'handbook', line: 'seven' };
    await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(session))})`);
    await page.reload();
    const fresh = await stored(page);
    rec.check('persistence.guarded', 'so does one holding a state its tab type cannot read', fresh.tabs.every((tab) => tab.state === null || typeof tab.state.line !== 'string'), fresh.tabs.map((tab) => tab.state));

    quiet(page, 'persistence');
    await page.close();
  },

  /* ── An item opened beside its list ────────────────────────────────────────────────────── */
  async beside() {
    const TASKS_ALONE = {
      version: 1,
      tree: { type: 'leaf', id: 'window-1', tabIds: ['tab-1'], activeTabId: 'tab-1' },
      tabs: [{ id: 'tab-1', typeId: 'tasks', title: null, state: null }],
      linkGroups: [],
      focusedTabId: 'tab-1',
    };
    const plane = (page) => page.evaluate(`dt.box(document.querySelector('.dotab-plane'))`);
    /** Presses "Show" on a task of the list and waits until a tab in front shows the task. */
    const show = async (page, listId, task, title) => {
      await page.waitFor('the list', `${inTab(listId, `[data-testid="task-show-${task}"]`)} !== null`);
      await page.evaluate(`${inTab(listId, `[data-testid="task-show-${task}"]`)}.click()`);
      await page.frames();
      return page.settles(`dt.windows().some((w) => w.titles[w.tabs.indexOf(w.active)] === ${JSON.stringify(title)})`);
    };
    /** A desk whose one window holds the task list. */
    const alone = async (size) => {
      const page = await open('/', size);
      await page.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(TASKS_ALONE))})`);
      await page.reload();
      return page;
    };

    // The share follows the list's window: a half, a third, a quarter of it, below where it is tall.
    for (const [name, size, share, tall] of [
      ['half', { width: 1440, height: 900 }, 1 / 2, false],
      ['third', { width: 1920, height: 1000 }, 1 / 3, false],
      ['quarter', { width: 2560, height: 1300 }, 1 / 4, false],
      ['below', { width: 1100, height: 1920 }, 1 / 3, true],
    ]) {
      const page = await alone(size);
      const whole = await plane(page);
      const shown = await show(page, 'tab-1', 't1', 'Count aisle 4');
      const seen = await windows(page);
      const [list, item] = seen;
      const placed = seen.length === 2 && (tall
        ? near(item.h, whole.h * share, 4) && item.y > list.y && item.w === whole.w
        : near(item.w, whole.w * share, 4) && item.x > list.x && item.h === whole.h);
      rec.check(`beside.${name}`, `in a window ${whole.w} by ${whole.h} pixels an item opens ${tall ? 'below' : 'at the right of'} its list, in ${name === 'below' ? 'a third' : `a ${name}`} of the window, focused`,
        shown && placed && item.focused && same(seen.map((w) => w.titles), [['Tasks'], ['Count aisle 4']]), { whole, seen });
      await page.shot(`beside-${name}`);
      quiet(page, `beside.${name}`);
      await page.close();
    }

    // Too small a window: a tab, linked to nothing.
    // The plane alone is measured: the page is wider than 1,200 here, and the desk with its border just that.
    const small = await alone({ width: 1224, height: 900 });
    const smallPlane = await plane(small);
    const smallDesk = await small.evaluate(`dt.box(document.querySelector('.dotab-desk')).w`);
    await show(small, 'tab-1', 't1', 'Count aisle 4');
    const asTab = await windows(small);
    rec.check('beside.no-room', 'in a window under 1,200 pixels the item is a tab of the list\'s window, linked to nothing',
      smallPlane.w === 1198 && smallDesk === 1200 && asTab.length === 1 && same(asTab[0].titles, ['Tasks', 'Count aisle 4']) && (await stored(small)).linkGroups.length === 0, { smallPlane, smallDesk, asTab });
    quiet(small, 'beside.no-room');
    await small.close();

    // The list in one of two windows: the desk has room, the list's window has not until the desk is wide enough.
    const halved = await alone({ width: 1440, height: 900 });
    await halved.evaluate(`${control('window-1', 'Split right')}.click()`);
    await halved.frames();
    const [listWindow, otherWindow] = await windows(halved);
    await show(halved, 'tab-1', 't1', 'Count aisle 4');
    const inHalf = await windows(halved);
    rec.check('beside.own-window', "with the list in one of two windows its own window decides: the desk has room, the window has not, and the item is a tab of it",
      inHalf.length === 2 && same(inHalf[0].titles, ['Tasks', 'Count aisle 4']) && inHalf[1].empty && (await stored(halved)).linkGroups.length === 0, inHalf);
    await halved.viewport(2560, 900);
    await halved.evaluate(`dt.select('tab-1')`);
    await show(halved, 'tab-1', 't3', 'Order pallet wrap');
    const inWide = await windows(halved);
    rec.check('beside.own-window-wide', 'on a wider desk that window alone is halved, and the other keeps its place',
      inWide.length === 3 && inWide[0].id === listWindow.id && same(inWide[1].titles, ['Order pallet wrap']) && near(inWide[0].w, inWide[1].w, 4) && inWide[2].id === otherWindow.id && near(inWide[2].w, 2534 / 2, 4), inWide);
    quiet(halved, 'beside.own-window');
    await halved.close();

    const page = await alone({ width: 1440, height: 900 });
    await show(page, 'tab-1', 't1', 'Count aisle 4');
    const pair = await windows(page);
    const itemId = pair[1].tabs[0];
    const links = await page.evaluate(`['tab-1', ${JSON.stringify(itemId)}].map((id) => dt.link(id))`);
    rec.check('beside.linked', "the list and the item wear one link, with the list's name and the last tint, marked in the stored desk by its id alone",
      same(links, [{ slot: 7, name: 'Tasks' }, { slot: 7, name: 'Tasks' }])
        && same((await stored(page)).linkGroups, [{ id: 'beside-1', name: 'Tasks', paletteIndex: 7, scope: 'tasks', members: ['tab-1', itemId], shared: { taskId: 't1' } }]), { links, groups: (await stored(page)).linkGroups });

    await page.evaluate(`dt.select('tab-1')`);
    const second = await show(page, 'tab-1', 't3', 'Order pallet wrap');
    let seen = await windows(page);
    rec.check('beside.drives', 'the next item pressed shows in the same tab, and the list keeps the focus',
      second && same(seen.map((w) => w.tabs), pair.map((w) => w.tabs)) && seen[0].focused, seen);

    await page.reload();
    await page.waitFor('the item again', `dt.tab(${JSON.stringify(itemId)}) !== null`);
    const after = await windows(page);
    rec.check('beside.reload', 'a reload brings back the pair, its share and its link', same(after, seen), { before: seen, after });
    const driven = await show(page, 'tab-1', 't2', 'Re-label returns shelf');
    rec.check('beside.reload-drives', 'and the list still drives the item', driven && (await windows(page)).length === 2, await windows(page));

    // Another tab over the item, in its window.
    await page.evaluate(`dt.openLauncher(${JSON.stringify(seen[1].id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('notes')`);
    await page.evaluate(`dt.select('tab-1')`);
    await page.frames();
    const covered = await windows(page);
    const forward = await show(page, 'tab-1', 't1', 'Count aisle 4');
    seen = await windows(page);
    rec.check('beside.forward', 'an item\'s tab hidden behind another comes forward, focused, and shows the item pressed',
      covered[1].active !== itemId && forward && seen.length === 2 && seen[1].active === itemId && seen[1].focused, { covered, seen });

    // The list closed, and opened again in the window that is left.
    await page.evaluate(`dt.close('tab-1')`);
    await page.frames();
    const left = (await windows(page))[0];
    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('tasks')`);
    await page.frames();
    const again = await page.evaluate(`dt.tabId('Tasks')`);
    await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(again)}), document.querySelector('.dotab-window__body'), 'left')`);
    await page.evaluate(`dt.select(${JSON.stringify(itemId)})`);
    await page.evaluate(`dt.select(${JSON.stringify(again)})`);
    await page.frames();
    const unlinked = await page.evaluate(`dt.link(${JSON.stringify(again)})`);
    const joined = await show(page, again, 't3', 'Order pallet wrap');
    const groups = (await stored(page)).linkGroups;
    seen = await windows(page);
    rec.check('beside.joins', 'a list closed and opened again joins the link made beside it, and nothing more opens',
      unlinked === null && joined && seen.length === 2 && seen.find((w) => w.focused)?.active === again
        && same(groups.map((g) => [g.id, g.name, g.members]), [['beside-1', 'Tasks', [itemId, again]]]), { unlinked, seen, groups });

    // Collapsed, the item comes in front of the one strip; widened again, the two stand side by side.
    await page.viewport(700, 900);
    const strip = await show(page, again, 't1', 'Count aisle 4');
    const narrow = await windows(page);
    await page.viewport(1440, 900);
    const wide = await windows(page);
    rec.check('beside.collapsed', 'on a desk collapsed into one strip the item comes in front of it, and widened again the two stand side by side',
      strip && narrow.length === 1 && narrow[0].active === itemId && wide.length === 2 && same(wide.map((w) => w.tabs), seen.map((w) => w.tabs)), { narrow, wide });
    quiet(page, 'beside');
    await page.close();

    // The same action on a desk mounted into a page without React.
    const plain = await open('/vanilla.html', { width: 1440, height: 900 });
    await plain.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    await plain.frames();
    await plain.evaluate(`(() => { const box = document.querySelector('.dotab-plane').getBoundingClientRect(); const { desk } = plainDemo;
      desk.actions.openListItem({ tabId: desk.getSession().focusedTabId, typeId: 'counter', state: { kind: 'counter', count: 5 }, scope: null, shared: () => ({ count: 5 }), name: 'Counters', plane: { width: box.width, height: box.height } }); })()`);
    await plain.frames();
    const mounted = await windows(plain);
    rec.check('beside.plain', 'a desk mounted without React has the same action', mounted.length === 2 && near(mounted[0].w, mounted[1].w, 4)
      && await plain.evaluate(`plainDemo.desk.getSession().linkGroups.map((g) => g.name).join()`) === 'Counters', mounted);
    quiet(plain, 'beside.plain');
    await plain.close();

    // A surface drawn with the DOM calls its own tab's, under Korean words, for a link with no scope and no name.
    const surface = await open('/vanilla.html?locale=ko', { width: 1440, height: 900 });
    const press = async (tabId, count) => {
      await surface.evaluate(`plainDemo.tabs[${JSON.stringify(tabId)}].openListItem({ typeId: 'counter', state: { kind: 'counter', count: ${count} }, shared: () => ({ count: ${count} }) })`);
      await surface.frames();
    };
    const plainGroups = async () => (await surface.evaluate(`dt.stored('dotab.demo.plain.v1')`)).linkGroups;
    await surface.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    await surface.frames();
    const lister = (await windows(surface))[0].tabs[0];
    await press(lister, 5);
    const opened = await windows(surface);
    await press(lister, 6);
    const pressedAgain = await windows(surface);
    rec.check('beside.surface', 'a surface drawn with the DOM opens an item beside its own tab, the desk measuring itself, and drives it at the next press',
      opened.length === 2 && near(opened[0].w, opened[1].w, 4) && same(pressedAgain.map((w) => w.tabs), opened.map((w) => w.tabs)) && (await plainGroups())[0]?.shared.count === 6, { opened, pressedAgain });
    rec.check('beside.words', "a link without a list's name takes its name from the desk's words", same((await plainGroups()).map((g) => g.name), ['호박']), await plainGroups());
    await surface.reload();
    const plainBack = await windows(surface);
    rec.check('beside.no-scope', 'and one made without a scope comes back with the whole desk after a reload', same(plainBack.map((w) => w.tabs), opened.map((w) => w.tabs)) && (await plainGroups()).length === 1, plainBack);

    // Actions that lack the operation, as an object a program built itself may.
    await surface.evaluate(`delete plainDemo.desk.actions.openListItem`);
    await surface.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    await surface.frames();
    const without = (await windows(surface)).find((w) => w.focused);
    await press(without.active, 7);
    const fallen = (await windows(surface)).find((w) => w.id === without.id);
    rec.check('beside.without-action', 'with actions that lack the operation the item opens as a tab of the window',
      fallen.tabs.length === without.tabs.length + 1 && fallen.focused && fallen.active === fallen.tabs.at(-1)
        && await surface.evaluate(`plainDemo.desk.getSession().tabs.at(-1).state.count`) === 7, { without, fallen });
    quiet(surface, 'beside.surface');
    await surface.close();

    // A list with a second kind of item: the list's window is what the first split left, too small for another.
    const kinds = await open('/vanilla.html', { width: 1440, height: 900 });
    await kinds.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    await kinds.frames();
    const kindsList = (await windows(kinds))[0].tabs[0];
    const pressKind = async (typeId, alongside, count) => {
      await kinds.evaluate(`plainDemo.tabs[${JSON.stringify(kindsList)}].openListItem({ typeId: '${typeId}', alongside: ['${alongside}'], shared: () => ({ count: ${count} }), name: 'Counters' })`);
      await kinds.frames();
    };
    await pressKind('counter', 'about', 1);
    const firstKind = await windows(kinds);
    await pressKind('about', 'counter', 2);
    const secondKind = await windows(kinds);
    const firstItem = firstKind[1].tabs[0];
    rec.check('beside.second-kind', 'an item of a second kind opens in the window where the first stands, in front, focused and linked, and nothing splits',
      firstKind.length === 2 && same(secondKind.map((w) => [w.id, w.x, w.w]), firstKind.map((w) => [w.id, w.x, w.w]))
        && same(secondKind.map((w) => w.titles), [['Counter'], ['Counter', 'About']]) && secondKind[1].focused && secondKind[1].active === secondKind[1].tabs[1]
        && same(await kinds.evaluate(`plainDemo.desk.getSession().linkGroups.map((g) => g.members)`), [[kindsList, ...secondKind[1].tabs]]), { firstKind, secondKind });
    await pressKind('counter', 'about', 3);
    const firstAgain = await windows(kinds);
    rec.check('beside.first-kind-again', 'and the first kind pressed again comes forward in its own tab',
      same(firstAgain.map((w) => w.tabs), secondKind.map((w) => w.tabs)) && firstAgain[1].active === firstItem && firstAgain[1].focused, firstAgain);
    await kinds.shot('beside-second-kind');
    quiet(kinds, 'beside.second-kind');
    await kinds.close();
  },

  /* ── A narrow viewport ─────────────────────────────────────────────────────────────────── */
  async collapse() {
    const page = await open();
    const wide = await windows(page);
    const order = wide.flatMap((w) => w.tabs);
    const focusedTab = wide.find((w) => w.focused).active;

    await page.viewport(700, 900);
    let seen = await windows(page);
    rec.check('collapse.one-strip', 'under the breakpoint one strip holds every tab, in the windows\' order, with the focused tab in front',
      seen.length === 1 && same(seen[0].tabs, order) && seen[0].active === focusedTab, seen);
    rec.check('collapse.no-window-controls', 'the strip offers the drag handle and nothing that acts on a window', seen[0].controls === 1, seen[0].controls);
    const narrow = await page.evaluate(`({ scroll: document.documentElement.scrollWidth, inner: innerWidth, bar: dt.box(document.querySelector('.dotab-topbar')), identity: getComputedStyle(document.querySelector('.dotab-topbar__identity')).display })`);
    rec.check('collapse.bar-fits', 'the top bar wraps rather than run past the window, and drops who is signed in', narrow.scroll <= narrow.inner && narrow.bar.w <= narrow.inner && narrow.identity === 'none', narrow);
    await page.shot('collapsed');

    const zone = await page.evaluate(`dt.drag(dt.tab(${JSON.stringify(order[1])}), document.querySelector('.dotab-window__body'), 'left')`);
    rec.check('collapse.no-edge', 'an edge of the strip\'s body splits nothing: a tab dropped there merely moves', zone.zone === 'Move here' && (await windows(page)).length === 1, zone);

    await page.evaluate(`document.querySelector('.dotab-launcher__toggle').click()`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('controls')`);
    await page.frames();
    seen = await windows(page);
    const controlsId = seen[0].active;
    rec.check('collapse.launcher', 'the launcher still opens a tab, in front', seen[0].titles.includes('Controls') && seen[0].tabs.length === order.length + 1, seen[0].titles);

    await page.viewport(1440, 900);
    seen = await windows(page);
    const home = seen.find((w) => w.tabs.includes(controlsId));
    rec.check('collapse.restored', 'widened, every window is back where it was, and the tab opened meanwhile sits in the window of the tab that was in front',
      seen.length === wide.length && seen.every((w, index) => same([w.x, w.y, w.w, w.h], [wide[index].x, wide[index].y, wide[index].w, wide[index].h])) && home !== undefined && home.tabs.includes(focusedTab),
      { wide: wide.map((w) => [w.x, w.y, w.w, w.h, w.tabs]), now: seen.map((w) => [w.x, w.y, w.w, w.h, w.tabs]) });

    // The hook and the sheet hold one breakpoint: the desk and the bar change at the same width.
    const form = async (width) => {
      await page.viewport(width, 900);
      return page.evaluate(`({ windows: dt.windows().length, wrap: getComputedStyle(document.querySelector('.dotab-topbar')).flexWrap, identity: getComputedStyle(document.querySelector('.dotab-topbar__identity')).display, logo: Math.round(document.querySelector('.dotab-topbar img.dotab-brand__logo').getBoundingClientRect().height) })`);
    };
    const edge = { at767: await form(767), at768: await form(768) };
    rec.check('collapse.one-breakpoint', 'the desk collapses and the bar takes its narrow form at the same width: both at 767 pixels, neither at 768',
      edge.at767.windows === 1 && edge.at767.wrap === 'wrap' && edge.at767.identity === 'none'
        && edge.at768.windows === wide.length && edge.at768.wrap === 'nowrap' && edge.at768.identity !== 'none', edge);
    rec.check('collapse.brand-shrinks', "the narrow bar draws the brand's logo smaller, 17 pixels high where the wide bar draws it 22",
      edge.at767.logo === 17 && edge.at768.logo === 22, { narrow: edge.at767.logo, wide: edge.at768.logo });

    // At 480 pixels the demo's bar does not fit on one line.
    const roleSelect = `document.querySelector('.dotab-topbar__item select')`;
    const languageSelect = `document.querySelector('.dotab-locale-switch select')`;
    await page.viewport(1440, 900);
    const wideNames = { role: await page.accessibleName(`${roleSelect}.parentElement.querySelector('.dotab-select__button')`), language: await page.accessibleName(`${languageSelect}.parentElement.querySelector('.dotab-select__button')`) };
    await page.viewport(480, 900);
    const bar = await page.evaluate(`(() => {
      const bar = document.querySelector('.dotab-topbar');
      const items = [...bar.children].filter((child) => !child.classList.contains('dotab-topbar__spacer') && getComputedStyle(child).display !== 'none');
      return { bar: dt.box(bar), items: items.map((item) => dt.box(item)), content: dt.box(document.querySelector('.dotab-frame__content')), inner: [innerWidth, innerHeight], scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] };
    })()`);
    const [brand] = bar.items;
    const inside = (item) => item.x >= bar.bar.x && item.x + item.w <= bar.bar.x + bar.bar.w && item.y >= bar.bar.y && item.y + item.h <= bar.bar.y + bar.bar.h;
    rec.check('collapse.bar-wraps', 'a bar too long for the window wraps onto a second line that it holds, and the content starts under it and ends at the foot of the window',
      bar.items.some((item) => item.y >= brand.y + brand.h) && bar.items.every(inside) && bar.bar.x + bar.bar.w <= bar.inner[0]
        && bar.content.y === bar.bar.y + bar.bar.h && bar.content.y + bar.content.h === bar.inner[1] && bar.scroll[0] <= bar.inner[0] && bar.scroll[1] <= bar.inner[1], bar);
    const label = await page.evaluate(`(() => { const label = document.querySelector('.dotab-topbar__item .dotab-topbar__label'); return { ...dt.box(label), display: getComputedStyle(label).display }; })()`);
    const narrowNames = { role: await page.accessibleName(`${roleSelect}.parentElement.querySelector('.dotab-select__button')`), language: await page.accessibleName(`${languageSelect}.parentElement.querySelector('.dotab-select__button')`) };
    rec.check('collapse.labels-named', "where the bar is narrow a picker's label goes from sight but not from a screen reader: its select keeps the name it has where the bar is wide, and the language select is named Language at both widths",
      label.display !== 'none' && label.w <= 1 && label.h <= 1 && wideNames.role?.toLowerCase() === 'role' && narrowNames.role === wideNames.role
        && wideNames.language === 'Language' && narrowNames.language === 'Language', { label, wideNames, narrowNames });
    await page.viewport(1440, 900);

    quiet(page, 'collapse');
    await page.close();

    const fixed = await open('/?collapse=never', { width: 700, height: 900 });
    const kept = await windows(fixed);
    rec.check('collapse.never', 'a desk told never to collapse keeps its windows at any width', kept.length === 3 && kept.every((w) => w.controls === 4), kept.map((w) => [w.w, w.controls]));
    await fixed.close();
    const fitted = await open('/?collapse=never&narrow=headings', { width: 700, height: 900 });
    const oneEach = await windows(fitted);
    rec.check('collapse.never-narrow', 'and with narrow headings each has one control', oneEach.length === 3 && oneEach.every((w) => w.controls === 1), oneEach.map((w) => [w.w, w.controls]));
    await fitted.close();
  },

  /* ── The top bar: theme, language, and a URL that opens a tab ───────────────────────────── */
  async chrome() {
    const page = await open();
    const barColour = () => page.evaluate(`getComputedStyle(document.querySelector('.dotab-topbar')).backgroundColor`);
    const logo = () => page.evaluate(`(() => { const img = document.querySelector('.dotab-topbar img.dotab-brand__logo'); return { alt: img.alt, ink: /fill%3D%22%23(e6eaf0|16202b)%22/.exec(img.src)?.[1] ?? null, height: Math.round(img.getBoundingClientRect().height) }; })()`);
    const darkLogo = await logo();

    const about = () => page.evaluate(`({ pressed: document.querySelector('[data-testid="demo-about"]').getAttribute('aria-pressed'), kept: dt.stored(${JSON.stringify(DESK_KEY)}).aboutOpen, tab: dt.tabId('About'), glyphs: dt.tab('About')?.querySelectorAll('.dotab-tab-strip__glyph').length ?? null, ink: getComputedStyle(document.querySelector('[data-testid="demo-about"]')).color })`);
    const before = await about();
    await page.evaluate(`document.querySelector('[data-testid="demo-about"]').click()`);
    await page.frames();
    const opened = await about();
    await page.evaluate(`dt.close(${JSON.stringify(opened.tab)})`);
    await page.frames();
    const closedAgain = await about();
    rec.check('chrome.reconcile', 'a rule of the program\'s own holds after every operation: its value beside the session says whether the About tab is open',
      same([before.pressed, before.kept], ['false', false]) && same([opened.pressed, opened.kept], ['true', true]) && opened.tab !== null && same([closedAgain.pressed, closedAgain.kept, closedAgain.tab], ['false', false, null]),
      { before, opened, closedAgain });
    rec.check('chrome.no-glyph', 'a type that asks for no glyph is drawn on the strip without one', opened.glyphs === 0, opened);
    rec.check('chrome.pressed-ink', "a toggle of the bar that is on is drawn in the accent's ink for text (--dotab-accent-strong)", opened.ink === 'rgb(110, 231, 219)', opened.ink);

    const dark = { theme: await page.evaluate('document.documentElement.dataset.theme'), bar: await barColour() };
    await page.evaluate(`document.querySelector('[data-testid="dotab-theme-toggle"]').click()`);
    await page.frames();
    const light = { theme: await page.evaluate('document.documentElement.dataset.theme'), bar: await barColour() };
    rec.check('chrome.theme', 'the theme toggle turns the whole page from dark to light',
      dark.theme === 'dark' && dark.bar === 'rgb(16, 20, 26)' && light.theme === 'light' && light.bar === 'rgb(255, 255, 255)', { dark, light });
    const lightLogo = await logo();
    rec.check('chrome.logo', 'a brand with a logo for each theme shows the one of the theme in force, 22 pixels high, named for a screen reader',
      same(darkLogo, { alt: 'DOTAB', ink: 'e6eaf0', height: 22 }) && same(lightLogo, { alt: 'DOTAB', ink: '16202b', height: 22 }), { darkLogo, lightLogo });
    await page.shot('first-visit-light');
    await page.reload();
    rec.check('chrome.theme-kept', 'and the choice is kept', await page.evaluate('document.documentElement.dataset.theme') === 'light' && await barColour() === 'rgb(255, 255, 255)', null);
    await page.evaluate(`document.querySelector('[data-testid="dotab-theme-toggle"]').click()`);

    await page.evaluate(`dt.setValue(document.querySelector('.dotab-locale-switch select'), 'ko')`);
    await page.frames();
    const korean = await page.evaluate(`({ add: document.querySelector('.dotab-launcher__toggle').title, split: document.querySelectorAll('.dotab-window__control')[1].title, close: document.querySelector('.dotab-tab-strip__close').title, refresh: document.querySelector('[data-testid="dotab-refresh"]').title, group: document.querySelector('.dotab-link-control .dotab-field__label').textContent, lang: document.documentElement.lang })`);
    rec.check('chrome.language', 'the desk\'s words follow the language chosen',
      same(korean, { add: '새 탭', split: '오른쪽 분할', close: '탭 닫기', refresh: '모두 새로 고침', group: '링크 그룹', lang: 'ko' }), korean);
    await page.shot('first-visit-korean');

    // A group made in Korean is named in Korean; the group made in English keeps its name, and its tint is passed over.
    const [, , lowest] = await windows(page);
    await page.evaluate(`dt.openLauncher(${JSON.stringify(lowest.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('viewer')`);
    await page.frames();
    const viewerId = (await windows(page)).find((w) => w.id === lowest.id).active;
    await page.evaluate(`dt.setValue(${inTab(viewerId, '[data-testid="viewer-document"]')}, 'handbook')`);
    await page.frames();
    await page.evaluate(`dt.setValue(${inTab(viewerId, '.dotab-link-control select')}, '+new')`);
    await page.frames();
    const firstViewer = (await windows(page))[0].tabs[0];
    const named = { fresh: await page.evaluate(`dt.link(${JSON.stringify(viewerId)})`), kept: await page.evaluate(`dt.link(${JSON.stringify(firstViewer)})`) };
    rec.check('chrome.group-names', 'a link group made while the desk speaks Korean takes a Korean name and the next tint, and the group made before keeps its English name',
      same(named.fresh, { slot: 1, name: '하늘' }) && same(named.kept, { slot: 0, name: 'Amber' }), named);

    const widths = {};
    for (const locale of ['en', 'ko', 'vi', 'uz', 'kk']) {
      await page.evaluate(`dt.setValue(document.querySelector('.dotab-locale-switch select'), ${JSON.stringify(locale)})`);
      await page.viewport(600, 800);
      widths[locale] = await page.evaluate(`[document.documentElement.scrollWidth, innerWidth, Math.round(document.querySelector('.dotab-topbar').getBoundingClientRect().right)]`);
    }
    rec.check('chrome.narrow-bar', 'at 600 pixels the page does not scroll sideways in any of the five languages',
      Object.values(widths).every(([scroll, inner, right]) => scroll <= inner && right <= inner), widths);
    await page.viewport(1440, 900);
    quiet(page, 'chrome');
    await page.close();

    const intent = await open('/open/viewer?doc=audit&line=12');
    const landed = await intent.evaluate(`({ path: location.pathname + location.search, focused: dt.windows().find((w) => w.focused)?.titles ?? null, tab: dt.tabId('Audit checklist') })`);
    const line = landed.tab ? await intent.evaluate(`${inTab(landed.tab, '[data-testid="viewer-line"]')}.textContent`) : null;
    rec.check('chrome.intent', 'a URL that names a tab opens it on what it names, focused, and gives way to the desk\'s own address',
      landed.path === '/' && landed.tab !== null && line === 'line 12' && landed.focused.includes('Audit checklist'), { landed, line });
    quiet(intent, 'chrome.intent');
    await intent.close();

    const fixed = await open('/tasks/');
    const tasks = await fixed.evaluate(`({ path: location.pathname, focused: dt.windows().find((w) => w.focused)?.titles ?? null, count: dt.windows().flatMap((w) => w.titles).filter((t) => t === 'Tasks').length })`);
    rec.check('chrome.intent-path', 'a fixed path brings its tab forward', tasks.path === '/' && same(tasks.focused, ['Tasks']) && tasks.count === 1, tasks);
    await fixed.close();

    const unknown = await open('/open/nothing-of-the-kind');
    const untouched = await unknown.evaluate(`dt.windows().map((w) => w.titles)`);
    rec.check('chrome.intent-unknown', 'a URL that names no registered type opens nothing', same(untouched, [['Warehouse handbook', 'Notes'], ['Outline'], ['Tasks']]), untouched);
    quiet(unknown, 'chrome.intent-unknown');
    await unknown.close();
  },

  /* ── The controls: what a class on a control keeps ─────────────────────────────────────── */
  async controls() {
    const page = await open();
    const [first] = await windows(page);
    await page.evaluate(`dt.openLauncher(${JSON.stringify(first.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('controls')`);
    await page.frames();
    const controlsId = (await windows(page))[0].active;
    await page.waitFor('the form', `${inTab(controlsId, '.dotab-field input.dotab-table__mono')} !== null`);
    // A field gives its control the page's face, size and colour at the weight of an element: a
    // class on the control itself, here the one that makes a table's cell monospaced, outweighs it.
    const faces = await page.evaluate(`(() => {
      const body = dt.body(${JSON.stringify(controlsId)});
      const style = (el) => { const s = getComputedStyle(el); return { face: s.fontFamily, size: s.fontSize, colour: s.color }; };
      const plain = body.querySelector('.dotab-field input:not([class]):not(:disabled)');
      return { plain: style(plain), field: style(plain.closest('.dotab-field')), select: style(body.querySelector('.dotab-field select')), mono: style(body.querySelector('.dotab-field input.dotab-table__mono')), cell: style(body.querySelector('td.dotab-table__mono')) };
    })()`);
    rec.check('controls.field-takes-page', "a field's input and select take the field's face, size and colour",
      same(faces.plain, faces.field) && same(faces.select, faces.field), faces);
    rec.check('controls.class-last', "a class on a field's control has the last word: a monospaced input keeps its face, and still takes the field's size and colour",
      faces.mono.face === faces.cell.face && faces.mono.face !== faces.plain.face && faces.mono.size === faces.field.size && faces.mono.colour === faces.field.colour, faces);
    quiet(page, 'controls');
    await page.close();
  },

  /* ── The look: sizes, targets, what is in front, and paper ─────────────────────────────── */
  async look() {
    const page = await open();
    const [left] = await windows(page);
    const size = (selector) => `dt.all(${JSON.stringify(selector)}).map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, what: e.className || e.nodeName }; })`;
    const targets = await page.evaluate(`[...${size('.dotab-tab-strip__close')}, ...${size('.dotab-window__control')}, ...${size('.dotab-launcher__toggle')}, ...${size('.dotab-topbar button')}, ...${size('.dotab-topbar select')}]`);
    rec.check('look.targets', 'a close mark, every window control, the "+" and every button and select of the bar offer the pointer at least 24 by 24 pixels',
      targets.length > 15 && targets.every((t) => t.w >= 24 && t.h >= 24), targets.filter((t) => t.w < 24 || t.h < 24));
    const headers = await page.evaluate(`${size('.dotab-window__header')}.map((h) => h.h)`);
    rec.check('look.header', "a window's heading stays within 34 pixels", headers.length === 3 && headers.every((h) => h <= 34), headers);

    const strip = (windowId) => page.evaluate(`dt.all('.dotab-window[data-window-id="${windowId}"] .dotab-tab-strip__tab').map((t) => { const s = getComputedStyle(t), l = getComputedStyle(t.querySelector('.dotab-tab-strip__select')); return { id: t.dataset.tabId, front: t.classList.contains('dotab-tab-strip__tab--active'), ground: s.backgroundColor, line: s.boxShadow, weight: l.fontWeight, ink: l.color, w: Math.round(t.getBoundingClientRect().width * 10) / 10 }; })`);
    const before = await strip(left.id);
    const [front, behind] = before;
    rec.check('look.front-tab', 'the tab in front has a tinted ground, a weightier label in the main ink and a line along its top, and a tab behind none of them',
      front.front && !behind.front && front.ground !== behind.ground && behind.ground === 'rgba(0, 0, 0, 0)' && front.weight === '600' && behind.weight === '400'
        && front.ink !== behind.ink && / 0px 3px 0px 0px inset/.test(front.line) && behind.line === 'none', before);
    await page.evaluate(`dt.select(${JSON.stringify(behind.id)})`);
    await page.frames();
    const after = await strip(left.id);
    const plain = after.find((tab) => tab.id === behind.id);
    rec.check('look.front-plain', "in front, a tab of no group has the accent's line along its top, 2 pixels, and no other",
      plain.front && plain.line === await page.evaluate(`(() => { const probe = document.body.appendChild(document.createElement('i')); probe.style.color = 'var(--dotab-accent-strong)'; const seen = getComputedStyle(probe).color; probe.remove(); return seen + ' 0px 2px 0px 0px inset'; })()`), plain);
    rec.check('look.front-tab-steady', 'a tab coming to the front, and the one leaving it, keep their widths: nothing on the strip moves',
      after[1].front && same(after.map((t) => t.w), before.map((t) => t.w)), { before: before.map((t) => t.w), after: after.map((t) => t.w) });
    await page.evaluate(`dt.select(${JSON.stringify(front.id)})`);

    // The brand and who is signed in written as links (as a page rendered on a server writes them).
    const links = await page.evaluate(`(() => {
      const bar = document.querySelector('.dotab-topbar');
      const span = bar.querySelector('span.dotab-topbar__identity');
      const brand = document.createElement('a');
      brand.className = 'dotab-brand';
      brand.href = '#brand';
      brand.innerHTML = '<span class="dotab-brand__name">LINKED</span>';
      const identity = document.createElement('a');
      identity.className = 'dotab-topbar__identity';
      identity.href = '#me';
      identity.textContent = 'kim';
      span.after(identity);
      bar.prepend(brand);
      const middle = (element) => { const range = document.createRange(); range.selectNodeContents(element); const r = range.getBoundingClientRect(); return Math.round((r.top + r.bottom) * 5) / 10; };
      const seen = { bar: Math.round(bar.getBoundingClientRect().height), barMiddle: Math.round((bar.getBoundingClientRect().top + bar.getBoundingClientRect().bottom) * 5) / 10,
        brand: Math.round(brand.getBoundingClientRect().height), identity: Math.round(identity.getBoundingClientRect().height),
        identityText: middle(identity), spanText: middle(span), brandText: middle(brand), spanHeight: Math.round(span.getBoundingClientRect().height) };
      brand.remove();
      identity.remove();
      return seen;
    })()`);
    rec.check('look.bar-links', 'the brand and who is signed in, written as links, are targets of at least 24 pixels, the bar stays 48 high, and their words stand where a plain item\'s do',
      links.brand >= 24 && links.identity >= 24 && links.bar === 48 && Math.abs(links.identityText - links.spanText) <= 0.5 && Math.abs(links.brandText - links.barMiddle) <= 1, links);

    const heads = await page.evaluate(`dt.all('.dotab-window').map((w) => { const s = getComputedStyle(w.querySelector('.dotab-window__header')); return { focused: w.classList.contains('dotab-window--focused'), tint: s.backgroundImage, line: s.boxShadow }; })`);
    const focusedHead = heads.find((h) => h.focused);
    const otherHeads = heads.filter((h) => !h.focused);
    rec.check('look.focused-window', "the focused window's heading is tinted and carries a 2-pixel line across its top; the others neither",
      focusedHead !== undefined && focusedHead.tint !== 'none' && /inset/.test(focusedHead.line) && /2px/.test(focusedHead.line)
        && otherHeads.length === 2 && otherHeads.every((h) => h.tint === 'none' && h.line === 'none'), heads);

    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('controls')`);
    await page.frames();
    const controlsId = (await windows(page))[0].active;
    await page.waitFor('the controls', `!!${inTab(controlsId, '.dotab-table')}`);
    await page.evaluate(`dt.openLauncher(${JSON.stringify(left.id)})`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    const small = await page.evaluate(`dt.all('[class*="dotab-"]').filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '') && e.getClientRects().length > 0).map((e) => ({ what: e.className, text: e.textContent.trim().slice(0, 20), size: parseFloat(getComputedStyle(e).fontSize) })).filter((e) => e.size < 12)`);
    rec.check('look.type-floor', 'nothing the desk, the bar, the launcher or the controls draw is smaller than 12 pixels', small.length === 0, small);
    await page.press('Escape');
    const type = await page.evaluate(`(() => { const body = dt.body(${JSON.stringify(controlsId)}); const style = (selector) => getComputedStyle(body.querySelector(selector)); return { cell: style('.dotab-table td').fontSize, head: style('.dotab-table th').fontSize, label: style('.dotab-field__label').fontSize, badge: style('.dotab-badge').fontFamily, page: getComputedStyle(document.querySelector('.dotab-frame')).fontFamily, danger: [style('.dotab-button--danger').backgroundColor, style('.dotab-button--danger').color], destructive: [style('.dotab-button--destructive').backgroundColor, style('.dotab-button--destructive').color] }; })()`);
    rec.check('look.type', "a table's cells are 13 pixels and its headings 12, a field's label 12, a badge is set in the interface's face, which names a Korean face; the danger button is the outline it was, and the destructive one is filled in the danger colour",
      type.cell === '13px' && type.head === '12px' && type.label === '12px' && type.badge === type.page && /Noto Sans CJK KR/.test(type.page) && type.danger[0] === 'rgba(0, 0, 0, 0)' && type.destructive[0] !== 'rgba(0, 0, 0, 0)' && type.destructive[0] === type.danger[1] && type.destructive[1] !== type.destructive[0], type);

    // On paper: the controls are in front of the focused window, taller than the window shows them.
    await page.viewport(1440, 500);
    const screen = await page.evaluate(`({ body: dt.box(dt.body(${JSON.stringify(controlsId)})), scroll: dt.body(${JSON.stringify(controlsId)}).scrollHeight, focused: dt.body(${JSON.stringify(controlsId)}).classList.contains('dotab-tab-body--focused'), marked: dt.all('.dotab-tab-body--focused').length })`);
    await page.media('print');
    const paper = await page.evaluate(`(() => {
      const shown = (selector) => dt.all(selector).filter((e) => getComputedStyle(e).display !== 'none').length;
      const body = dt.body(${JSON.stringify(controlsId)});
      const root = getComputedStyle(document.documentElement);
      return {
        bar: shown('.dotab-topbar'), windows: shown('.dotab-plane__window'), dividers: shown('.dotab-divider'),
        bodies: dt.all('.dotab-tab-body').filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.dataset.tabId),
        height: Math.round(body.getBoundingClientRect().height), scroll: body.scrollHeight, client: body.clientHeight,
        page: root.getPropertyValue('--dotab-bg').trim(), ink: getComputedStyle(document.querySelector('.dotab-frame')).color, theme: document.documentElement.dataset.theme,
      };
    })()`);
    await page.media('');
    await page.viewport(1440, 900);
    rec.check('look.print', 'on paper, in the dark theme, only the tab in front of the focused window is printed, whole and taller than its window, dark on white, without the bar, the strips or the dividers',
      screen.focused && screen.marked === 1 && screen.scroll > screen.body.h
        && paper.bar === 0 && paper.windows === 0 && paper.dividers === 0 && same(paper.bodies, [controlsId])
        && paper.height > screen.body.h && paper.scroll <= paper.client + 1 && paper.page === '#ffffff' && paper.ink === 'rgb(22, 32, 43)' && paper.theme === 'dark',
      { screen, paper });

    // A desk composed without a focused tab marks no body: it prints as it is drawn, not blank.
    await page.media('print');
    const unmarked = await page.evaluate(`(() => { dt.all('.dotab-tab-body--focused').forEach((b) => b.classList.remove('dotab-tab-body--focused')); return { bodies: dt.all('.dotab-tab-body').filter((b) => getComputedStyle(b).display !== 'none').length, windows: dt.all('.dotab-plane__window').filter((w) => getComputedStyle(w).display !== 'none').length, bar: getComputedStyle(document.querySelector('.dotab-topbar')).display }; })()`);
    await page.media('');
    rec.check('look.print-unmarked', 'a desk with no body marked for paper prints its windows and their shown bodies as drawn, without the bar, rather than a blank page',
      unmarked.bodies >= 1 && unmarked.windows >= 1 && unmarked.bar === 'none', unmarked);

    quiet(page, 'look');
    await page.close();
  },

  /* ── Menus whose anchor goes ──────────────────────────────────────────────────────────── */
  async stale() {
    const page = await open('/vanilla.html');
    await page.evaluate(`document.querySelector('.dotab-window__empty .dotab-launcher__entry[data-tab-type="counter"]').click()`);
    await page.frames();
    for (let opened = 0; opened < 16; opened += 1) await page.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    await page.frames();
    const where = () => page.evaluate(`({ menu: document.querySelector('.dotab-menu')?.dataset.menu ?? null, role: document.activeElement?.getAttribute('role') ?? document.activeElement?.nodeName, overflows: !!document.querySelector('.dotab-tab-bar__list') })`);

    // The list, open from the keyboard, while the program closes tabs until the strip fits.
    await page.evaluate(`document.querySelector('.dotab-tab-bar__list').focus()`);
    await page.press('Enter');
    await page.waitFor('the list', `!!document.querySelector('.dotab-menu[data-menu="tabs"]')`);
    await page.evaluate(`(() => { for (const tab of plainDemo.desk.getSession().tabs.slice(3)) plainDemo.desk.actions.closeTab(tab.id); return true; })()`);
    await page.frames();
    await page.frames();
    const listGone = await where();

    // A tab's menu, open on a tab the program then closes.
    const [, second] = (await page.evaluate(`plainDemo.desk.getSession().tabs.map((tab) => tab.id)`));
    await page.evaluate(`dt.tab(${JSON.stringify(second)}).focus()`);
    await page.press('ContextMenu');
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="tab"]')`);
    await page.frames();
    await page.evaluate(`plainDemo.desk.actions.closeTab(${JSON.stringify(second)})`);
    await page.frames();
    await page.frames();
    const tabGone = await where();
    rec.check('stale.menus', 'a menu whose anchor goes closes with it, the list once the strip fits and a tab\'s menu once its tab closes, and the keyboard it held goes to the strip\'s tab',
      same(listGone, { menu: null, role: 'tab', overflows: false }) && same(tabGone, { menu: null, role: 'tab', overflows: false }), { listGone, tabGone });

    quiet(page, 'stale');
    await page.close();
  },

  /* ── A program's settings ──────────────────────────────────────────────────────────────── */
  async settings() {
    const page = await open();
    const take = async (name) => { await page.evaluate(`(demoSettings(${JSON.stringify(name)}), true)`); await page.frames(); await page.frames(); };
    const theme = async () => { await page.evaluate(`document.querySelector('[data-testid="dotab-theme-toggle"]').click()`); await page.frames(); };
    const seen = await windows(page);
    const viewerId = seen[0].tabs[0];
    const behindId = seen[0].tabs[1];
    const outlineId = seen[1].tabs[0];
    // A linked tab behind another beside one in front: the viewer (linked) and the notes trade places at times.
    const front = async (id) => { await page.evaluate(`dt.select(${JSON.stringify(id)})`); await page.frames(); };
    const TOKENS = ['accent', 'accent-strong', 'accent-soft', 'accent-wash', 'on-accent', 'link-0', 'link-0-soft', 'link-7', 'link-7-soft'];
    const look = () => page.evaluate(`(() => { const r = document.documentElement; const s = getComputedStyle(r); const tab = (id) => { const t = dt.tab(id); const c = getComputedStyle(t); const dot = t.querySelector('.dotab-link-badge'); return { classes: t.className, slot: t.dataset.linkSlot ?? null, ground: c.backgroundColor, shadow: c.boxShadow, dot: dot === null ? null : getComputedStyle(dot).backgroundColor, width: t.getBoundingClientRect().width, title: t.querySelector('.dotab-tab-strip__select').title }; }; return { style: r.getAttribute('style'), tokens: Object.fromEntries(${JSON.stringify(TOKENS)}.map((n) => [n, s.getPropertyValue('--dotab-' + n)])), linked: tab(${JSON.stringify(viewerId)}), plain: tab(${JSON.stringify(behindId)}), swatch: getComputedStyle(${inTab(viewerId, '.dotab-link-control__current .dotab-link-badge')}).backgroundColor }; })()`);
    const contrastOf = (one, other) => {
      const [a, b] = [one, other].map((rgb) => { const [r, g, blue] = rgb.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * blue; });
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    /** The least contrast of a tab's name and of its close mark against the ground as painted, read from the picture of the page. */
    const painted = async (ids) => {
      const spots = await page.evaluate(`${JSON.stringify(ids)}.map((id) => { const t = dt.tab(id); const select = t.querySelector('.dotab-tab-strip__select').getBoundingClientRect(); const r = t.getBoundingClientRect(); const ink = (part) => getComputedStyle(t.querySelector(part)).color.match(/\\d+/g).slice(0, 3).map(Number); return { x: select.left + 3, y: r.top + r.height / 2, inks: [ink('.dotab-tab-strip__select'), ink('.dotab-tab-strip__close')] }; })`);
      const grounds = await page.pixels(spots);
      return { grounds, least: Math.min(...spots.flatMap(({ inks }, at) => inks.map((ink) => contrastOf(ink, grounds[at])))) };
    };

    const none = await look();
    rec.check('settings.none', "without settings nothing stands on the document element, and the colours are dotab's own",
      none.style === null && none.tokens.accent === '#4fd1c5' && none.linked.slot === '0' && none.linked.classes.includes('--linked') && none.linked.dot === null, none);

    await take('harbour');
    const harbour = await look();
    rec.check('settings.colours', "settings draw the theme's colour and the group's, on the tab and in its control, with nothing loaded again",
      harbour.tokens.accent === '#7aa2f7' && harbour.tokens['accent-strong'] !== none.tokens['accent-strong'] && harbour.swatch === 'rgb(255, 107, 94)' && harbour.linked.shadow.includes('rgb(255, 107, 94)')
        && harbour.linked.ground !== none.linked.ground && harbour.linked.classes === none.linked.classes && harbour.tokens['link-7'] === none.tokens['link-7'], harbour);

    // Every group of the palette on a tab, in both themes: behind and in front.
    const contrasts = {};
    for (const name of ['harbour', 'plum']) {
      await take(name);
      for (const shade of ['dark', 'light']) {
        await front(viewerId);
        const inFront = await painted([viewerId, behindId, outlineId]);
        await front(behindId);
        const behind = await painted([viewerId, behindId, outlineId]);
        contrasts[`${name} ${shade}`] = { inFront, behind };
        await page.shot(`settings-${name}-${shade}`);
        await theme();
      }
    }
    await front(viewerId);
    rec.check('settings.painted', "in both themes the names and the close marks read at 4.5:1 on the grounds as painted, a linked tab's and another's, in front and behind",
      Object.values(contrasts).every(({ inFront, behind }) => inFront.least >= 4.45 && behind.least >= 4.45), contrasts);
    const linkedGround = (at) => JSON.stringify(contrasts[at].behind.grounds[0]);
    rec.check('settings.painted-sign', "the group's ground is painted under the sign of the tab, and a tab behind has the heading's own under the dot",
      linkedGround('harbour dark') !== linkedGround('plum dark') && contrasts['plum light'].behind.grounds[0].every((channel) => channel > 235), contrasts);

    // The simplest file with a dot: dotab's own colours, on the tab in front, which is the least they stand on.
    const dotted = {};
    await take('dots');
    for (const shade of ['dark', 'light']) {
      const [ground, dot] = await page.pixels(await page.evaluate(`(() => { const t = dt.tab(${JSON.stringify(viewerId)}); const s = t.querySelector('.dotab-tab-strip__select').getBoundingClientRect(), d = t.querySelector('.dotab-link-badge').getBoundingClientRect(); return [{ x: s.left + 3, y: s.top + s.height / 2 }, { x: d.left + d.width / 2, y: d.top + d.height / 2 }]; })()`));
      dotted[shade] = { ground, dot, ratio: contrastOf(ground, dot) };
      await theme();
    }
    rec.check('settings.dots-own', "with the sign alone given dotab's own dot stands at 3:1 as painted, on the tab in front of the focused window, in both themes",
      Object.values(dotted).every(({ ratio }) => ratio >= 3), dotted);

    // The colours are set as the page is drawn anew, not a moment after it, when the browser may have
    // painted. Asked with the desk off the screen: its strips measure themselves, which would hurry the rest.
    await take('');
    await page.evaluate('(demoAway(true), true)');
    await page.frames();
    const together = await page.evaluate(`new Promise((done) => { const p = document.querySelector('#demo-away'); new MutationObserver(() => done([p.dataset.settings, document.documentElement.style.getPropertyValue('--dotab-dark-accent')])).observe(p, { attributes: true }); demoSettings('plum'); })`);
    rec.check('settings.together', 'the colours stand on the document element by the time what is drawn with them is in the page', same(together, ['plum', '#7c3aed']), together);
    await page.evaluate('(demoAway(false), true)');
    await page.frames();

    await take('plum');
    const plum = await look();
    rec.check('settings.dot', "with the dot for a sign a linked tab has the ground and the line of any tab, and a circle in its group's colour, that of its control",
      plum.linked.classes === 'dotab-tab-strip__tab dotab-tab-strip__tab--active dotab-tab-strip__tab--dotted' && plum.linked.slot === '0' && plum.linked.dot === 'rgb(225, 29, 72)' && plum.swatch === plum.linked.dot
        && near(plum.linked.width, none.linked.width + 16, 1) && plum.plain.dot === null && plum.linked.title === none.linked.title, { plum, none });
    const saidOf = async (tabId) => [await page.accessibleName(`dt.tab(${JSON.stringify(tabId)})`), await page.accessibleDescription(`dt.tab(${JSON.stringify(tabId)})`), await page.accessibleName(`dt.body(${JSON.stringify(tabId)})`)];
    const said = { linked: await saidOf(viewerId), plain: await saidOf(behindId) };
    rec.check('settings.dot-said', "under the dot too the group is a linked tab's description, no part of its name or its body's, and a tab in no group has none",
      same(said.linked, ['Warehouse handbook', 'Link group: Amber', 'Warehouse handbook']) && said.plain[0] === 'Notes' && said.plain[1] === null, said);
    await page.forcedColours(true);
    const forced = await look();
    await page.forcedColours(false);
    rec.check('settings.dot-forced-colours', 'in forced colours, which drop a ground, the dot keeps its colour', forced.linked.dot === plum.linked.dot, forced.linked);

    // Three entries, one held by the group of the first visit: two more names, then the first again with a number.
    const made = await page.evaluate(`(async () => {
      const next = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const names = [];
      for (let at = 0; at < 3; at += 1) {
        dt.openLauncher(${JSON.stringify(seen[2].id)}); await next(); dt.choose('viewer'); await next();
        const id = dt.windows().find((w) => w.id === ${JSON.stringify(seen[2].id)}).active;
        dt.setValue(dt.body(id).querySelector('[data-testid="viewer-document"]'), 'handbook'); await next();
        dt.setValue(dt.body(id).querySelector('.dotab-link-control select'), '+new'); await next();
        if (at === 0) { dt.setValue([...document.querySelectorAll('.dotab-topbar select')].find((s) => [...s.options].some((o) => o.value === 'ko')), 'ko'); await next(); }
        names.push(dt.link(id));
      }
      return names;
    })()`);
    rec.check('settings.names', "a new group takes the settings' next name, in the interface's language, and its colour; past the last entry the first comes again, with a number",
      same(made, [{ slot: 1, name: 'Blue' }, { slot: 2, name: 'Team' }, { slot: 0, name: '빨강 2' }]), made);

    await theme();
    const lightPlum = await look();
    await theme();
    const darkPlum = await look();
    await page.media('print');
    const paper = await look();
    await page.media('');
    rec.check('settings.themes', "a change of theme takes the other theme's colours, and paper the light ones, with the settings as they stand",
      lightPlum.tokens.accent !== '' && lightPlum.swatch === 'rgb(225, 29, 72)' && lightPlum.style === darkPlum.style && lightPlum.tokens['accent-strong'] !== darkPlum.tokens['accent-strong']
        && same(paper.tokens, lightPlum.tokens), { light: lightPlum.tokens, dark: darkPlum.tokens, paper: paper.tokens });

    await page.evaluate(`(() => { window.ownRule = document.styleSheets[0].insertRule(':root { --dotab-accent: #123456; }', document.styleSheets[0].cssRules.length); return true; })()`);
    const overruled = await look();
    await page.evaluate(`(document.styleSheets[0].deleteRule(window.ownRule), true)`);
    rec.check('settings.own-sheet', "a token the program's own sheet sets wins over the settings, that token alone",
      overruled.tokens.accent === '#123456' && overruled.tokens['accent-strong'] === darkPlum.tokens['accent-strong'], overruled.tokens);

    await page.evaluate(`dt.setValue([...document.querySelectorAll('.dotab-topbar select')].find((s) => [...s.options].some((o) => o.value === 'ko')), 'en')`);
    await take('');
    const again = await look();
    rec.check('settings.taken-away', "settings taken away leave dotab's own look, to the last token, and nothing on the document element",
      again.style === null && same(again.tokens, none.tokens) && same(again.linked, none.linked) && again.swatch === none.swatch, { again, none });
    quiet(page, 'settings');
    await page.close();

    // On a narrow screen the dots take part in what the one strip has room for.
    const narrow = await chrome.newPage({ width: 420, height: 800 });
    await narrow.navigate(`${demo.base}/?settings=plum`);
    const strip = () => narrow.evaluate(`(() => { const s = document.querySelector('.dotab-tab-strip'); return { alone: s.classList.contains('dotab-tab-strip--names-alone'), dots: dt.all('.dotab-link-badge', s).map((d) => dt.box(d).w), over: s.scrollWidth - s.clientWidth, cut: dt.all('.dotab-tab-strip__tab', s).some((t) => { const d = t.querySelector('.dotab-link-badge'); return d !== null && d.getBoundingClientRect().right > t.querySelector('.dotab-tab-strip__close').getBoundingClientRect().left; }) }; })()`);
    const first = await strip();
    await narrow.evaluate(`(demoSettings(''), true)`);
    await narrow.frames();
    await narrow.frames();
    const without = await strip();
    await narrow.evaluate(`(demoSettings('plum'), true)`);
    await narrow.frames();
    await narrow.frames();
    rec.check('settings.narrow', 'in the one strip of a narrow screen each dot is whole and beside its name, and the strip is the same however it came by the dots',
      same(first.dots, [10, 10]) && !first.cut && same(await strip(), first) && without.dots.length === 0, { first, without });
    await narrow.shot('settings-narrow');
    // At each width the strip with dots, come by from one without, and the other way, is the strip laid out there afresh.
    const dots = (name) => narrow.evaluate(`(demoSettings(${JSON.stringify(name)}), new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done(document.querySelector('.dotab-tab-strip').classList.contains('dotab-tab-strip--names-alone')))))))`);
    const fresh = { plum: {}, '': {} };
    const widths = Array.from({ length: 56 }, (_, step) => 320 + step * 8);
    for (const name of ['plum', '']) {
      await dots(name);
      for (const width of widths) {
        await narrow.viewport(width, 800);
        fresh[name][width] = await dots(name);
      }
    }
    const swung = [];
    for (const width of widths) {
      await narrow.viewport(width, 800);
      for (const name of ['plum', '']) if (await dots(name) !== fresh[name][width]) swung.push([width, name]);
    }
    const differ = widths.filter((width) => fresh.plum[width] !== fresh[''][width]).length;
    rec.check('settings.narrow-sweep', 'from 320 to 760 pixels the strip decides anew whether its glyphs fit when the dots come and go, and some widths fit them without the dots alone', swung.length === 0 && differ > 0, { swung, differ });
    await narrow.viewport(420, 800);
    await dots('plum');
    await narrow.evaluate(`(() => { const kept = dt.stored(${JSON.stringify(DESK_KEY)}); kept.linkGroups[0].paletteIndex = 5; localStorage.setItem(${JSON.stringify(DESK_KEY)}, JSON.stringify(kept)); return true; })()`);
    await narrow.reload();
    const longer = await narrow.evaluate(`({ slots: dt.all('.dotab-tab-strip__tab[data-link-slot]').map((t) => t.dataset.linkSlot), badges: [...new Set(dt.all('.dotab-link-badge').map((b) => b.className))] })`);
    rec.check('settings.longer-palette', 'a group stored with a place past the end of the palette is drawn with the entry it falls on, on its tabs and in its control',
      same(longer, { slots: ['2', '2'], badges: ['dotab-link-badge dotab-link-badge--2'] }), longer);
    quiet(narrow, 'settings.narrow');
    await narrow.close();

    // A strip that is given its dots while it stands: decided in the frame that shows them, never a frame later.
    const changed = await chrome.newPage({ width: 640, height: 800 });
    await changed.navigate(`${demo.base}/`);
    await changed.evaluate(`(() => {
      window.__painted = [];
      const channel = new MessageChannel();
      channel.port1.onmessage = () => { const s = document.querySelector('.dotab-tab-strip'); __painted.push([dt.all('.dotab-link-badge', s).length > 0, s.classList.contains('dotab-tab-strip--names-alone')]); };
      const frame = () => { channel.port2.postMessage(null); requestAnimationFrame(frame); };
      frame();
    })()`);
    const mixed = [];
    let turned = 0;
    for (let width = 320; width <= 767; width += 6) {
      await changed.viewport(width, 800);
      await changed.evaluate('(__painted.length = 0, true)');
      const states = {};
      for (const name of ['dots', '', 'dots', '']) {
        await changed.evaluate(`(demoSettings(${JSON.stringify(name)}), true)`);
        await changed.frames();
        await changed.frames();
      }
      for (const [dots, alone] of await changed.evaluate('__painted')) (states[dots] ??= new Set()).add(alone);
      if (Object.values(states).some((seenStates) => seenStates.size > 1)) mixed.push(width);
      else if ([...states.true ?? []][0] !== [...states.false ?? []][0]) turned += 1;
    }
    rec.check('settings.dots-painted', 'at every width one strip is painted with the dots and one without, never the one before for a frame, and at some the dots cost the glyphs', mixed.length === 0 && turned > 0, { mixed, turned });
    quiet(changed, 'settings.dots-painted');
    await changed.close();

    // The tab in front at the end of a strip that scrolls, and a dot after a name in a face whose plain weight is the wider.
    const last = await chrome.newPage({ width: 485, height: 800 });
    await last.navigate(`${demo.base}/`);
    const titles = ['Receiving and inspection', 'Stocktake of the cold store', 'Warehouse handbook, second floor', 'Dispatch', 'Returns', 'Count aisle 5'];
    const many = titles.map((title, at) => ({ id: `tab-${at + 1}`, typeId: 'pulse', title, state: null }));
    const row = { version: 1, tree: { type: 'leaf', id: 'win-1', tabIds: many.map((tab) => tab.id), activeTabId: 'tab-6' }, tabs: many, focusedTabId: 'tab-6', linkGroups: [{ id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: null, members: ['tab-1', 'tab-4', 'tab-5', 'tab-6'], shared: { line: 0 } }] };
    await last.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(row))})`);
    await last.reload();
    const stands = (id = 'tab-6') => last.evaluate(`(() => { const s = document.querySelector('.dotab-tab-strip'), box = s.getBoundingClientRect(), tab = dt.tab('${id}').getBoundingClientRect(); return { w: tab.width, inView: tab.left >= box.left - 1 && tab.right <= box.right + 1, at: s.scrollLeft, most: s.scrollWidth - s.clientWidth }; })()`);
    const give = async (name) => { await last.evaluate(`(demoSettings(${JSON.stringify(name)}), true)`); await last.frames(); await last.frames(); return stands(); };
    const kept = [await stands(), await give('dots'), await give('harbour'), await give('plum')];
    await last.evaluate(`document.querySelector('.dotab-tab-strip').scrollLeft = 0`);
    await last.frames();
    const left = [await give(''), await give('dots')];
    rec.check('settings.dots-in-view', 'the tab in front stays wholly in view as the sign gives it a dot, takes it away and the palette changes; a strip scrolled away from it stays where it is',
      kept.every((seen) => seen.inView && seen.most > 1) && near(kept[1].w, kept[0].w + 16, 0.1) && near(kept[2].w, kept[0].w, 0.1) && near(kept[3].w, kept[1].w, 0.1) && left.every((seen) => seen.at === 0 && !seen.inView), { kept, left });
    await last.evaluate(`(async () => {
      const locals = ['DejaVu Sans', 'Arial', 'Helvetica', 'Liberation Sans', 'Noto Sans', 'Noto Sans CJK KR Regular'].map((name) => 'local("' + name + '")').join(', ');
      const face = (weight, size) => '@font-face { font-family: Leaning; font-weight: ' + weight + '; src: ' + locals + '; size-adjust: ' + size + '; }';
      dt.rules(face(400, '103%'), face(600, '100%'), ':root { --dotab-font-sans: Leaning, sans-serif; }');
      await Promise.all(['400 14px Leaning', '600 14px Leaning'].map((font) => document.fonts.load(font, 'Notes')));
    })()`);
    await last.viewport(1400, 800);
    const names = () => last.evaluate(`['tab-4', 'tab-5', 'tab-6'].map((id) => { const t = dt.tab(id), title = t.querySelector('.dotab-tab-strip__title'), dot = t.querySelector('.dotab-link-badge').getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(title); return { front: t.classList.contains('dotab-tab-strip__tab--active'), w: t.getBoundingClientRect().width, text: range.getBoundingClientRect().width, shown: title.getBoundingClientRect().width, gap: dot.left - t.querySelector('.dotab-tab-strip__room').getBoundingClientRect().right, close: t.querySelector('.dotab-tab-strip__close').getBoundingClientRect().left - dot.right }; })`);
    const weights = [await names()];
    await last.evaluate(`dt.select('tab-4')`);
    await last.frames();
    weights.push(await names());
    rec.check('settings.dots-weights', 'in a face whose plain weight is the wider a name with a dot is whole in front and behind, its tab as wide in both, and the dot stands clear of the name and of the close mark',
      weights.flat().every((tab) => tab.text <= tab.shown + 0.01 && near(tab.gap, 6, 0.1) && tab.close >= 0) && weights[0].every((tab, at) => near(tab.w, weights[1][at].w, 0.05))
        && weights[1][2].text > weights[0][2].text + 0.2, weights);
    quiet(last, 'settings.dots-in-view');
    await last.close();

    const broken = await open('/?settings=broken');
    const fallen = await broken.evaluate(`({ accent: getComputedStyle(document.documentElement).getPropertyValue('--dotab-accent'), linked: dt.all('.dotab-tab-strip__tab--linked').length })`);
    // Drawn again whole, and handed another object of the same content.
    await broken.evaluate(`dt.setValue(document.querySelector('.dotab-topbar select'), 'visitor')`);
    await broken.evaluate(`dt.select(${JSON.stringify(behindId)})`);
    await broken.frames();
    rec.check('settings.problems', "entries that cannot be used are told once on the console, each by its place, and dotab's own stand in for them",
      broken.problems.length === 1 && broken.problems[0].startsWith('console.error: dotab: settings that cannot be used') && fallen.accent === '#4fd1c5' && fallen.linked === 2, { told: broken.problems, fallen });
    await broken.close();

    // An item opened beside its list takes its link's colour, and its name where the list gives none, from the same palette.
    const besides = {};
    for (const [name, slot] of [['plum', '2'], ['harbour', '3']]) {
      const list = await open(`/?settings=${name}`);
      const alone = { version: 1, tree: { type: 'leaf', id: 'window-1', tabIds: ['tab-1'], activeTabId: 'tab-1' }, tabs: [{ id: 'tab-1', typeId: 'tasks', title: null, state: null }], linkGroups: [], focusedTabId: 'tab-1' };
      await list.evaluate(`localStorage.setItem(${JSON.stringify(DESK_KEY)}, ${JSON.stringify(JSON.stringify(alone))})`);
      await list.reload();
      await list.waitFor('the list', `!!document.querySelector('[data-testid="task-show-t1"]')`);
      await list.evaluate(`document.querySelector('[data-testid="task-show-t1"]').click()`);
      await list.frames();
      await list.frames();
      const drawnWith = await list.evaluate(`(() => { const i = document.body.appendChild(document.createElement('i')); i.style.color = 'var(--dotab-link-${slot})'; const tone = getComputedStyle(i).color; i.remove(); return { tone, tabs: dt.all('.dotab-tab-strip__tab').map((t) => { const dot = t.querySelector('.dotab-link-badge'); return [t.dataset.linkSlot, t.className.split('--').at(-1), (dot ? getComputedStyle(dot).backgroundColor : getComputedStyle(t).boxShadow).includes(tone)]; }) }; })()`);
      const kept = (await stored(list)).linkGroups.map((group) => [group.id, group.name, group.paletteIndex]);
      besides[name] = { slot, drawnWith, kept };
      quiet(list, `settings.beside-${name}`);
      await list.close();
    }
    rec.check('settings.beside', "a link made beside a list has the list's name and the last free tint of the settings' palette, on both tabs, under either sign",
      Object.entries(besides).every(([name, { slot, drawnWith, kept }]) => same(kept, [['beside-1', 'Tasks', Number(slot)]]) && same(drawnWith.tabs, Array(2).fill([slot, name === 'plum' ? 'dotted' : 'linked', true]))), besides);
    const unnamed = await open('/vanilla.html?settings=plum&locale=ko');
    await unnamed.evaluate(`(plainDemo.desk.actions.openTab({ typeId: 'counter' }), true)`);
    await unnamed.frames();
    const lister = (await windows(unnamed))[0].tabs[0];
    await unnamed.evaluate(`(plainDemo.tabs[${JSON.stringify(lister)}].openListItem({ typeId: 'counter', state: { kind: 'counter', count: 5 }, shared: () => ({ count: 5 }) }), true)`);
    await unnamed.frames();
    const links = await unnamed.evaluate(`dt.windows().map((w) => dt.link(w.tabs[0]))`);
    rec.check('settings.beside-unnamed', "one made without a list's name takes the settings' first free name, in the interface's language, and its colour",
      same(links, [{ slot: 0, name: '빨강' }, { slot: 0, name: '빨강' }]), links);
    quiet(unnamed, 'settings.beside-unnamed');
    await unnamed.close();

    // The one button of a collapsed desk, for a tab in the group of a place past the end of each palette.
    const small = {};
    for (const [name, slots] of [['plum', ['0', '1']], ['harbour', ['2', '1']]]) {
      const compact = await chrome.newPage({ width: 420, height: 700 });
      await compact.navigate(`${demo.base}/vanilla.html?settings=${name}`);
      const tabs = ['tab-1', 'tab-2'].map((id, count) => ({ id, typeId: 'counter', title: id, state: { kind: 'counter', count } }));
      const kept = { version: 1, tree: { type: 'leaf', id: 'win-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-1' }, tabs, focusedTabId: 'tab-1', linkGroups: [['lg-1', 'One', 6, 'tab-1'], ['lg-2', 'Two', 1, 'tab-2']].map(([id, title, paletteIndex, member]) => ({ id, name: title, paletteIndex, scope: null, members: [member], shared: { count: 0 } })) };
      await compact.evaluate(`localStorage.setItem('dotab.demo.plain.v1', ${JSON.stringify(JSON.stringify(kept))})`);
      await compact.reload();
      await compact.evaluate(`document.querySelector('.dotab-link-control__button').click()`);
      await compact.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="link"]')`);
      const marks = await compact.evaluate(`(() => { const of = (b) => [b.className.split('--')[1], getComputedStyle(b).backgroundColor]; const tone = (slot) => { const i = document.body.appendChild(document.createElement('i')); i.style.color = 'var(--dotab-link-' + slot + ')'; const seen = getComputedStyle(i).color; i.remove(); return seen; }; return { button: of(document.querySelector('.dotab-link-control__button .dotab-link-badge')), menu: dt.all('.dotab-menu[data-menu="link"] .dotab-link-badge').map(of), strip: dt.all('.dotab-tab-strip__tab').map((t) => t.dataset.linkSlot), tones: ${JSON.stringify(slots)}.map(tone) }; })()`);
      small[name] = { marks, slots };
      quiet(compact, `settings.compact-${name}`);
      await compact.close();
    }
    rec.check('settings.compact', "the button of a collapsed desk and the marks of its menu follow the palette under either sign, as the tabs do, a place past its end counted round",
      Object.values(small).every(({ marks, slots }) => same(marks.strip, slots) && same(marks.button, [slots[0], marks.tones[0]]) && same(marks.menu.slice(1), slots.map((slot, at) => [slot, marks.tones[at]])) && marks.menu[0][0] === 'none'), small);

    // A name shared with the label set's own is told when that language comes, once, and nothing told before is told again.
    const shared = await open('/?settings=shared');
    const language = async (value) => { await shared.evaluate(`dt.setValue([...document.querySelectorAll('.dotab-topbar select')].find((s) => [...s.options].some((o) => o.value === 'ko')), '${value}')`); await shared.frames(); return shared.problems.length; };
    const heard = [shared.problems.length, await language('ko'), await language('en'), await language('ko')];
    rec.check('settings.shared-name', "a name an entry shares with the label set's own is told with that language, once", same(heard, [1, 2, 2, 2]) && shared.problems[0].includes('sign') && shared.problems[1].includes('보라') && !shared.problems[1].includes('sign'), shared.problems);
    await shared.close();

    // The page with no React of its own hands over the parsed object.
    const plain = await open('/vanilla.html?settings=plum&locale=ko');
    await plain.evaluate(`(plainDemo.desk.actions.openTab({ typeId: 'counter' }), true)`);
    await plain.frames();
    await plain.evaluate(`dt.setValue(document.querySelector('.dotab-window__link select'), '+new')`);
    await plain.frames();
    const plainLook = () => plain.evaluate(`({ style: document.documentElement.getAttribute('style'), accent: getComputedStyle(document.querySelector('.dotab-brand__mark')).backgroundColor })`);
    const worn = await plain.evaluate(`(() => { const id = dt.windows()[0].tabs[0]; return { link: dt.link(id), dots: dt.all('.dotab-tab-strip .dotab-link-badge').length }; })()`);
    const drawn = await plainLook();
    await plain.evaluate(`(plainDemo.desk.unmount(), true)`);
    await plain.frames();
    const gone = await plainLook();
    rec.check('settings.plain', "mounted without React the desk takes the same object and names a group in the language it is told, the page's own top bar is drawn with it, and the desk taken out takes it away",
      same(worn, { link: { slot: 0, name: '빨강' }, dots: 1 }) && drawn.accent !== gone.accent && gone.style === null && gone.accent === 'rgb(79, 209, 197)', { worn, drawn, gone });
    quiet(plain, 'settings.plain');
    await plain.close();
  },

  /* ── The link control outside the headings ─────────────────────────────────────────────── */
  async outside() {
    const PLAIN = 'dotab.demo.plain.v1';
    const leaf = (id, tabIds) => ({ type: 'leaf', id, tabIds, activeTabId: tabIds[0] });
    const desk = async (size, query) => {
      const page = await chrome.newPage(size);
      await page.navigate(`${demo.base}/vanilla.html${query}`);
      const tabs = ['Alpha', 'Beta', 'Gamma'].map((title, at) => ({ id: `tab-${at + 1}`, typeId: 'counter', title, state: { kind: 'counter', count: at } }));
      const tree = { type: 'split', id: 'held-1', direction: 'row', ratio: 0.5, first: leaf('win-1', ['tab-1', 'tab-2']), second: leaf('win-2', ['tab-3', 'tab-4']) };
      const linkGroups = [{ id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: null, members: ['tab-1', 'tab-3'], shared: { count: 0 } }, { id: 'lg-2', name: 'Counts', paletteIndex: 1, scope: null, members: ['tab-2'], shared: { count: 0 } }];
      await page.evaluate(`localStorage.setItem('${PLAIN}', ${JSON.stringify(JSON.stringify({ version: 1, tree, tabs: [...tabs, { id: 'tab-4', typeId: 'about', title: 'About', state: null }], linkGroups, focusedTabId: 'tab-1' }))})`);
      await page.reload();
      return page;
    };
    const groups = async (page) => (await page.evaluate(`dt.stored('${PLAIN}')`)).linkGroups.map((group) => [group.name, group.members]);
    const page = await desk({ width: 1300, height: 800 }, '?outside=link');
    const place = '#link-place', shown = () => page.evaluate(`(() => { const s = document.querySelector('${place} select'); return [s.selectedOptions[0].textContent, s.disabled, s.title]; })()`);
    const first = await shown();
    await page.evaluate(`dt.tab('tab-2').querySelector('.dotab-tab-strip__select').click()`);
    await page.frames();
    const second = await shown();
    await page.evaluate(`dt.tab('tab-4').querySelector('.dotab-tab-strip__select').click()`);
    await page.frames();
    const none = await shown();
    rec.check('outside.once', 'the link control stands once, where the page wants it, for the tab in front of the window with the focus, and in no heading; for a tab that has none it does nothing and says why',
      await page.evaluate(`document.querySelectorAll('.dotab-window .dotab-link-control, .dotab-window__link').length`) === 0 && first[0] === 'Amber' && second[0] === 'Counts' && same(none, ['No link group', true, 'The tab in front cannot be linked']), { first, second, none });
    await page.evaluate(`dt.tab('tab-2').querySelector('.dotab-tab-strip__select').click()`);
    await page.frames();
    await page.evaluate(`dt.setValue(document.querySelector('${place} select'), 'g:lg-1')`);
    await page.frames();
    rec.check('outside.joins', 'a choice there is that tab\'s', same(await groups(page), [['Amber', ['tab-1', 'tab-3', 'tab-2']]]), await groups(page));
    quiet(page, 'outside');
    await page.close();

    for (const touch of [false, true]) {
      const id = touch ? 'touch' : 'mouse', small = await desk({ width: 320, height: 640, touch }, '?outside=dot&narrow=divide'), dot = `document.querySelector('${place} .dotab-link-control__dot')`;
      const at = await small.evaluate(`dt.box(${dot})`), hit = async (by) => small.evaluate(`document.elementFromPoint(${at.x + at.w / 2}, ${at.y - 0} + ${by})?.closest('.dotab-link-control__dot') !== null`);
      rec.check(`outside.dot-${id}`, `as a dot it is named by the tab and its group, and offers ${touch ? 'a finger 40' : 'the pointer 24 by 32'} pixels`,
        await small.accessibleName(dot) === 'Alpha, Link group: Amber' && at.w === 24 && at.h === 32 && await hit(-3) === touch && await small.evaluate(`document.querySelector('${place} select').getClientRects().length`) === 0, at);
      if (touch) await small.tap(at.x + at.w / 2, at.y + at.h / 2);
      else {
        await small.evaluate(`${dot}.focus()`);
        await small.press('Enter');
      }
      await small.waitFor('the menu', `!!document.querySelector('.dotab-link-panel')`);
      await small.frames();
      const panel = await small.evaluate(`(() => { const r = document.querySelector('.dotab-link-panel').getBoundingClientRect(); return { inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, on: document.elementFromPoint(r.left + r.width / 2, r.bottom - 6)?.closest('.dotab-link-panel') !== null, entries: dt.all('.dotab-link-panel .dotab-menu__item').map((e) => [e.textContent, e.getAttribute('aria-checked')]), focus: document.activeElement.textContent }; })()`);
      rec.check(`outside.panel-${id}`, 'pressed, it opens the groups inside the page and over everything, the keyboard on the one in force',
        panel.inside && panel.on && panel.focus === 'Amber' && same(panel.entries, [['No link group', 'false'], ['Amber', 'true'], ['Counts', 'false'], ['New group', null]]), panel);
      const walked = [];
      for (const key of ['ArrowDown', 'ArrowDown', 'End', 'ArrowDown', 'ArrowUp', 'Home']) {
        await small.press(key);
        walked.push(await small.evaluate(`document.activeElement.textContent || document.activeElement.getAttribute('aria-label')`));
      }
      rec.check(`outside.keys-${id}`, 'the arrows go round the entries and the pen, Home and End to the ends', same(walked, ['Rename Amber', 'Counts', 'New group', 'No link group', 'New group', 'No link group']), walked);
      await small.evaluate(`document.querySelector('.dotab-link-panel .dotab-link-control__pen').click()`);
      await small.frames();
      await small.type('Stock');
      await small.press('Enter');
      await small.frames();
      const renamed = { groups: await groups(small), onPen: await small.evaluate(`document.activeElement.className`) };
      await small.press('Escape');
      await small.frames();
      rec.check(`outside.rename-${id}`, 'the pen turns the line into a field, Enter keeps the name and goes back to the pen, Escape closes and goes back to the dot',
        renamed.groups[0][0] === 'Stock' && renamed.onPen === 'dotab-link-control__pen' && await small.evaluate(`document.activeElement === ${dot} && document.querySelector('.dotab-link-panel') === null`), renamed);
      await small.press('Enter');
      await small.waitFor('the menu', `!!document.querySelector('.dotab-link-panel')`);
      await small.frames();
      await small.press('Home');
      await small.press('Enter');
      await small.frames();
      rec.check(`outside.leaves-${id}`, 'and an entry chosen by Enter is the tab\'s', same((await groups(small)).map(([, members]) => members), [['tab-3'], ['tab-2']]) && await small.accessibleName(dot) === 'Alpha, No link group', await groups(small));
      quiet(small, `outside.${id}`);
      await small.close();
    }

    /* The field left by a press on the panel itself: the keyboard stays in the menu. */
    const held = await desk({ width: 700, height: 640 }, '?outside=dot'), dotOf = `document.querySelector('#link-place .dotab-link-control__dot')`;
    const openPanel = async (page) => {
      await page.evaluate(`${dotOf}.focus()`);
      await page.press('Enter');
      await page.waitFor('the menu', `!!document.querySelector('.dotab-link-panel')`);
      await page.frames();
    };
    const openField = async (page) => {
      await page.evaluate(`document.querySelector('.dotab-link-panel .dotab-link-control__pen').click()`);
      await page.frames();
    };
    await openPanel(held);
    await openField(held);
    const badge = await held.evaluate(`dt.box(document.querySelector('.dotab-link-panel__current .dotab-link-badge'))`);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await held.mouse(type, badge.x + badge.w / 2, badge.y + badge.h / 2);
    await held.frames();
    const inside = await held.evaluate(`[document.querySelector('.dotab-link-panel .dotab-link-control__rename') === null, document.querySelector('.dotab-link-panel')?.contains(document.activeElement)]`);
    await held.press('Escape');
    await held.frames();
    rec.check('outside.keeps-keyboard', 'the field left by a press on the menu itself leaves the keyboard in the menu, and Escape closes it', same(inside, [true, true]) && await held.evaluate(`document.querySelector('.dotab-link-panel') === null && document.activeElement === ${dotOf}`), inside);
    quiet(held, 'outside.held');
    await held.close();

    /* The element stays the page's: emptied, filled anew and taken away. */
    const swapped = await desk({ width: 1300, height: 800 }, '?outside=link');
    const whole = () => swapped.evaluate(`({ bar: document.querySelectorAll('#link-place select').length, headings: document.querySelectorAll('.dotab-window__link select').length, windows: dt.windows().length, button: document.querySelectorAll('#refresh [data-testid="dotab-refresh-tabs"]').length })`);
    const states = [await whole()];
    for (const what of [`document.querySelector('#link-place').innerHTML = '', document.querySelector('#refresh').innerHTML = '<b>new</b>'`, `window.taken = document.querySelector('#link-place'), taken.remove()`, `document.querySelector('.dotab-topbar').append(taken)`]) {
      await swapped.evaluate(`void (${what})`);
      await swapped.frames();
      await swapped.evaluate(`dt.tab('tab-2').querySelector('.dotab-tab-strip__select').click()`);
      await swapped.frames();
      await swapped.evaluate(`dt.tab('tab-4').querySelector('.dotab-tab-strip__select').click()`);
      await swapped.evaluate(`dt.tab('tab-1').querySelector('.dotab-tab-strip__select').click()`);
      await swapped.frames();
      states.push(await whole());
    }
    const placed = { bar: 1, headings: 0, windows: 2, button: 1 };
    rec.check('outside.swapped', 'the page may empty its element and take it away: the control comes back into it, and stands in the headings while it is gone', same(states, [placed, placed, { bar: 0, headings: 1, windows: 2, button: 1 }, placed]), states);
    quiet(swapped, 'outside.swapped');
    await swapped.close();

    /* The menu closed by a press beside it while its field holds a new name. */
    const beside = await desk({ width: 700, height: 640 }, '?outside=dot');
    await openPanel(beside);
    await openField(beside);
    await beside.type('Kept');
    for (const type of ['mousePressed', 'mouseReleased']) await beside.mouse(type, 350, 600);
    await beside.frames();
    rec.check('outside.keeps-name', 'a press beside the menu closes it and keeps the name typed in it', (await groups(beside))[0][0] === 'Kept' && await beside.evaluate(`document.querySelector('.dotab-link-panel') === null`), await groups(beside));
    quiet(beside, 'outside.beside');
    await beside.close();

    /* A name written with an input method (Hangul): its keys are its own. */
    const hangul = await desk({ width: 700, height: 640 }, '?outside=dot'), field = `document.querySelector('.dotab-link-panel .dotab-link-control__rename')`;
    await openPanel(hangul);
    await openField(hangul);
    await hangul.evaluate(`void (window.__composing = [], document.addEventListener('keydown', (event) => __composing.push(event.isComposing), true))`);
    const during = [];
    for (const key of ['Escape', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Enter']) {
      await hangul.compose('재고');
      await hangul.press(key);
      await hangul.frames();
      during.push(await hangul.evaluate(`[${field}?.value, document.activeElement === ${field}]`));
    }
    const composing = await hangul.evaluate('__composing');
    await hangul.type('재고');
    await hangul.press('Enter', { composed: true });
    await hangul.frames();
    const after = await hangul.evaluate(`${field}?.value`);
    await hangul.press('Enter');
    await hangul.frames();
    rec.check('outside.composition', 'while a syllable is composed no key closes the field or the menu, nor does the Enter that ends it; the next Enter keeps the name',
      composing.length === 6 && composing.every(Boolean) && during.every((seen) => same(seen, ['재고', true])) && after === '재고' && (await groups(hangul))[0][0] === '재고', { composing, during, after, groups: await groups(hangul) });
    quiet(hangul, 'outside.hangul');
    await hangul.close();

    /* What else the dot's menu does: the keys that open it, a letter, a long name, another tab in front. */
    const more = await desk({ width: 700, height: 640 }, '?outside=dot'), panelOf = `document.querySelector('.dotab-link-panel')`;
    const opened = [];
    for (const key of ['ArrowDown', 'ArrowUp']) {
      await more.evaluate(`${dotOf}.focus()`);
      await more.press(key);
      await more.frames();
      opened.push(await more.evaluate(`document.activeElement.textContent`));
      if (key === 'ArrowDown') await more.press('Escape');
      await more.frames();
    }
    const letters = [];
    for (const key of ['c', 'n', 'N', 'z']) {
      await more.press(key);
      letters.push(await more.evaluate(`document.activeElement.textContent`));
    }
    rec.check('outside.opens-by-arrow', 'Down and Up open the menu, and a letter goes to the next entry that begins with it', same(opened, ['Amber', 'Amber']) && same(letters, ['Counts', 'New group', 'No link group', 'No link group']), { opened, letters });
    await openField(more);
    const roles = [await more.evaluate(`[${panelOf}.getAttribute('role'), dt.all('.dotab-link-panel [role]').length]`)];
    await more.type('Long '.repeat(100));
    await more.press('Enter');
    await more.frames();
    roles.push(await more.evaluate(`${panelOf}.getAttribute('role')`));
    rec.check('outside.role', 'it is a menu but while it holds the field, a group then', same(roles, [['group', 1], 'menu']) || same(roles, [['group', 0], 'menu']), roles);
    const long = await more.evaluate(`({ panel: dt.box(${panelOf}), pen: dt.box(${panelOf}.querySelector('.dotab-link-control__pen')), wide: ${panelOf}.scrollWidth - ${panelOf}.clientWidth })`);
    rec.check('outside.long-name', 'a name of five hundred letters is cut, its pen stays in the menu, and the menu in the window', long.panel.x >= 0 && long.panel.x + long.panel.w <= 700 && long.pen.x + long.pen.w <= long.panel.x + long.panel.w && long.wide <= 0, long);
    const closes = [];
    for (const tab of ['tab-2', 'tab-4']) {
      if (await more.evaluate(`${panelOf} === null`)) await openPanel(more);
      await more.evaluate(`plainDemo.desk.actions.focusTab('${tab}')`);
      await more.frames();
      closes.push(await more.evaluate(`${panelOf} === null`));
    }
    rec.check('outside.other-tab', 'the menu closes as another tab comes in front, one that cannot be linked too', same(closes, [true, true]), closes);
    quiet(more, 'outside.more');
    await more.close();

    /* Under a finger the dot takes nothing from what stands beside it, and the menu's pen is a finger's. */
    const finger = await desk({ width: 700, height: 640, touch: true }, '?outside=dot');
    // How far from the dot's edges a press finds it, pixel by pixel from its own left edge.
    const reach = await finger.evaluate(`(() => { const b = ${dotOf}.getBoundingClientRect(), found = []; for (let by = -10; by < b.width + 10; by += 1) if (document.elementFromPoint(b.left + by, b.top + 16)?.closest('.dotab-link-control__dot')) found.push(by); return [found[0], found.at(-1)]; })()`);
    await openPanel(finger);
    const penSize = await finger.evaluate(`(({ w, h }) => [w, h])(dt.box(${panelOf}.querySelector('.dotab-link-control__pen')))`);
    rec.check('outside.finger', 'a finger reaches 3 pixels beside the dot and no further, and the pen in its menu is 40 by 40', same(reach, [-3, 26]) && same(penSize, [40, 40]), { reach, penSize });
    await finger.close();

    /* What the menu refuses and what closes it; a group changed elsewhere while its name is being typed. */
    const guard = await desk({ width: 700, height: 640 }, '?outside=dot');
    const act = async (what) => { await guard.evaluate(`void plainDemo.desk.actions.${what}`); await guard.frames(); };
    const shutBy = {};
    await openPanel(guard);
    await guard.viewport(720, 640);
    await guard.frames();
    shutBy.resize = await guard.evaluate(`[${panelOf} === null, document.activeElement === ${dotOf}]`);
    await openPanel(guard);
    for (const type of ['mousePressed', 'mouseReleased']) await guard.mouse(type, 200, 600);
    await guard.frames();
    shutBy.press = await guard.evaluate(`${panelOf} === null`);
    rec.check('outside.closes', 'the menu closes as the window changes its size, the keyboard back on the dot, and at a press beside it', same(shutBy, { resize: [true, true], press: true }), shutBy);
    await openPanel(guard);
    await openField(guard);
    await act(`renameLinkGroup('lg-1', 'Elsewhere')`);
    await guard.evaluate(`document.activeElement.blur()`);
    await guard.frames();
    const untouched = (await groups(guard))[0][0];
    await openField(guard);
    await guard.type('Mine');
    await act(`setTabLinkGroup('tab-1', 'lg-2')`);
    const moved = { field: await guard.evaluate(`${field} === null`), role: await guard.evaluate(`${panelOf}?.getAttribute('role')`), focus: await guard.evaluate(`${panelOf}?.contains(document.activeElement)`) };
    await act(`setTabLinkGroup('tab-1', 'lg-1')`);
    moved.back = await guard.evaluate(`${field} === null`);
    rec.check('outside.changed-elsewhere', 'a name given to the group elsewhere stays when the field is left untouched; a tab taken to another group closes the field, for good, and leaves the keyboard in the menu',
      untouched === 'Elsewhere' && same(moved, { field: true, role: 'menu', focus: true, back: true }), { untouched, moved });
    await guard.press('Escape');
    await act(`focusTab('tab-4')`);
    const refused = [];
    for (const key of ['Enter', 'ArrowDown']) {
      await guard.evaluate(`${dotOf}.focus()`);
      await guard.press(key);
      await guard.frames();
      refused.push(await guard.evaluate(`${panelOf} === null`));
    }
    rec.check('outside.refuses', 'for a tab that cannot be linked the dot opens nothing', same(refused, [true, true]), refused);

    /* Taken down and mounted again into the same elements. */
    await guard.evaluate(`void plainDemo.desk.unmount()`);
    // Whatever the page does with them now, nothing of dotab comes back into them.
    await guard.evaluate(`void (document.querySelector('#link-place').append('x'), document.querySelector('#link-place').replaceChildren(), document.querySelector('#refresh').replaceChildren())`);
    await guard.frames();
    const gone = await guard.evaluate(`[document.querySelector('#link-place').childNodes.length, document.querySelector('#refresh').childNodes.length]`);
    await guard.evaluate(`void (plainDemo.desk = plainDemo.mountAgain())`);
    await guard.frames();
    const again = await guard.evaluate(`[dt.all('#link-place .dotab-link-control__dot').length, dt.all('#refresh [data-testid="dotab-refresh-tabs"]').length, dt.windows().length]`);
    rec.check('outside.mounted-again', 'the desk taken down leaves the page its elements empty, and mounted again draws each part once', same([gone, again], [[0, 0], [1, 1, 1]]), { gone, again });
    quiet(guard, 'outside.guard');
    await guard.close();

    /* A phone's keyboard makes the page, or what is seen of it, lower while a name is typed. */
    const phone = await desk({ width: 360, height: 640, touch: true }, '?outside=dot&narrow=divide');
    await openPanel(phone);
    await openField(phone);
    await phone.type('Typed');
    const lower = {};
    const stands = () => phone.evaluate(`(() => { const p = ${panelOf}; if (p === null || ${field} === null) return null; const r = p.getBoundingClientRect(); return { value: ${field}.value, focus: document.activeElement === ${field}, bottom: r.bottom, right: r.right }; })()`);
    await phone.viewport(330, 140);
    await phone.frames();
    lower.page = await stands();
    await phone.viewport(360, 640);
    await phone.frames();
    // The browsers that lay the keyboard over the page tell the visual viewport alone.
    await phone.evaluate(`void (Object.defineProperty(visualViewport, 'height', { configurable: true, value: 120 }), visualViewport.dispatchEvent(new Event('resize')))`);
    await phone.frames();
    lower.seen = await stands();
    await phone.press('Enter');
    await phone.frames();
    rec.check('outside.keyboard-of-a-phone', 'the page made lower while a name is typed keeps the menu and its field, inside what is seen, and the name',
      [[lower.page, 140, 330], [lower.seen, 120, 360]].every(([seen, high, wide]) => seen !== null && seen.value === 'Typed' && seen.focus && seen.bottom <= high && seen.right <= wide) && (await groups(phone))[0][0] === 'Typed', lower);
    quiet(phone, 'outside.phone');
    await phone.close();

    /* Emptied, or taken away, while a name is typed: the name is kept and the field closed. */
    const taken = await desk({ width: 1300, height: 800 }, '?outside=link');
    const kept = [];
    for (const [name, what] of [['Emptied', `document.querySelector('#link-place').innerHTML = ''`], ['Taken', `window.place = document.querySelector('#link-place'), place.remove()`]]) {
      await taken.evaluate(`document.querySelector('#link-place .dotab-link-control__pen').click()`);
      await taken.frames();
      await taken.type(name);
      await taken.evaluate(`void (${what})`);
      await taken.frames();
      kept.push([(await groups(taken))[0][0], await taken.evaluate(`document.querySelectorAll('.dotab-link-control__rename').length`)]);
    }
    rec.check('outside.taken-while-typing', 'the element emptied or taken away while a name is typed: the name is kept and the field closed', same(kept, [['Emptied', 0], ['Taken', 0]]), kept);

    /* An element inside a shadow root, taken out of it and put back. */
    await taken.evaluate(`void (plainDemo.desk.unmount(), window.shade = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }), window.inner = shade.appendChild(document.createElement('div')), plainDemo.mountAgain({ link: inner }))`);
    const shaded = [];
    for (const what of ['0', 'inner.remove()', 'shade.append(inner)']) {
      await taken.evaluate(`void (${what})`);
      await taken.frames();
      shaded.push(await taken.evaluate(`[inner.querySelectorAll('select').length, document.querySelectorAll('.dotab-window__link select').length > 0]`));
    }
    rec.check('outside.shadow', 'an element in a shadow root taken out of it gives the headings their control back, until it returns', same(shaded, [[1, false], [0, true], [1, false]]), shaded);
    quiet(taken, 'outside.taken');
    await taken.close();
  },

  /* ── The address of a tab ──────────────────────────────────────────────────────────────── */
  async address() {
    const PLAIN = 'dotab.demo.plain.v1';
    const secure = demo.base, plain = demo.base.replace('127.0.0.1', 'plain.test');
    const leaf = (id, tabIds) => ({ type: 'leaf', id, tabIds, activeTabId: tabIds[0] });
    const counters = (names) => names.map((title, at) => ({ id: `tab-${at + 1}`, typeId: 'counter', title, state: { kind: 'counter', count: at } }));
    /** The plain desk: Alpha and Beta in one window, Gamma and the page about it in another. */
    const desk = async (size, { base = secure, query = '?address=on&narrow=divide', names = ['Alpha', 'Beta', 'Gamma'] } = {}) => {
      const page = await chrome.newPage(size);
      if (base === secure) await page.allowClipboard(secure);
      await page.navigate(`${base}/vanilla.html${query}`);
      const tree = { type: 'split', id: 'held-1', direction: 'row', ratio: 0.5, first: leaf('win-1', ['tab-1', 'tab-2']), second: leaf('win-2', ['tab-3', 'tab-4']) };
      const tabs = [...counters(names), ...(names.length < 4 ? [{ id: 'tab-4', typeId: 'about', title: null, state: null }] : [])];
      await page.evaluate(`localStorage.setItem('${PLAIN}', ${JSON.stringify(JSON.stringify({ version: 1, tree, tabs, linkGroups: [], focusedTabId: 'tab-1' }))})`);
      await page.reload();
      // What the old way copies is read off the selection the copy command is given.
      await page.evaluate(`window.commanded = [], document.addEventListener('copy', () => { const f = document.activeElement; window.commanded.push(f.value?.slice(f.selectionStart, f.selectionEnd) ?? String(getSelection())); })`);
      return page;
    };
    const copyOf = (tabId) => `dt.tab(${JSON.stringify(tabId)}).querySelector('.dotab-tab-strip__copy')`;
    const inView = (page) => page.evaluate(`dt.all('.dotab-tab-strip__copy').filter((b) => b.getClientRects().length > 0).map((b) => b.closest('[role="tab"]').dataset.tabId)`);
    // The button takes no press in the half second after it came to stand where it is (`address.double`).
    const middle = async (page, expression) => {
      if (expression.includes('__copy')) await sleep(600);
      return page.evaluate(`(() => { const r = ${expression}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    };
    const click = async (page, expression, button = 'left') => {
      const [x, y] = await middle(page, expression);
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.mouse(type, x, y, button === 'middle' ? 4 : 1, button);
      await page.frames();
    };
    const said = (page) => page.evaluate(`document.querySelector('.dotab-desk__said').textContent`);
    const clipboard = (page) => page.evaluate('navigator.clipboard.readText()');

    const page = await desk({ width: 1300, height: 800 });
    rec.check('address.where', 'every tab with an address has the button, in front or behind', same(await inView(page), ['tab-1', 'tab-2', 'tab-3']), await inView(page));
    const boxes = await page.evaluate(`(() => { const tab = dt.tab('tab-1'), of = (s) => dt.box(tab.querySelector(s)); return { name: of('.dotab-tab-strip__select'), copy: of('.dotab-tab-strip__copy'), close: of('.dotab-tab-strip__close'), strip: dt.box(tab.parentElement) }; })()`);
    rec.check('address.size', 'it stands between the name and the close mark, as high as the strip and over neither',
      near(boxes.copy.w, 15.25, 0.5) && near(boxes.close.w, 15, 0.5) && boxes.copy.h === boxes.strip.h && boxes.strip.h === 27 && near(boxes.name.x + boxes.name.w, boxes.copy.x) && near(boxes.copy.x + boxes.copy.w, boxes.close.x), boxes);
    rec.check('address.names', 'it is called after its tab, whose own name stays its own',
      await page.accessibleName(copyOf('tab-1')) === 'Copy the address of Alpha' && await page.accessibleName(`dt.tab('tab-1')`) === 'Alpha', [await page.accessibleName(copyOf('tab-1')), await page.accessibleName(`dt.tab('tab-1')`)]);
    await page.evaluate(`window.heard = [], new MutationObserver(() => heard.push(document.querySelector('.dotab-desk__said').textContent)).observe(document.querySelector('.dotab-desk__said'), { childList: true, characterData: true, subtree: true })`);
    await click(page, copyOf('tab-3'));
    await page.waitFor('the copy', `${copyOf('tab-3')}.classList.contains('dotab-tab-strip__copy--done')`);
    rec.check('address.copies', 'a click copies the address of that tab, says so on the button and to a screen reader, and shows no note',
      await clipboard(page) === `${secure}/counter/tab-3?count=2` && await said(page) === 'Address copied' && await page.evaluate(`document.querySelector('.dotab-note') === null`), [await clipboard(page), await said(page)]);
    // The desk is drawn anew meanwhile: a tab's state changes, and a window's size.
    for (let again = 0; again < 3; again += 1) {
      await page.evaluate(`dt.body('tab-3').querySelector('[data-role="add"]').click()`);
      await page.frames();
    }
    await page.waitFor('the end of it', `!document.querySelector('.dotab-tab-strip__copy--done')`);
    rec.check('address.once', 'a screen reader is told once, however often the desk is drawn meanwhile', same(await page.evaluate('heard'), ['Address copied', '']), await page.evaluate('heard'));
    rec.check('address.moment', 'for a moment alone', await said(page) === '', await said(page));
    // On a tab behind, in the window without the focus after it: that tab's address, and nothing comes forward.
    const stood = await page.evaluate('dt.windows().map((w) => [w.active, w.focused])');
    await click(page, copyOf('tab-2'));
    await page.waitFor('the copy', `${copyOf('tab-2')}.classList.contains('dotab-tab-strip__copy--done')`);
    rec.check('address.behind-press', 'a press on the button of a tab behind copies that tab\'s, ticks it alone and brings nothing forward',
      await clipboard(page) === `${secure}/counter/tab-2?count=1` && same(await page.evaluate('dt.windows().map((w) => [w.active, w.focused])'), stood) && await page.evaluate(`dt.all('.dotab-tab-strip__copy--done').length`) === 1, [stood, await clipboard(page)]);
    await page.evaluate(`dt.body('tab-1').querySelector('[data-role="add"]').click()`);
    await page.frames();
    await page.evaluate(`dt.tab('tab-1').focus()`);
    await page.press('Tab');
    const stop = await page.evaluate(`document.activeElement === ${copyOf('tab-1')}`);
    await page.press('Enter');
    await page.waitFor('the copy', `${copyOf('tab-1')}.classList.contains('dotab-tab-strip__copy--done')`);
    rec.check('address.keyboard', 'Tab goes from the tab to its button, Enter copies the address as it is now, and the keyboard stays',
      stop && await clipboard(page) === `${secure}/counter/tab-1?count=1` && await page.evaluate(`document.activeElement === ${copyOf('tab-1')}`), [stop, await clipboard(page)]);
    await page.press('ArrowRight');
    rec.check('address.arrows', 'and an arrow goes on along the strip', await page.evaluate(`document.activeElement === dt.tab('tab-2')`));
    const stops = await page.evaluate(`dt.all('.dotab-window[data-window-id="win-1"] .dotab-tab-strip [tabindex="0"]').length`);
    await page.press('Tab');
    const onIts = await page.evaluate(`document.activeElement === ${copyOf('tab-2')}`);
    await page.press(' ');
    await page.waitFor('the copy', `${copyOf('tab-2')}.classList.contains('dotab-tab-strip__copy--done')`);
    await page.press('ArrowLeft');
    rec.check('address.keyboard-behind', 'of a tab behind too: the arrows alone go from tab to tab, Tab from the one they are on to its button, and the strip has these two stops, however many its tabs',
      stops === 2 && onIts && await page.evaluate(`document.activeElement === dt.tab('tab-1')`) && await page.evaluate(`dt.windows()[0].active`) === 'tab-1', { stops, onIts });
    await page.press('ArrowRight');
    await page.press('F10', { shift: true });
    await page.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="tab"]')`);
    await page.evaluate(`document.querySelector('[data-menu-item="copy-address"]').click()`);
    await page.waitFor('the copy', `${copyOf('tab-2')}.classList.contains('dotab-tab-strip__copy--done')`);
    rec.check('address.behind', 'the menu of a tab behind copies that tab\'s, and its button says so',
      await clipboard(page) === `${secure}/counter/tab-2?count=1` && await page.evaluate(`document.querySelector('.dotab-note') === null`) && await page.evaluate(`dt.windows()[0].active`) === 'tab-1', await clipboard(page));
    const drop = await page.evaluate(`dt.drag(${copyOf('tab-1')}, document.querySelector('.dotab-window[data-window-id="win-2"] .dotab-tab-strip'), 'centre')`).catch((error) => String(error));
    await page.frames();
    rec.check('address.drag', 'a drag begun on it moves the tab', (await windows(page))[1].tabs.includes('tab-1'), [drop, (await windows(page)).map((w) => w.tabs)]);
    const front = (await windows(page))[1].active;
    await click(page, copyOf(front), 'middle');
    await page.frames();
    rec.check('address.middle', 'and the middle button on it closes the tab', !(await windows(page)).some((w) => w.tabs.includes(front)), front);
    await page.evaluate(`dt.tab('tab-4').querySelector('.dotab-tab-strip__select').click()`);
    await page.frames();
    rec.check('address.none', 'a tab the program gives no address has no button and no entry', !(await inView(page)).includes('tab-4') && await page.evaluate(`${copyOf('tab-4')} === null`), await inView(page));
    await page.shot('address');
    quiet(page, 'address');
    await page.close();

    /* The old way: a page over plain HTTP has no Clipboard API at all. */
    const http = await desk({ width: 1300, height: 800, touch: true }, { base: plain });
    const context = await http.evaluate(`[isSecureContext, 'clipboard' in navigator]`);
    await http.tap(...await middle(http, copyOf('tab-1')));
    await http.waitFor('the copy', `${copyOf('tab-1')}.classList.contains('dotab-tab-strip__copy--done')`);
    rec.check('address.plain-http', 'over plain HTTP, where there is no clipboard API, a finger copies it too, and nothing is left on the page',
      same(context, [false, false]) && same(await http.evaluate('commanded'), [`${plain}/counter/tab-1?count=0`]) && await http.evaluate(`document.querySelector('body > textarea') === null`) && await said(http) === 'Address copied', { context, commanded: await http.evaluate('commanded') });
    const touch = await http.evaluate(`(() => { const b = ${copyOf('tab-1')}, r = b.getBoundingClientRect(), at = (x, y) => document.elementFromPoint(x, y); return { w: r.width, h: r.height, before: b.contains(at(r.x - 1.5, r.y + 14)), after: b.contains(at(r.right + 1.5, r.y + 14)), under: b.contains(at(r.x + 12, r.bottom + 1)) }; })()`);
    rec.check('address.touch', 'under a finger it is as high as the strip and takes no tap beside or under it', near(touch.w, 16.25, 0.5) && same({ ...touch, w: 0 }, { w: 0, h: 29, before: false, after: false, under: false }), touch);
    /* Both ways refused: the address is shown, selected. */
    await http.evaluate(`document.execCommand = () => false`);
    await http.waitFor('the end of it', `!document.querySelector('.dotab-tab-strip__copy--done')`);
    await http.tap(...await middle(http, copyOf('tab-1')));
    await http.waitFor('the note', `!!document.querySelector('.dotab-note input')`);
    await http.frames();
    const refused = await http.evaluate(`(() => { const f = document.querySelector('.dotab-note input'), n = dt.box(document.querySelector('.dotab-note')); return { value: f.value, selected: f.value.slice(f.selectionStart, f.selectionEnd), focus: document.activeElement === f, name: f.getAttribute('aria-label'), inside: n.x >= 0 && n.x + n.w <= innerWidth, done: !!document.querySelector('.dotab-tab-strip__copy--done') }; })()`);
    const address = `${plain}/counter/tab-1?count=0`;
    rec.check('address.refused', 'where it cannot be copied the address is shown, selected, and the person is told',
      same(refused, { value: address, selected: address, focus: true, name: 'Address', inside: true, done: false }) && await said(http) === 'The address could not be copied. Copy it here:', refused);
    // Pressed elsewhere it goes as well, and the press does what it does there.
    await http.tap(...await middle(http, `dt.tab('tab-2').querySelector('.dotab-tab-strip__select')`));
    rec.check('address.elsewhere', 'a press elsewhere puts it away and is no less a press', await http.evaluate(`document.querySelector('.dotab-note') === null && dt.windows()[0].active === 'tab-2'`));
    await http.viewport(360, 740);
    await http.evaluate(`dt.tab('tab-2').focus()`);
    await http.press('F10', { shift: true });
    await http.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="tab"]')`);
    await http.tap(...await middle(http, `document.querySelector('[data-menu-item="copy-address"]')`));
    await http.waitFor('the note', `!!document.querySelector('.dotab-note input')`);
    await http.frames();
    const small = await http.evaluate(`(() => { const n = document.querySelector('.dotab-note').getBoundingClientRect(), f = document.querySelector('.dotab-note input').getBoundingClientRect(); return [n.left >= 0, n.right <= innerWidth, n.top >= 0, n.bottom <= innerHeight, f.left >= n.left, f.right <= n.right, document.documentElement.scrollWidth <= innerWidth]; })()`);
    rec.check('address.note-360', 'at 360 pixels the note and its address stand inside the page', small.every(Boolean), small);
    await http.press('Escape');
    await http.frames();
    rec.check('address.escape', 'Escape puts it away and gives the keyboard back to the tab', await http.evaluate(`document.querySelector('.dotab-note') === null && document.activeElement === dt.tab('tab-2')`));
    quiet(http, 'address.plain-http');
    await http.close();

    /* A clipboard API that refuses: the old way is tried after it. */
    const denied = await desk({ width: 1300, height: 800 });
    await denied.evaluate(`navigator.clipboard.writeText = () => Promise.reject(new Error('refused'))`);
    await click(denied, copyOf('tab-1'));
    await denied.waitFor('the copy', `${copyOf('tab-1')}.classList.contains('dotab-tab-strip__copy--done')`);
    rec.check('address.denied', 'where the clipboard API refuses the copy command is tried', same(await denied.evaluate('commanded'), [`${secure}/counter/tab-1?count=0`]));
    await denied.close();

    /* A narrow heading: the button while there is room for it with the glyphs, else the menu alone. */
    const LONG = ['Counting the third aisle', 'Counting the fourth aisle', 'Gamma'];
    const phone = await desk({ width: 360, height: 740, touch: true }, { names: LONG });
    const seen = [];
    for (const front of ['tab-1', 'tab-2']) {
      await phone.evaluate(`dt.tab('${front}').querySelector('.dotab-tab-strip__select').click()`);
      await phone.frames();
      seen.push([await phone.evaluate(`dt.tab('${front}').parentElement.classList.contains('dotab-tab-strip--names-alone')`), (await inView(phone)).includes(front)]);
    }
    rec.check('address.names-alone', 'a strip of names alone has no button, whichever tab is in front', same(seen, [[true, false], [true, false]]), seen);
    await phone.tap(...await middle(phone, `document.querySelector('.dotab-window[data-window-id="win-1"] .dotab-window__drag-handle')`));
    await phone.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="window"]')`);
    await phone.tap(...await middle(phone, `document.querySelector('[data-menu-item="copy-address"]')`));
    await phone.waitFor('the note', `!!document.querySelector('.dotab-note')`);
    rec.check('address.window-menu', 'its window\'s menu copies the address of the tab in front, and a note says so', await clipboard(phone) === `${secure}/counter/tab-2?count=1`, await clipboard(phone));
    await phone.viewport(1300, 800);
    await phone.evaluate(`${copyOf('tab-2')}.focus()`);
    await phone.viewport(360, 740);
    await phone.frames();
    rec.check('address.given-up', 'the keyboard on a button the strip gives up goes to its tab', await phone.evaluate(`document.activeElement === dt.tab('tab-2')`), await phone.evaluate('document.activeElement.className'));
    quiet(phone, 'address.phone');
    await phone.close();
    const roomy = await desk({ width: 485, height: 740, touch: true }, { names: ['A', 'B', 'C'] });
    rec.check('address.narrow', 'a narrow heading with room has it on every tab', same(await inView(roomy), ['tab-1', 'tab-2', 'tab-3']) && !await roomy.evaluate(`!!document.querySelector('.dotab-tab-strip--names-alone')`), await inView(roomy));
    const lefts = `dt.all('.dotab-window[data-window-id="win-1"] [role="tab"]').map((tab) => tab.getBoundingClientRect().left)`;
    const still = await roomy.evaluate(lefts);
    await roomy.tap(...await middle(roomy, `dt.tab('tab-2').querySelector('.dotab-tab-strip__select')`));
    rec.check('address.still', 'and a tap on the other tab moves neither tab', same(await inView(roomy), ['tab-1', 'tab-2', 'tab-3']) && same(await roomy.evaluate(lefts), still), [still, await roomy.evaluate(lefts)]);
    await roomy.close();
    // The button goes before the glyphs do, and costs none: at every width both strips decide the glyphs alike.
    const both = [await desk({ width: 600, height: 740, touch: true }), await desk({ width: 600, height: 740, touch: true }, { query: '?narrow=divide' })];
    const widths = [];
    for (let width = 600; width >= 240; width -= 12) {
      const row = [width];
      for (const each of both) {
        await each.viewport(width, 740);
        row.push(await each.evaluate(`dt.tab('tab-1').parentElement.classList.contains('dotab-tab-strip--names-alone')`));
      }
      widths.push([...row, (await inView(both[0])).includes('tab-1')]);
    }
    rec.check('address.costs-nothing', 'the button goes as a narrow strip loses its room, before the glyphs, which go at the width they went without it',
      widths.every(([, with_, without, shown]) => with_ === without && !(shown && with_)) && widths[0][3] && widths.some(([, alone, , shown]) => !alone && !shown) && widths.at(-1)[1], widths);
    for (const each of both) await each.close();

    // A page loaded with a tab in the middle of a full strip in front.
    const scrolled = [];
    for (const query of ['?address=on&narrow=divide', '?narrow=divide']) {
      const each = await desk({ width: 360, height: 740, touch: true }, { query, names: ['Stocktake of the third aisle', 'Receiving and inspection', 'Inbox', 'Outbox', 'Count'] });
      await each.evaluate(`(() => { const s = dt.stored('${PLAIN}'); s.tree = { type: 'leaf', id: 'win-1', tabIds: s.tabs.map((t) => t.id), activeTabId: 'tab-3' }; s.focusedTabId = 'tab-3'; localStorage.setItem('${PLAIN}', JSON.stringify(s)); })()`);
      await each.reload();
      scrolled.push(await each.evaluate(`document.querySelector('.dotab-tab-strip').scrollLeft`));
      await each.close();
    }
    rec.check('address.scrolls-alike', 'a full strip is scrolled to its tab in front as it is without the button', near(scrolled[0], scrolled[1], 0.5) && scrolled[1] > 0, scrolled);

    /* The gaps as they are seen: from the last pixel of ink of one thing to the first of the next. */
    for (const [id, size] of [['mouse', { width: 1300, height: 800 }], ['touch', { width: 1300, height: 800, touch: true }]]) {
      const each = await desk(size, { names: ['Alpha', 'Stocktake 24', '재고 조사'] });
      await each.evaluate(`(() => { const s = dt.stored('${PLAIN}'); s.tree = { type: 'leaf', id: 'win-1', tabIds: ['tab-1', 'tab-2', 'tab-3'], activeTabId: 'tab-2' }; s.tabs = s.tabs.slice(0, 3); s.focusedTabId = 'tab-2'; localStorage.setItem('${PLAIN}', JSON.stringify(s)); })()`);
      await each.reload();
      const seen = [];
      for (const tabId of ['tab-1', 'tab-2', 'tab-3']) {
        const at = await each.evaluate(`(() => { const t = dt.tab('${tabId}'), r = t.getBoundingClientRect(), of = (s) => t.querySelector(s).getBoundingClientRect(); return { box: { x: r.x, y: r.y, w: r.width - 1, h: r.height }, copy: of('.dotab-tab-strip__copy-mark').left - r.x, close: of('.dotab-tab-strip__close-mark').left - r.x }; })()`);
        const runs = await each.ink(at.box, 3.5);
        const name = runs.filter(([, end]) => end <= at.copy + 0.5).at(-1), copy = runs.filter(([from, end]) => from >= at.copy - 1 && end <= at.close), close = runs.filter(([from]) => from >= at.close - 1);
        seen.push({ tabId, name: copy[0][0] - name[1], between: close[0][0] - copy.at(-1)[1], edge: at.box.w - close.at(-1)[1] });
      }
      // A letter has up to a pixel of its own beside it, by its shape, and a tab's edge falls between pixels.
      rec.check(`address.ink-${id}`, 'about 4 pixels of ground from a name to the copy mark, 6 from there to the close mark, 6 to the edge',
        seen.every((gap) => near(gap.name, 4, 1.25) && near(gap.between, 6, 0.3) && near(gap.edge, 5.75, 1)), seen);
      await each.close();
    }

    /* A tap on the copy button copies though the browser takes it for one on the close mark. */
    const tapped = [];
    {
      const each = await desk({ width: 1300, height: 800, touch: true }, { names: ['Alpha', 'Beta', 'Gamma'] });
      await each.evaluate(`navigator.clipboard.writeText = (text) => { commanded.push(text); return Promise.resolve(); }`);
      for (let off = -8; off <= 14; off += 2) {
        await sleep(600);
        await each.evaluate('window.commanded = []');
        const at = await each.evaluate(`(() => { const r = dt.tab('tab-1').querySelector('.dotab-tab-strip__copy-mark').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        await each.tap(at[0] + off, at[1]);
        await each.frames();
        const open_ = (await windows(each))[0].tabs.includes('tab-1');
        tapped.push([off, open_ ? await each.evaluate('commanded.length') : 'closed']);
        if (!open_) break;
      }
      await each.close();
    }
    rec.check('address.tap', 'from 8 pixels left of the copy mark\'s middle to 8 right of it a tap copies, and 10 right of it closes the tab',
      tapped.every(([off, what]) => (off <= 8 ? what === 1 : what === 'closed')) && tapped.at(-1)[0] === 10, tapped);

    /* No dead place on any tab: every two pixels a press does what the nearest target does. */
    for (const [id, size] of [['wide', { width: 1300, height: 800 }], ['wide-touch', { width: 1300, height: 800, touch: true }], ['narrow', { width: 485, height: 740 }], ['narrow-touch', { width: 485, height: 740, touch: true }]]) {
      const each = await desk(size, { names: ['Alpha', 'Beta', 'Gamma'] });
      await each.evaluate(`navigator.clipboard.writeText = (text) => { commanded.push(text); return Promise.resolve(); }`);
      await sleep(600);
      const wrong = [];
      let presses = 0;
      for (const [tabId, other] of [['tab-1', 'tab-2'], ['tab-2', 'tab-1']]) {
        const zones = await each.evaluate(`(() => { const t = dt.tab('${tabId}'), of = (s) => t.querySelector(s).getBoundingClientRect(); return { left: t.getBoundingClientRect().left, copy: of('.dotab-tab-strip__copy').left, close: of('.dotab-tab-strip__close').left, end: of('.dotab-tab-strip__close').right, y: t.getBoundingClientRect().top + 14 }; })()`);
        for (let x = zones.left + 1; x < zones.end; x += 2) {
          // Up to the close mark, whose presses would end the tab: over it, what is there is asked. A finger's
          // press at a border may go to either side of it.
          const border = Math.min(Math.abs(x - zones.copy), Math.abs(x - zones.close)) < (size.touch ? 4 : 1);
          if (border) continue;
          if (x >= zones.close) {
            if (!await each.evaluate(`document.elementFromPoint(${x}, ${zones.y}).closest('.dotab-tab-strip__close') !== null`)) wrong.push([tabId, x - zones.left, 'close']);
            continue;
          }
          await each.evaluate(`dt.tab('${other}').querySelector('.dotab-tab-strip__select').click(), window.commanded = []`);
          await each.frames();
          if (size.touch) await each.tap(x, zones.y); else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await each.mouse(type, x, zones.y);
          await each.frames();
          presses += 1;
          if (!(await windows(each))[0].tabs.includes(tabId)) throw new Error(`closed ${id} ${tabId} at ${x - zones.left} of ${JSON.stringify(zones)}`);
          const copied = await each.evaluate('commanded.map((text) => text.replace(/.*\\/(tab-\\d+).*/, "$1"))'), front = (await windows(each))[0].active;
          if (x < zones.copy ? front !== tabId || copied.length > 0 : front !== other || !same(copied, [tabId])) wrong.push([tabId, x - zones.left, front, copied]);
        }
      }
      rec.check(`address.across-${id}`, 'a press every two pixels across every tab brings it forward on its name and copies its address on its button, and no more', presses > 40 && wrong.length === 0, { presses, wrong });
      await each.close();
    }

    /* A button that comes under the pointer takes no second press of a double one. In a full strip a tab cut
       at its end is pressed on its name, the strip scrolls to show it whole, and its button stands there. */
    const names = ['Stocktake of the third aisle', 'Receiving and inspection', 'Outbox of the week', 'Counting', 'Returned goods and repairs', 'Suppliers', 'Labels'];
    for (const [id, size] of [['mouse', { width: 1300, height: 800 }], ['touch', { width: 1300, height: 800, touch: true }]]) {
      for (const [way, gap, count, mark] of [['double', 60, 2, 'copy'], ['quick', 300, 7, 'copy'], ['closing', 60, 2, 'close'], ['closing-thrice', 120, 3, 'close']]) {
        const each = await desk(size, { names });
        await each.evaluate(`navigator.clipboard.writeText = (text) => { commanded.push(text); return Promise.resolve(); }`);
        await each.evaluate(`document.querySelector('.dotab-tab-strip').scrollLeft = 0`);
        await each.evaluate(`(() => { const s = dt.stored('${PLAIN}'); s.tree = { type: 'leaf', id: 'win-1', tabIds: s.tabs.map((t) => t.id), activeTabId: 'tab-1' }; s.focusedTabId = 'tab-1'; localStorage.setItem('${PLAIN}', JSON.stringify(s)); })()`);
        await each.reload();
        await each.evaluate(`window.commanded = [], navigator.clipboard.writeText = (text) => { commanded.push(text); return Promise.resolve(); }`);
        // The first tab that is cut by the strip's end, moved so that 60 pixels of it are out of view.
        const at = await each.evaluate(`(() => { const s = document.querySelector('.dotab-tab-strip'), end = s.getBoundingClientRect().right, cut = [...s.children].find((t) => t.getBoundingClientRect().right > end + 1); s.scrollLeft += cut.getBoundingClientRect().right - end - 60; const e = s.getBoundingClientRect().right; return { id: cut.dataset.tabId, x: e - ${mark === 'close' ? 9 : 24}, y: s.getBoundingClientRect().top + 14 }; })()`);
        await sleep(600);
        const began = await each.evaluate(`document.elementFromPoint(${at.x}, ${at.y}).closest('.dotab-tab-strip__select') !== null`);
        const copiedAfter = [];
        for (let press = 1; press <= count; press += 1) {
          const from = Date.now();
          if (size.touch) await each.tap(at.x, at.y); else for (const type of ['mousePressed', 'mouseReleased']) await each.mouse(type, at.x, at.y, 1, 'left', press);
          await each.frames();
          copiedAfter.push(await each.evaluate('commanded.length'));
          await sleep(Math.max(0, gap - (Date.now() - from)));
        }
        const under = await each.evaluate(`document.elementFromPoint(${at.x}, ${at.y}).closest('.dotab-tab-strip__${mark}')?.parentElement.dataset.tabId ?? null`);
        const good = way !== 'quick' ? copiedAfter[1] === 0 : copiedAfter[1] === 0 && copiedAfter[2] >= 1 && copiedAfter.at(-1) === copiedAfter[2] + 4;
        rec.check(`address.${way}-${id}`, way === 'double' ? 'a double press on the name of a tab the strip then scrolls into view copies nothing' : way.startsWith('closing') ? `nor do ${count} quick presses close that tab where its close mark comes under them` : 'and of quick presses that go on there the first half a second later copies, and each after it',
          began && under === at.id && (await windows(each))[0].active === at.id && good, { at, began, under, copiedAfter });
        await each.close();
      }
    }
    // A tab behind that moves under the pointer: its neighbour is closed, and pressed again at once and after.
    const closing = await desk({ width: 1300, height: 800 }, { names: ['Alpha', 'Beta', 'Gamma'] });
    await closing.evaluate(`(() => { const s = dt.stored('${PLAIN}'); s.tree = { type: 'leaf', id: 'win-1', tabIds: ['tab-1', 'tab-2', 'tab-3', 'tab-4'], activeTabId: 'tab-4' }; s.focusedTabId = 'tab-4'; localStorage.setItem('${PLAIN}', JSON.stringify(s)); })()`);
    await closing.reload();
    await closing.evaluate(`window.commanded = [], navigator.clipboard.writeText = (text) => { commanded.push(text); return Promise.resolve(); }`);
    await sleep(600);
    await closing.evaluate(`dt.tab('tab-1').querySelector('.dotab-tab-strip__close').click()`);
    const own = await closing.evaluate(`new Promise((done) => requestAnimationFrame(() => { const r = ${copyOf('tab-2')}.getBoundingClientRect(); done([r.x + 12, r.y + 13]); }))`);
    for (const type of ['mousePressed', 'mouseReleased']) await closing.mouse(type, ...own);
    const atOnce = await closing.evaluate('commanded.length');
    await sleep(600);
    for (const type of ['mousePressed', 'mouseReleased']) await closing.mouse(type, ...own);
    rec.check('address.after-close', 'the button of a tab behind that has just moved takes no press at once, and does half a second later', atOnce === 0 && await closing.evaluate('commanded.length') === 1, atOnce);
    await closing.close();

    /* A program without addresses, and one whose function fails. */
    for (const query of ['?narrow=divide', '?address=throws&narrow=divide']) {
      const none = await desk({ width: 485, height: 740 }, { query });
      await none.evaluate(`dt.tab('tab-1').focus()`);
      await none.press('F10', { shift: true });
      await none.waitFor('the menu', `!!document.querySelector('.dotab-menu[data-menu="tab"]')`);
      rec.check(`address.without${query.includes('throws') ? '-throws' : ''}`, 'no button, no entry, no word of it and no class', await none.evaluate(`!document.querySelector('.dotab-tab-strip__copy, .dotab-tab-strip--no-copy, [data-menu-item="copy-address"]') && !dt.tab('tab-1').hasAttribute('aria-label') && (${query.includes('address')} || !document.querySelector('.dotab-desk__said'))`));
      quiet(none, 'address.without');
      await none.close();
    }
  },

  /* ── The tabs in view read again ───────────────────────────────────────────────────────── */
  async refresh() {
    const page = await open('/vanilla.html', { width: 1440, height: 900 });
    const BUTTON = `document.querySelector('[data-testid="dotab-refresh-tabs"]')`;
    const SAID = `document.querySelector('.dotab-refresh-tabs__said')`;
    const idle = () => page.waitFor('the button to rest', `!${BUTTON}.hasAttribute('aria-busy')`);
    /** Presses, waits for the end, and answers which tabs were asked and what is said. */
    async function press() {
      await page.evaluate(`plainDemo.refreshes.asked.length = 0; ${BUTTON}.click()`);
      await page.waitFor('the button to be busy', `${BUTTON}.getAttribute('aria-busy') === 'true'`);
      await idle();
      return page.evaluate(`({ asked: [...plainDemo.refreshes.asked].sort(), said: ${SAID}.textContent })`);
    }

    rec.check('refresh.none', 'a desk that shows no tab says so', (await press()).said === 'No tab to refresh.');
    await page.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    await page.evaluate(`plainDemo.desk.actions.openTab({ typeId: 'counter' })`);
    const seen = [];
    for (let count = 1; count <= 3; count += 1) {
      if (count > 1) await page.evaluate(`plainDemo.desk.actions.splitWindowWithTab({ windowId: dt.windows().at(-1).id, direction: 'row', typeId: 'counter' })`);
      await page.frames();
      const fronts = (await windows(page)).map((w) => w.active).sort();
      seen.push({ fronts, ...(await press()) });
    }
    rec.check('refresh.in-view', 'one, two and three windows: the tab in front of each is asked once, the tab behind another never, and how many is said',
      seen.every((s, at) => s.fronts.length === at + 1 && same(s.asked, s.fronts) && s.said === `Tabs refreshed: ${at + 1}.`), seen);
    rec.check('refresh.page-told', 'the page is told of each press once, for what it shows outside the tabs', await page.evaluate('plainDemo.refreshes.pressed') === 4);

    const [one, two, three] = seen[2].fronts;
    await page.evaluate(`Object.assign(plainDemo.refreshes.answer, { ${JSON.stringify(one)}: 'held', ${JSON.stringify(two)}: 'failed' })`);
    const mixed = await press();
    rec.check('refresh.mixed', 'a tab held back and one that fails keep no other from being read, and each is said',
      mixed.asked.length === 3 && mixed.said === 'Tabs refreshed: 1. Left as they are, being edited: 1. Could not be refreshed: 1.', { mixed, three });
    const told = await page.evaluate(`plainDemo.desk.refreshTabsInView()`);
    rec.check('refresh.command', 'the command without the button answers the tabs by what became of them', same(told, { refreshed: [three], held: [one], failed: [two] }), told);

    // The page's own reading fails: said in the console, and the tabs are read all the same.
    await page.evaluate(`plainDemo.refreshes.answer.page = 'failed'`);
    const before = page.problems.length, thrown = await press(), said = page.problems.splice(before);
    await page.evaluate(`delete plainDemo.refreshes.answer.page`);
    rec.check('refresh.page-fails', 'a page whose own reading throws has its tabs read, and its error in the console, once',
      thrown.asked.length === 3 && said.length === 1 && said[0].startsWith('console.error') && said[0].includes('told to fail'), { thrown, said });

    // Busy: a second press, by the pointer and by the keyboard, starts nothing; the focus stays.
    await page.evaluate(`plainDemo.refreshes.takes = 1200; plainDemo.refreshes.asked.length = 0; ${BUTTON}.focus()`);
    await page.press('Enter');
    await page.waitFor('the button to be busy', `${BUTTON}.getAttribute('aria-busy') === 'true'`);
    const at = await page.evaluate(`dt.box(${BUTTON})`);
    await page.mouse('mousePressed', at.x + 16, at.y + 16);
    await page.mouse('mouseReleased', at.x + 16, at.y + 16);
    await page.press('Enter');
    const TURN = `getComputedStyle(document.querySelector('.dotab-refresh-tabs__glyph')).animationName`;
    const busy = await page.evaluate(`({ asked: plainDemo.refreshes.asked.length, off: ${BUTTON}.getAttribute('aria-disabled'), title: ${BUTTON}.title, said: ${SAID}.textContent, turns: ${TURN} })`);
    await page.reducedMotion(true);
    const still = await page.evaluate(TURN);
    await page.reducedMotion(false);
    await idle();
    const after = await page.evaluate(`({ asked: plainDemo.refreshes.asked.length, focused: document.activeElement === ${BUTTON}, turns: ${TURN}, off: ${BUTTON}.getAttribute('aria-disabled') })`);
    rec.check('refresh.busy', 'while the tabs read the button is busy, says nothing yet and takes no second press, and it keeps the focus',
      same([busy.asked, busy.off, busy.title, busy.said, after.asked, after.focused, after.off], [3, 'true', 'Refreshing…', '', 3, true, null]), { busy, after });
    rec.check('refresh.motion', 'its glyph turns meanwhile, and stands still for somebody who asked for less motion',
      busy.turns === 'dotab-turn' && still === 'none' && after.turns === 'none', { busy: busy.turns, still, after: after.turns });

    const line = await page.evaluate(`(() => { const s = ${SAID}, b = s.getBoundingClientRect(); const under = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return { role: s.getAttribute('role'), inside: b.left >= 0 && b.right <= innerWidth, below: b.top >= ${BUTTON}.getBoundingClientRect().bottom, takesNoPress: under !== s, bar: dt.box(document.querySelector('.dotab-topbar')).h }; })()`);
    rec.check('refresh.line', 'the line stands under the button inside the page, takes no press and leaves the bar as high as it was',
      same(line, { role: 'status', inside: true, below: true, takesNoPress: true, bar: 48 }), line);
    rec.check('refresh.line-goes', 'and goes by itself', await page.settles(`${SAID}.textContent === ''`, 8000));

    // Collapsed, the desk shows one tab.
    await page.evaluate(`plainDemo.refreshes.takes = 0; plainDemo.refreshes.answer = {}`);
    await page.viewport(600, 800);
    const collapsed = await press();
    rec.check('refresh.collapsed', 'a collapsed desk shows one tab, and that one alone is read',
      same(collapsed.asked, [await page.evaluate(`plainDemo.desk.getSession().focusedTabId`)]) && collapsed.said === 'Tabs refreshed: 1.', collapsed);
    quiet(page, 'refresh');
    await page.close();

    const without = await open('/vanilla.html?refresh=none');
    rec.check('refresh.no-hook', 'a page that says of no tab how it is refreshed has no button',
      await without.evaluate(`document.querySelector('#refresh').childElementCount`) === 0
        && same(await without.evaluate(`plainDemo.desk.refreshTabsInView()`), { refreshed: [], held: [], failed: [] }));
    await without.close();

    const korean = await open('/vanilla.html?locale=ko');
    const name = await korean.accessibleName(BUTTON);
    rec.check('refresh.label', 'the button is named in the desk\'s language', name === '보이는 탭 새로 고침', name);
    await korean.close();

    // A React program: the button on its bar, each tab asked by a topic of its own.
    const react = await open('/?refresh=view');
    const reads = `document.querySelector('[data-testid="tasks-reads"]').textContent`;
    const tasksId = await react.evaluate(`dt.tabId('Tasks')`);
    const was = await react.evaluate(reads);
    await react.evaluate(`${BUTTON}.click()`);
    const again = await react.settles(`${reads} !== ${JSON.stringify(was)}`);
    await react.waitFor('the button to rest', `!${BUTTON}.hasAttribute('aria-busy')`);
    const front = await react.evaluate(`({ now: ${reads}, said: ${SAID}.textContent, last: [...document.querySelector('.dotab-topbar').children].at(-1).className, told: demoLog.refreshes })`);
    rec.check('refresh.react', 'in a React program the button stands last on the bar and a tab in view reads again on the topic of its own',
      again && front.said === 'Tabs refreshed: 3.' && front.last === 'dotab-refresh-tabs' && front.told === 1, front);
    // Behind another tab of its window the list is not asked.
    await react.evaluate(`dt.windowOf(${JSON.stringify(tasksId)}).querySelector('.dotab-launcher__toggle').click()`);
    await react.waitFor('the launcher', `!!document.querySelector('.dotab-launcher__menu [data-tab-type="controls"]')`);
    await react.evaluate(`document.querySelector('.dotab-launcher__menu [data-tab-type="controls"]').click()`);
    await react.waitFor('the list behind another tab', `dt.body(${JSON.stringify(tasksId)}).hidden`);
    await react.evaluate(`${BUTTON}.click()`);
    await sleep(1100);
    rec.check('refresh.react-hidden', 'and not while it stands behind another', await react.evaluate(reads) === front.now, { was: front.now, now: await react.evaluate(reads) });
    quiet(react, 'refresh.react');
    await react.close();
  },

  /* ── The same desk in a page with no React of its own ──────────────────────────────────── */
  async plain() {
    const page = await open('/vanilla.html');
    const calls = () => page.evaluate('({ ...plainDemo.calls })');
    const count = (tabId) => page.evaluate(`dt.body(${JSON.stringify(tabId)}).querySelector('[data-role="count"]').textContent`);
    const shownWord = (tabId) => page.evaluate(`dt.body(${JSON.stringify(tabId)}).querySelector('[data-role="shown"]').textContent`);

    const start = await page.evaluate(`({ bar: dt.box(document.querySelector('.dotab-topbar')).h, windows: dt.windows(), menu: dt.all('.dotab-window__empty .dotab-launcher__category').map((c) => [c.querySelector('.dotab-launcher__category-title').textContent, dt.all('.dotab-launcher__entry', c).map((e) => e.dataset.tabType)]), desk: dt.box(document.querySelector('.dotab-desk')), content: dt.box(document.querySelector('#content')) })`);
    rec.check('plain.frame', 'a top bar written as markup is 48 pixels high, and the desk mounted under it fills the content and offers the launcher',
      start.bar === 48 && start.windows.length === 1 && start.windows[0].empty && same(start.menu, [['Plain', ['counter', 'about']]]) && start.desk.h > 700 && start.desk.h <= start.content.h, start);

    await page.evaluate(`document.querySelector('.dotab-window__empty .dotab-launcher__entry[data-tab-type="counter"]').click()`);
    await page.frames();
    let seen = await windows(page);
    const first = seen[0].tabs[0];
    rec.check('plain.mount', 'a surface drawn with the DOM is mounted once and told of its tab',
      same(await calls(), { mounted: 1, updated: 1, unmounted: 0 }) && await count(first) === '0' && await shownWord(first) === 'shown', await calls());

    await page.evaluate(`dt.body(${JSON.stringify(first)}).querySelector('[data-role="add"]').click()`);
    await page.evaluate(`dt.body(${JSON.stringify(first)}).querySelector('[data-role="add"]').click()`);
    await page.frames();
    const kept = await page.evaluate(`dt.stored('dotab.demo.plain.v1').tabs[0].state`);
    rec.check('plain.state', 'what it sets as its tab\'s state it is told of again, and the desk keeps it',
      await count(first) === '2' && same(kept, { kind: 'counter', count: 2 }) && (await calls()).mounted === 1, { count: await count(first), kept, calls: await calls() });

    await page.evaluate(`document.querySelector('#open-counter').click()`);
    await page.frames();
    seen = await windows(page);
    const second = seen[0].tabs[1];
    rec.check('plain.from-outside', 'the page opens a tab from its own button and hears of every change of the desk',
      seen[0].tabs.length === 2 && seen[0].active === second && await page.evaluate(`document.querySelector('#open-count').textContent`) === '2 tabs', seen[0]);
    rec.check('plain.hidden', 'the tab now behind stays mounted and is told it is hidden',
      await shownWord(first) === 'hidden' && same([(await calls()).mounted, (await calls()).unmounted], [2, 0]) && await count(first) === '2', { word: await shownWord(first), calls: await calls() });

    await page.evaluate(`dt.close(${JSON.stringify(second)})`);
    await page.frames();
    rec.check('plain.unmount', 'a tab closed has its surface unmounted, once', (await calls()).unmounted === 1 && await shownWord(first) === 'shown', await calls());

    // The link control in the heading, for the counter in front; none for a tab it is not asked for.
    const heading = () => page.evaluate(`(() => { const w = document.querySelector('.dotab-window'); const c = w.querySelector('.dotab-window__link .dotab-link-control--heading'); return c ? { options: [...c.querySelector('select').options].map((o) => o.textContent), name: c.querySelector('select').closest('label').textContent, height: Math.round(w.querySelector('.dotab-window__header').getBoundingClientRect().height) } : null; })()`);
    const offered = await heading();
    await page.evaluate(`dt.setValue(document.querySelector('.dotab-window__link select'), '+new')`);
    await page.frames();
    const linked = { link: await page.evaluate(`dt.link(${JSON.stringify(first)})`), stored: (await page.evaluate(`dt.stored('dotab.demo.plain.v1')`)).linkGroups.map((group) => [group.name, group.members, group.shared]) };
    await page.evaluate(`document.querySelector('.dotab-window__empty .dotab-launcher__entry[data-tab-type="about"], .dotab-launcher__toggle').click()`);
    await page.waitFor('the menu', 'dt.menu() !== null');
    await page.evaluate(`dt.choose('about')`);
    await page.frames();
    const forAbout = await heading();
    await page.evaluate(`dt.close(dt.tabId('About'))`);
    await page.frames();
    rec.check('plain.link-heading', "asked for, the link control is drawn in the window's heading for the tab in front, named for a screen reader, within the heading's height; it makes a group as the surface's own control does, and a tab it is not asked for has none",
      offered !== null && same(offered.options, ['No link group', 'New group']) && offered.name.includes('Link group') && offered.height <= 34
        && same(linked.link, { slot: 0, name: 'Amber' }) && same(linked.stored, [['Amber', [first], { count: 2 }]]) && forAbout === null && (await heading()) !== null,
      { offered, linked, forAbout });

    await page.evaluate(`document.querySelector('#theme').click()`);
    const theme = await page.evaluate(`[document.documentElement.dataset.theme, localStorage.getItem('dotab.demo.theme'), getComputedStyle(document.querySelector('.dotab-topbar')).backgroundColor]`);
    rec.check('plain.theme', 'the theme is two plain functions: a press turns the page light and keeps the choice', same(theme, ['light', 'light', 'rgb(255, 255, 255)']), theme);
    await page.evaluate(`document.querySelector('#theme').click()`);

    await page.reload();
    seen = await windows(page);
    rec.check('plain.reload', 'a reload brings the tab back with its count', seen[0].tabs.length === 1 && await count(seen[0].tabs[0]) === '2', seen[0]);

    const before = await calls();
    await page.evaluate(`plainDemo.desk.unmount()`);
    await page.frames();
    const after = await page.evaluate(`({ calls: { ...plainDemo.calls }, left: document.querySelector('#desk').childElementCount, stored: dt.stored('dotab.demo.plain.v1').tabs.length })`);
    rec.check('plain.unmounted', 'the desk taken out of the page unmounts every surface and leaves the stored desk alone',
      after.calls.unmounted === before.unmounted + 1 && after.left === 0 && after.stored === 1, { before, after });

    quiet(page, 'plain');
    await page.close();
  },

  /** The file viewer by itself: zoom about a point, one page at a time, the keys, the fingers, a sound. */
  async viewer() {
    const state = (page) => page.evaluate(`(() => {
      const room = document.querySelector('.dotab-viewer__room'), bar = document.querySelector('.dotab-viewer__bar');
      return { number: document.querySelector('.dotab-viewer__number')?.value, zoom: parseInt(document.querySelector('.dotab-viewer__zoom')?.selectedOptions[0].textContent, 10),
        look: viewerDemo.viewer.look(), top: Math.round(room.scrollTop), canvases: document.querySelectorAll('.dotab-viewer__page canvas').length, over: bar.scrollWidth - bar.clientWidth };
    })()`);
    const at = (page, x, y) => page.evaluate(`(() => {
      const all = [...document.querySelectorAll('.dotab-viewer__page, .demo-section')], here = all.findIndex((one) => { const box = one.getBoundingClientRect(); return box.top <= ${y} && box.bottom > ${y}; });
      const box = all[here].getBoundingClientRect(); return [here, (${x} - box.left) / box.width, (${y} - box.top) / box.height];
    })()`);
    const stays = (a, b) => a[0] === b[0] && near(a[1], b[1], 0.01) && near(a[2], b[2], 0.01);
    const wheel = (page, deltaY, ctrl = false) => page.wheel(300, 300, deltaY, { ctrl });
    const show = async (path, size) => {
      const page = await chrome.newPage(size);
      await page.navigate(demo.base + path, '.dotab-viewer__room');
      return page;
    };
    const told = (page, command) => page.evaluate(`viewerDemo.viewer.do(${JSON.stringify(command)})`);
    const ready = (page) => page.evaluate('viewerDemo.viewer.ready.then((stands) => stands.pages)');

    for (const [mode, width] of [['all', 300], ['one', 300], ['all', 343], ['one', 343], ['all', 900]]) {
      const page = await show(`/viewer.html?mode=${mode}&lang=ko`, { width, height: 520, touch: width < 900 });
      await ready(page);
      rec.check(`viewer.bar.${mode}.${width}`, 'the bar holds all its parts', (await state(page)).over <= 0, await state(page));
      if (width < 900) {
        const reach = await page.evaluate(`(() => { const b = document.querySelector('[data-act="one"]'), box = b.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
          const on = (dx, dy) => document.elementFromPoint(x + dx, y + dy) === b; return [on(0, -19.5), on(0, 19.5), on(-15.5, 0), box.height]; })()`);
        rec.check(`viewer.reach.${mode}.${width}`, 'under a finger a button is drawn as low as with a mouse and reached over 40 pixels', same(reach, [true, true, true, 26]), reach);
      }
      await page.close();
    }

    for (const kind of ['pages', 'elements']) {
      const page = await show(`/viewer.html?kind=${kind}&pages=30`, { width: 900, height: 520 });
      rec.check(`viewer.${kind}.ready`, 'the viewer says how many pages stand', await ready(page) === 30);
      await told(page, { page: 9 });
      await sleep(250);
      const before = await at(page, 300, 300);
      const from = (await state(page)).zoom;
      for (let turn = 0; turn < 4; turn += 1) await wheel(page, -100, true);
      await sleep(400);
      const after = await at(page, 300, 300);
      const zoomed = await state(page);
      rec.check(`viewer.${kind}.wheel`, 'Ctrl and the wheel make it a tenth larger at each notch', near(zoomed.zoom, from * Math.exp(0.4), 2), { from, zoomed });
      rec.check(`viewer.${kind}.point`, 'the place under the pointer stays there', stays(before, after), { before, after });
      if (kind === 'pages') {
        const last = await page.evaluate('viewerDemo.seen.drawn.at(-1)');
        rec.check('viewer.pages.sharp', 'the pages are drawn at the size the gesture ended with', near(last[1], zoomed.zoom / 100, 0.02), last);
        rec.check('viewer.pages.told', 'and what lies over a page is told the scale in force',
          near(await page.evaluate(`Number(getComputedStyle(document.querySelector('.dotab-viewer__page')).getPropertyValue('--dotab-viewer-scale'))`), zoomed.zoom / 100, 0.01));
        rec.check('viewer.pages.kept', 'a few pages hold a drawing, not thirty', zoomed.canvases >= 1 && zoomed.canvases <= 6, zoomed);
      } else {
        rec.check('viewer.elements.laid', 'the stretch of the gesture is gone', await page.evaluate(`document.querySelector('.dotab-viewer__sheet').style.transform`) === '');
      }
      await told(page, 'fit-page');
      await told(page, { page: 9 });
      await told(page, 'one');
      await sleep(200);
      rec.check(`viewer.${kind}.one`, 'one page at a time keeps the page', (await state(page)).number === '9' && (await page.evaluate(`[...document.querySelectorAll('.dotab-viewer__page, .demo-section')].filter((one) => one.offsetHeight > 0).length`)) === 1, await state(page));
      await page.evaluate(`document.querySelector('.dotab-viewer__room').focus()`);
      await page.press('ArrowRight');
      await page.press('ArrowDown');
      await page.press('ArrowLeft');
      rec.check(`viewer.${kind}.keys`, 'the arrows turn a page that stands whole', (await state(page)).number === '10', await state(page));
      await told(page, 'actual');
      await sleep(300);
      await wheel(page, 2000);
      await sleep(50);
      await wheel(page, 100);
      await sleep(150);
      rec.check(`viewer.${kind}.end`, 'the turn that brought a larger page to its end does not leave it', (await state(page)).number === '10', await state(page));
      await sleep(500);
      await wheel(page, 100);
      await sleep(150);
      rec.check(`viewer.${kind}.fresh`, 'a fresh one shows the next page from its top', (await state(page)).number === '11' && (await state(page)).top === 0, await state(page));
      rec.check(`viewer.${kind}.told`, 'the program is told what was chosen', same(await page.evaluate('viewerDemo.seen.looks.at(-1)'), { mode: 'one', zoom: 1, softer: false }));
      await page.evaluate(`(() => { const field = document.querySelector('.dotab-viewer__number'); field.focus(); field.value = '999'; field.dispatchEvent(new Event('input')); field.dispatchEvent(new Event('change')); })()`);
      rec.check(`viewer.${kind}.typed`, 'a number past the last page shows the last', (await state(page)).number === '30', await state(page));
      await page.evaluate(`document.querySelector('[data-act="print"]').click()`);
      rec.check(`viewer.${kind}.print`, 'print is the program\'s', await page.evaluate('viewerDemo.seen.printed') === 1);
      await page.evaluate('viewerDemo.viewer.destroy()');
      rec.check(`viewer.${kind}.gone`, 'nothing of it is left', await page.evaluate(`document.getElementById('viewer').outerHTML`) === '<div id="viewer" class=""></div>');
      quiet(page, `viewer.${kind}`);
      await page.close();
    }

    const pinched = await show('/viewer.html?mode=one&zoom=page', { width: 485, height: 650, touch: true });
    await ready(pinched);
    const whole = (await state(pinched)).zoom;
    await pinched.pinch([[200, 300], [260, 300]], [[185, 300], [275, 300]], [[170, 300], [290, 300]]);
    await sleep(300);
    rec.check('viewer.pinch', 'two fingers twice as far apart make it twice as large', near((await state(pinched)).zoom, whole * 2, 2), { whole, now: await state(pinched) });
    await told(pinched, 'fit-page');
    await pinched.swipe([300, 300], [250, 302], [200, 304]);
    rec.check('viewer.swipe', 'a finger to the left shows the next page', (await state(pinched)).number === '2', await state(pinched));
    quiet(pinched, 'viewer.touch');
    await pinched.close();

    const more = await show('/viewer.html?pages=3&of=9&fails=1', { width: 900, height: 1500 });
    rec.check('viewer.count', 'the file\'s own number of pages is told', await ready(more) === 9);
    await sleep(300);
    rec.check('viewer.failed', 'a later page that fails says so in its place', await more.evaluate(`document.querySelector('.dotab-viewer__page--failed').textContent`) === 'This page could not be drawn.');
    rec.check('viewer.more', 'after the last page shown stands how many there are', await more.evaluate(`document.querySelector('.dotab-viewer__more').textContent`) === 'The first 3 pages are shown. This file has 9.');
    await more.close();
    const none = await show('/viewer.html?fails=0', { width: 900, height: 520 });
    rec.check('viewer.refused', 'a first page that fails refuses the document', await none.evaluate(`viewerDemo.viewer.ready.then(() => 'stands', (error) => error.message)`) === 'this page is asked to fail');
    await none.close();

    const media = await show('/viewer.html?kind=media', { width: 700, height: 420 });
    await ready(media);
    const sound = () => media.evaluate(`(({ paused, currentTime, muted, volume }) => ({ paused, currentTime, muted, volume }))(document.querySelector('audio'))`);
    rec.check('viewer.media.waits', 'nothing plays by itself', (await sound()).paused);
    await media.evaluate(`document.querySelector('.dotab-viewer__room').focus()`);
    await media.press('End');
    await media.press('ArrowLeft');
    await media.press('ArrowDown');
    rec.check('viewer.media.keys', 'the keys move the place and the level', (await sound()).currentTime === 0 && near((await sound()).volume, 0.9, 0.001), await sound());
    await media.evaluate(`document.querySelector('[data-act="play"]').click()`);
    await sleep(500);
    rec.check('viewer.media.plays', 'the button plays, and is then the one that pauses', !(await sound()).paused && await media.evaluate(`document.querySelector('[data-act="play"]').title`) === 'Pause', await sound());
    await told(media, 'mute');
    await told(media, 'pause');
    rec.check('viewer.media.told', 'and so do the commands', (await sound()).muted && (await sound()).paused, await sound());
    quiet(media, 'viewer.media');
    await media.close();

    const forced = await show('/viewer.html?mode=one', { width: 700, height: 420 });
    await ready(forced);
    await forced.forcedColours(true);
    const looks = await forced.evaluate(`['one', 'in', 'previous'].map((name) => { const s = getComputedStyle(document.querySelector('[data-act="' + name + '"]')); return s.backgroundColor + s.color; })`);
    rec.check('viewer.forced-colours', 'in forced colours a switch that is on looks another than a button, and so does a button that can do nothing', new Set(looks).size === 3, looks);
    await forced.close();

    const inside = await show('/viewer.html', { width: 1000, height: 800 });
    for (const { id, says, holds, saw } of (await inside.evaluate(`import('/viewer-checks.js').then((checks) => checks.run())`)).found) rec.check(`viewer.chrome.${id}`, says, holds, saw);
    quiet(inside, 'viewer.chrome');
    await inside.close();
    if (!process.env.FIREFOX) console.log('Firefox is not tried: name its binary in the FIREFOX environment variable');
    else {
      const told = demo.viewerChecks();
      const firefox = startFirefox(`${demo.base}/viewer.html?checks`);
      const answer = await Promise.race([told, sleep(120_000).then(() => null)]);
      await firefox.stop();
      rec.check('viewer.firefox.ran', 'the checks ran in Firefox', /Firefox/.test(answer?.browser ?? ''), answer?.browser);
      for (const { id, says, holds, saw } of answer?.found ?? []) rec.check(`viewer.firefox.${id}`, says, holds, saw);
    }
  },

  /* ── A floating window ─────────────────────────────────────────────────────────────────── */
  async floating() {
    const show = async (size, path = '/') => {
      const page = await open(path, size);
      const first = (await windows(page))[0].id;
      await page.evaluate(`dt.openLauncher(${JSON.stringify(first)})`);
      await page.waitFor('the launcher', '!!dt.menu()');
      await page.evaluate("dt.choose('controls')");
      await page.waitFor('the controls', `!!document.querySelector('[data-testid="controls-dialog-open"]')`);
      return page;
    };
    const press = (page, name) => page.evaluate(`(() => { const b = document.querySelector('[data-testid="controls-${name}-open"]'); b.focus(); b.click(); })()`).then(() => page.frames());
    const rect = (page, name) => page.evaluate(`(() => { const d = document.querySelector('.demo-${name}'); return d && dt.box(d); })()`);
    // A corner is pressed in the outer 8 pixels of its box, which is an L.
    const at = (page, name, part) => page.evaluate(`(() => { const r = document.querySelector('.demo-${name} ${part}').getBoundingClientRect(), corner = /--(ne|nw|sw)$/.exec('${part}')?.[1] ?? ''; return [corner.includes('w') ? r.x + 4 : corner.includes('e') ? r.right - 4 : r.x + r.width / 2, corner.startsWith('n') ? r.y + 4 : corner.startsWith('s') ? r.bottom - 4 : r.y + r.height / 2]; })()`);
    const drag = async (page, [x, y], dx, dy) => {
      await page.mouse('mousePressed', x, y);
      await page.mouse('mouseMoved', x + dx / 2, y + dy / 2);
      await page.mouse('mouseMoved', x + dx, y + dy);
      await page.mouse('mouseReleased', x + dx, y + dy);
      await page.frames();
    };

    const page = await show();
    await press(page, 'dialog');
    const opened = await rect(page, 'dialog');
    rec.check('floating.middle', 'a dialog stands in the middle, as large as what it holds', near(opened.x * 2 + opened.w, 1440, 2) && near(opened.y * 2 + opened.h, 900, 2) && opened.h < 300, opened);
    rec.check('floating.name', 'it is named by its bar', (await page.accessibleName(`document.querySelector('.demo-dialog')`)) === 'Close the count?');
    rec.check('floating.modal', 'the page behind it is out of reach, and the keyboard is at the first control of what it holds', await page.evaluate(`document.querySelector('.demo-dialog').matches(':modal') && document.activeElement.textContent === 'Keep counting'`));
    await page.shot('floating-dialog-dark');
    await drag(page, await at(page, 'dialog', '.dotab-float__title'), -200, 100);
    const moved = await rect(page, 'dialog');
    rec.check('floating.moved', 'its bar moves it, and its size stays', moved.x === opened.x - 200 && moved.y === opened.y + 100 && moved.w === opened.w && moved.h === opened.h, [opened, moved]);
    await drag(page, await at(page, 'dialog', '.dotab-float__title'), -3000, 3000);
    const cornered = await rect(page, 'dialog');
    rec.check('floating.inside', 'it stops at the edges of the page', cornered.x === 0 && cornered.y + cornered.h === 900, cornered);
    await page.press('Escape');
    await page.frames();
    rec.check('floating.escape', 'Escape closes it and the keyboard goes back to the button that opened it', await page.evaluate(`!document.querySelector('.demo-dialog') && document.activeElement.dataset.testid === 'controls-dialog-open'`));

    await press(page, 'beside');
    const beside = await rect(page, 'beside');
    rec.check('floating.corner', 'a window beside the page stands in its corner in the size it was given, and takes no focus', same(beside, { x: 1004, y: 524, w: 420, h: 360 }) && await page.evaluate(`document.activeElement.dataset.testid === 'controls-beside-open'`), beside);
    await page.press('Escape');
    await page.frames();
    rec.check('floating.stays', 'Escape does not close it, and the page behind it is in use', await page.evaluate(`!!document.querySelector('.demo-beside') && !document.querySelector('.demo-beside').matches(':modal')`));
    const sized = [];
    for (const [edge, dx, dy, want] of [
      ['.dotab-float__edge--n', 0, -40, { x: 1004, y: 484, w: 420, h: 400 }], ['.dotab-float__edge--w', -30, 0, { x: 974, y: 484, w: 450, h: 400 }],
      ['.dotab-float__edge--nw', 30, 40, { x: 1004, y: 524, w: 420, h: 360 }], ['.dotab-float__edge--e', -50, 0, { x: 1004, y: 524, w: 370, h: 360 }],
      ['.dotab-float__edge--s', 0, -50, { x: 1004, y: 524, w: 370, h: 310 }], ['.dotab-float__edge--ne', 20, -20, { x: 1004, y: 504, w: 390, h: 330 }],
      ['.dotab-float__edge--sw', -20, 20, { x: 984, y: 504, w: 410, h: 350 }], ['.dotab-float__grip', -900, -900, { x: 984, y: 504, w: 320, h: 240 }],
    ]) {
      await drag(page, await at(page, 'beside', edge), dx, dy);
      const now = await rect(page, 'beside');
      if (!same(now, want)) sized.push([edge, now, want]);
    }
    rec.check('floating.edges', 'each edge and corner resizes it, the opposite one staying, down to 320 by 240', sized.length === 0, sized);
    await page.evaluate(`document.querySelector('.demo-beside .dotab-float__grip').focus()`);
    await page.press('ArrowLeft');
    await page.press('ArrowDown', { shift: true });
    await page.frames();
    const keyed = await rect(page, 'beside');
    rec.check('floating.keys', 'at the grip an arrow moves it and Shift with an arrow resizes it', same(keyed, { x: 968, y: 504, w: 320, h: 256 }), keyed);
    await page.evaluate(`document.querySelector('.demo-beside .dotab-float__controls button').click()`);
    await page.frames();
    await press(page, 'beside');
    rec.check('floating.kept', 'closed and opened again it stands where it was left', same(await rect(page, 'beside'), keyed), await rect(page, 'beside'));
    // Another language: the same window, its grip in the new words.
    await page.evaluate(`(() => { const typed = document.querySelector('.demo-beside input'); typed.focus(); window.same = document.querySelector('.demo-beside'); })()`);
    const speak = (code) => page.evaluate(`(() => { const s = [...document.querySelectorAll('.dotab-topbar select')].find((one) => [...one.options].some((o) => o.value === 'ko')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, '${code}'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await speak('ko');
    await page.frames();
    rec.check('floating.language', 'another language leaves the window where it is, the keyboard in it, and gives its grip the new words', same(await rect(page, 'beside'), keyed) && await page.evaluate(`document.activeElement.matches('.demo-beside input') && document.querySelector('.demo-beside .dotab-float__grip').getAttribute('aria-label') === '창 위치와 크기'`));
    await speak('en');
    await page.frames();
    await page.viewport(900, 600);
    const pushed = await rect(page, 'beside');
    await page.viewport(1440, 900);
    rec.check('floating.shrunk', 'a smaller page pushes it inside, and it returns with a larger one', pushed.x === 580 && pushed.y === 344 && same(await rect(page, 'beside'), keyed), pushed);
    await page.viewport(700, 900);
    const narrow = await rect(page, 'beside');
    await drag(page, await at(page, 'beside', '.dotab-float__title'), 0, -200);
    rec.check('floating.narrow', 'on a narrow page it is as wide as the page and stays where it is, without a grip', narrow.x === 0 && narrow.w === 700 && same(await rect(page, 'beside'), narrow) && await page.evaluate(`document.querySelector('.demo-beside .dotab-float__grip').getClientRects().length === 0`), narrow);
    await page.viewport(1440, 900);
    await page.evaluate(`document.documentElement.dataset.theme = 'light'`);
    await page.shot('floating-beside-light');
    await page.evaluate(`document.querySelector('[data-testid="controls-beside-back"]').click()`);
    await page.frames();
    rec.check('floating.unplaced', 'its place given up, it stands in its corner in its own size again', same(await rect(page, 'beside'), beside), await rect(page, 'beside'));
    await page.media('print');
    rec.check('floating.print', 'on paper there is no floating window', await page.evaluate(`document.querySelector('.demo-beside').getClientRects().length === 0`));
    await page.media('');
    await page.evaluate(`document.querySelector('.demo-beside .dotab-window__control').focus()`);
    await page.press('Enter');
    await page.frames();
    rec.check('floating.given-back', 'closed by its mark, a window beside the page gives the keyboard back to what opened it', await page.evaluate(`!document.querySelector('.demo-beside') && document.activeElement.dataset.testid === 'controls-beside-open'`), await page.evaluate('document.activeElement.outerHTML.slice(0, 120)'));
    quiet(page, 'floating');
    const asked = await show(undefined, '/?autofocus');
    await press(asked, 'dialog');
    const first = await asked.evaluate('document.activeElement.textContent');
    await asked.press('Escape');
    await asked.frames();
    rec.check('floating.autofocus', 'a later field that asks for the focus has it, and the keyboard goes back all the same', first === 'Close it' && await asked.evaluate(`document.activeElement.dataset.testid === 'controls-dialog-open'`), first);
    await asked.close();
    await page.close();

    const finger = await show({ width: 1000, height: 800, touch: true });
    await press(finger, 'beside');
    const before = await rect(finger, 'beside');
    const [x, y] = await at(finger, 'beside', '.dotab-float__title');
    await finger.swipe([x, y], [x - 60, y - 40], [x - 120, y - 80]);
    const after = await rect(finger, 'beside');
    rec.check('floating.touch', 'a finger on the bar moves it', after.x === before.x - 120 && after.y === before.y - 80, [before, after]);
    // The phone turned round, both ways: the bar stays on the page, whatever the window's place was.
    const turned = [];
    for (const [w, h] of [[390, 800], [800, 390], [390, 800], [1000, 800]]) {
      await finger.viewport(w, h);
      turned.push([w, h, await finger.evaluate(`dt.box(document.querySelector('.demo-beside .dotab-float__bar'))`)]);
    }
    rec.check('floating.turned', 'on a phone turned round the bar is on the page, and the place comes back', turned.every(([w, h, bar]) => bar.x >= 0 && bar.y >= 0 && bar.x + bar.w <= w && bar.y + bar.h <= h) && same(await rect(finger, 'beside'), after), turned);
    await finger.close();

    // A page without React: two windows beside it, and a frame under and in them.
    const plain = await open('/vanilla.html');
    await plain.evaluate(`(() => {
      window.told = [];
      for (const name of ['one', 'two']) {
        const dialog = document.createElement('dialog');
        dialog.className = 'dotab-dialog';
        dialog.id = name;
        dialog.setAttribute('aria-labelledby', name + '-title');
        dialog.innerHTML = '<h2 class="dotab-dialog__title" id="' + name + '-title">Window ' + name + '</h2><iframe srcdoc="<p>A frame</p>"></iframe>';
        dialog.lastChild.style.cssText = 'display:block;width:100%;height:120px;border:0';
        document.body.append(dialog);
      }
      const under = Object.assign(document.createElement('iframe'), { srcdoc: '<p>Under</p>' });
      under.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:20;background:white';
      document.body.append(under);
      window.floats = {
        one: plainDemo.floatWindow(document.getElementById('one'), { size: { width: 400, height: 300 }, place: { x: 100, y: 100, width: null, height: null }, onPlace: (place) => told.push(place) }),
        two: plainDemo.floatWindow(document.getElementById('two'), { size: { width: 400, height: 300 }, place: { x: 300, y: 200, width: null, height: null } }),
      };
    })()`);
    await sleep(200);
    const box = (id) => plain.evaluate(`dt.box(document.getElementById('${id}'))`);
    const front = () => plain.evaluate(`document.elementFromPoint(420, 280).closest('dialog')?.id ?? document.elementFromPoint(420, 280).nodeName`);
    const byDefault = await front();
    await plain.mouse('mousePressed', 130, 112);
    await plain.mouse('mouseReleased', 130, 112);
    await plain.frames();
    rec.check('floating.order', 'of two windows the one opened last is in front, then the one pressed last, below the menus of the desk', byDefault === 'two' && (await front()) === 'one' && await plain.evaluate(`[...document.querySelectorAll('dialog')].every((d) => Number(getComputedStyle(d).zIndex) >= 30 && Number(getComputedStyle(d).zIndex) < 40)`), [byDefault, await front()]);
    rec.check('floating.pressed', 'a press that moves nothing is no new place', (await plain.evaluate('told.length')) === 0);
    const start = await box('one');
    await plain.mouse('mousePressed', 130, 112);
    for (const [px, py] of [[400, 300], [700, 600], [260, 190]]) await plain.mouse('mouseMoved', px, py);
    const across = await box('one');
    await plain.mouse('mouseMoved', -60, 950);
    const past = await box('one');
    await plain.mouse('mouseReleased', -60, 950);
    await plain.mouse('mouseMoved', 600, 400, 0);
    await plain.frames();
    rec.check('floating.frames', 'a drag goes on over the frames under it and in it', across.x === start.x + 130 && across.y === start.y + 78, [start, across]);
    rec.check('floating.let-go', 'let go outside the page it ends: the window follows nothing any more and its place is told once', past.x === 0 && past.y === 600 && same(await box('one'), past) && (await plain.evaluate('told.length')) === 1, [past, await box('one')]);
    const lost = [];
    const barOf = async (what) => {
      const bar = await plain.evaluate(`({ ...dt.box(document.querySelector('#one .dotab-dialog__title')), wide: innerWidth, high: innerHeight })`);
      if (bar.x < 0 || bar.y < 0 || bar.x + bar.w > bar.wide || bar.y + bar.h > bar.high) lost.push([what, bar]);
    };
    for (const place of ['null', '{ x: 5000, y: 5000, width: null, height: null }', '{ x: -900, y: -900, width: 3000, height: 3000 }', '{ x: 900, y: 700, width: 420, height: 560 }']) {
      await plain.evaluate(`floats.one.setPlace(${place})`);
      // A smaller page is what a larger zoom is to it.
      for (const [w, h] of [[1440, 900], [960, 600], [720, 450], [480, 300], [1440, 900]]) {
        await plain.viewport(w, h);
        await barOf([place, w, h]);
      }
    }
    await plain.evaluate(`floats.one.stop(); document.getElementById('one').close(); window.floats.one = plainDemo.floatWindow(document.getElementById('one'), { start: 'corner', size: { width: 420, height: 560 } })`);
    for (const [w, h] of [[1440, 900], [800, 560], [800, 400]]) {
      await plain.viewport(w, h);
      await barOf(['corner', w, h]);
    }
    rec.check('floating.bar', 'whatever the place, and however small the page becomes, the title bar is on the page', lost.length === 0, lost);
    await plain.evaluate(`document.getElementById('one').close()`);
    await plain.frames();
    rec.check('floating.closed', 'a dialog that closes keeps nothing of what was added to it', await plain.evaluate(`document.querySelectorAll('#one > *').length === 2 && document.getElementById('one').className === 'dotab-dialog' && document.getElementById('one').style.length === 0`));
    // One whose program opens it again from its own close event, as for a question that must be answered.
    const again = await plain.evaluate(`(async () => {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = '<div class="dotab-float__bar">Answer</div>';
      document.body.append(dialog);
      let left = 1;
      dialog.addEventListener('close', () => { if (left-- > 0) plainDemo.floatWindow(dialog, { modal: true }); });
      plainDemo.floatWindow(dialog, { modal: true });
      dialog.close();
      await new Promise((done) => setTimeout(done, 100));
      const seen = [dialog.open, dialog.querySelectorAll('.dotab-float__grip').length];
      dialog.close();
      dialog.remove();
      return seen;
    })()`);
    rec.check('floating.again', 'opened again as it closes it floats again, with one grip', same(again, [true, 1]), again);
    // Closed and opened, or taken out and put back, in one task: its close is not told yet.
    const reopened = await plain.evaluate(`(async () => {
      const make = () => { const d = document.createElement('dialog'); d.innerHTML = '<div class="dotab-float__bar">Again</div><button>One</button>'; document.body.append(d); return d; };
      const later = () => new Promise((done) => setTimeout(done, 80));
      const seen = [], look = (d, modal) => seen.push([d.open, d.matches(':modal') === modal, d.querySelectorAll('.dotab-float__grip').length].join());
      for (const shut of [(d) => d.close(), (d) => d.removeAttribute('open'), (d) => { d.remove(); document.body.append(d); }]) {
        const d = make();
        plainDemo.floatWindow(d, { modal: true });
        shut(d);
        plainDemo.floatWindow(d, { modal: true });
        await later();
        look(d, true);
        plainDemo.floatWindow(d, { modal: false });
        await later();
        look(d, false);
        d.close();
        await later();
        d.remove();
      }
      return seen;
    })()`);
    rec.check('floating.reopened', 'closed or taken out and opened again at once it is open, modal or not as asked, with one grip', reopened.length === 6 && reopened.every((one) => one === 'true,true,1'), reopened);
    // The bar's own controls, a place that is none, the first focus, two fingers, a close in mid-drag.
    await plain.evaluate(`(() => {
      const d = document.createElement('dialog');
      d.id = 'three';
      d.innerHTML = '<div class="dotab-float__bar"><label id="tick"><input type="checkbox" tabindex="-1"> Keep</label><span role="button" id="role">Act</span><h2 tabindex="-1">Name</h2></div><div class="dotab-float__body"><p>One</p><div id="fill">Two</div></div>';
      d.querySelector('#role').addEventListener('click', () => { window.acted = true; });
      d.querySelector('#fill').style.cssText = 'flex: 1';
      document.body.append(d);
      window.places = [];
      window.three = plainDemo.floatWindow(d, { place: { x: 'a', y: NaN }, size: { width: 400, height: 300 }, onPlace: (place) => places.push(place) });
    })()`);
    await plain.frames();
    const unasked = await box('three');
    const spot = (selector) => plain.evaluate(`(() => { const r = document.querySelector('#three ${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    rec.check('floating.no-place', 'what is no place leaves it where it opens', near(unasked.x * 2 + unasked.w, 800, 2) && unasked.w === 400 && unasked.h === 300, unasked);
    await plain.evaluate(`three.setPlace({ x: 10, y: 10, width: 30, height: 20 })`);
    const least = await box('three');
    rec.check('floating.least', 'a place smaller than the least size is drawn no smaller than what it holds needs', least.w >= 100 && least.h >= 60 && least.x === 10, least);
    await plain.evaluate('three.setPlace({ x: 40, y: 40, width: 400, height: 300 })');
    rec.check('floating.column', 'a part of the body with flex: 1 fills the window', await plain.evaluate(`(() => { const f = document.getElementById('fill').getBoundingClientRect(), d = document.getElementById('three').getBoundingClientRect(); return Math.abs(f.bottom - d.bottom) <= 1.5 && f.height > 180; })()`));
    for (const one of ['#tick', '#role']) {
      const [cx, cy] = await spot(one);
      await plain.mouse('mousePressed', cx, cy);
      await plain.mouse('mouseMoved', cx + 1, cy);
      await plain.mouse('mouseReleased', cx + 1, cy);
    }
    rec.check('floating.controls', 'a label and a role="button" in the bar take their presses, and move nothing', await plain.evaluate(`document.querySelector('#tick input').checked && window.acted === true && places.length === 0`));
    const [hx, hy] = await spot('h2');
    await plain.mouse('mousePressed', hx, hy);
    await plain.mouse('mouseMoved', hx + 30, hy + 20);
    // A second pointer on the grip meanwhile.
    await plain.evaluate(`document.querySelector('#three .dotab-float__grip').dispatchEvent(new PointerEvent('pointerdown', { pointerId: 77, button: 0, bubbles: true, cancelable: true, clientX: 400, clientY: 300 }))`);
    await plain.mouse('mouseMoved', hx + 60, hy + 40);
    const alone = await box('three');
    await plain.evaluate(`document.getElementById('three').close()`);
    await sleep(80);
    await plain.mouse('mouseReleased', hx + 60, hy + 40);
    rec.check('floating.two-fingers', 'a second finger moves nothing while the first does', same(alone, { x: 100, y: 80, w: 400, h: 300 }), alone);
    rec.check('floating.closed-in-hand', 'closed in the middle of a drag it still tells its place, once', same(await plain.evaluate('places'), [{ x: 100, y: 80, width: 400, height: 300 }]), await plain.evaluate('places'));
    const bare = await plain.evaluate(`(async () => {
      const d = document.createElement('dialog');
      d.innerHTML = '<div class="dotab-float__bar">Wait</div>';
      document.body.append(d);
      plainDemo.floatWindow(d, { modal: true });
      const on = document.activeElement === d;
      d.remove();
      await new Promise((done) => setTimeout(done, 200));
      return [on, d.classList.contains('dotab-float')];
    })()`);
    rec.check('floating.first-focus', 'a modal window without a control takes the keyboard itself, not its grip', bare[0] === true, bare);
    rec.check('floating.removed', 'one taken out of the page while open is let go at once', bare[1] === false, bare);
    // Modal, its dimming is the program's to set.
    const dim = await plain.evaluate(`(() => {
      const dialog = document.getElementById('one'), ground = () => getComputedStyle(dialog, '::backdrop').backgroundColor;
      plainDemo.floatWindow(dialog, { modal: true });
      const own = ground();
      document.documentElement.style.setProperty('--dotab-float-overlay', 'transparent');
      return [own, ground()];
    })()`);
    rec.check('floating.dim', 'how far a modal one dims the page is a token', dim[0] === 'rgba(0, 0, 0, 0.15)' && dim[1] === 'rgba(0, 0, 0, 0)', dim);
    rec.check('floating.grip', 'the grip has a name for a screen reader', (await plain.accessibleName(`document.querySelector('#one .dotab-float__grip')`)) === 'Place and size of the window');
    quiet(plain, 'floating.plain');
    await plain.close();

    const barred = await startChrome({ scrollbars: true });
    const wide = await barred.newPage();
    await wide.navigate(`${demo.base}/vanilla.html`);
    // A window that scrolls: moved it keeps its scroll, and its handles leave its bar and what it holds alone.
    await wide.evaluate(`(() => {
      const d = document.createElement('dialog');
      d.id = 'long';
      d.innerHTML = '<div class="dotab-float__bar"><h2>Long</h2><button id="mark">x</button></div><div class="dotab-float__body"><p>' + 'A line of words. '.repeat(24) + '</p></div>';
      d.querySelector('#mark').style.cssText = 'margin: 0 -4px 0 auto; align-self: stretch; width: 24px';
      document.body.append(d);
      plainDemo.floatWindow(d, { min: { width: 200, height: 240 }, place: { x: 60, y: 60, width: 600, height: null } });
    })()`);
    await wide.frames();
    const pull = async (from, dx, dy) => {
      const [px, py] = await wide.evaluate(`(() => { const r = document.querySelector('#long ${from}').getBoundingClientRect(); return [r.x + 6, r.y + 6]; })()`);
      await wide.mouse('mousePressed', px, py);
      for (const part of [0.3, 0.6, 1]) await wide.mouse('mouseMoved', px + dx * part, py + dy * part);
      await wide.mouse('mouseReleased', px + dx, py + dy);
      await wide.frames();
    };
    await pull('.dotab-float__grip', -350, 0);
    await wide.evaluate(`document.querySelector('#long .dotab-float__body').scrollTop = 30`);
    const kept = () => wide.evaluate(`[document.querySelector('#long .dotab-float__body').scrollTop, ...Object.values(dt.box(document.getElementById('long')))]`);
    const held = await kept();
    await pull('h2', 20, 20);
    const carried = await kept();
    rec.check('floating.scroll', 'a low window that is moved keeps its scroll', held[4] < 240 && held[0] === 30 && carried[0] === 30 && carried[1] === held[1] + 20, [held, carried]);
    const over = await wide.evaluate(`(() => {
      const d = document.getElementById('long'), b = d.querySelector('.dotab-float__body'), r = b.getBoundingClientRect(), m = document.getElementById('mark').getBoundingClientRect(), bar = b.offsetWidth - b.clientWidth, wrong = [];
      const ours = (x, y, inside) => { const hit = document.elementFromPoint(x, y); if (hit !== inside) wrong.push([Math.round(x), Math.round(y), hit?.className]); };
      for (let y = r.top + 1; y < r.bottom; y += 2) for (const x of [r.right - 1, r.right - bar / 2, r.right - bar + 1]) ours(x, y, b);
      for (let y = m.top + 0.5; y < m.bottom; y += 2) for (const x of [m.left + 1, m.right - 1]) ours(x, y, document.getElementById('mark'));
      return { bar, wrong };
    })()`);
    rec.check('floating.clear', 'neither an edge nor the grip lies over the scrollbar or a control at the window\'s edge', over.bar >= 10 && over.wrong.length === 0, over);
    quiet(wide, 'floating.scrollbars');
    await barred.stop();
  },

  /* ── The bottom bar ────────────────────────────────────────────────────────────────────── */
  async bottombar() {
    const BAR = `document.querySelector('.dotab-bottombar')`, MORE = `document.querySelector('.dotab-bottombar__more')`, LIST = `document.querySelector('.dotab-bottombar__list')`;
    const item = (text, where = '.dotab-bottombar__groups') => `dt.all('${where} .dotab-bottombar__item').find((i) => i.textContent.includes(${JSON.stringify(text)}))`;
    const give = async (page, figures) => { await page.evaluate(`demoFigures(${JSON.stringify(figures)})`); await page.frames(); };
    const read = (page) => page.evaluate(`(() => {
      const exact = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, foot: r.bottom, w: r.width }; };
      const bar = ${BAR}, more = ${MORE};
      const groups = dt.all('.dotab-bottombar__groups > *').map((g) => ({ name: g.getAttribute('aria-label'), seen: getComputedStyle(g).visibility !== 'hidden', ...exact(g) }));
      return { bar: exact(bar), groups, seen: groups.filter((g) => g.seen).map((g) => g.name), more: getComputedStyle(more).visibility === 'hidden' ? null : exact(more), said: more.getAttribute('aria-label'), count: more.textContent,
        content: exact(document.querySelector('.dotab-frame__content')), plane: exact(document.querySelector('.dotab-plane')), inner: [innerWidth, innerHeight], scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight] };
    })()`);

    // A program without the bar, and the same with it.
    const size = { width: 1600, height: 800 };
    const plain = await open('/', size);
    const without = await plain.evaluate(`({ bar: ${BAR} !== null, children: [...document.querySelector('.dotab-frame').children].map((c) => c.className), content: dt.box(document.querySelector('.dotab-frame__content')), plane: dt.box(document.querySelector('.dotab-plane')), inner: [innerWidth, innerHeight] })`);
    rec.check('bottombar.none', 'a program that gives no bar has the frame it had: the top bar of 48 pixels, the content to the foot of the window with its 10 and 12 pixels round the desk and the edge of one it draws itself, and nothing else',
      !without.bar && same(without.children, ['dotab-frame__skip-link', 'dotab-topbar', 'dotab-frame__content'])
        && same(without.content, { x: 0, y: 48, w: 1600, h: 752 }) && same(without.plane, { x: 13, y: 59, w: 1574, h: 730 }), without);
    quiet(plain, 'bottombar.none');
    await plain.close();

    const page = await open('/?bar=still', { ...size, bar: true });
    const wide = await read(page);
    rec.check('bottombar.thin', 'the bar is 25 pixels high at the foot of the window, a little over half the top bar, and the desk above it loses that and no more',
      wide.bar.x === 0 && wide.bar.w === 1600 && wide.bar.y === 775 && wide.bar.foot === 800 && wide.content.foot === 775 && wide.plane.y === 59 && wide.plane.foot === 764 && same(wide.scroll, wide.inner), wide);
    rec.check('bottombar.all', 'where every group fits all stand in their order, and there is no button for more', same(wide.seen, ['Line 1', 'Line 2', 'Line 3', 'Network', 'This PC', 'Disk']) && wide.more === null, [wide.seen, wide.more]);

    for (const [theme, ground] of [['dark', 'rgb(16, 20, 26)'], ['light', 'rgb(255, 255, 255)']]) {
      const drawn = await page.evaluate(`(() => { document.documentElement.dataset.theme = ${JSON.stringify(theme)}; const ink = (e) => getComputedStyle(e).color; return { ground: getComputedStyle(${BAR}).backgroundColor, value: ink(document.querySelector('.dotab-bottombar__value')), main: ink(document.querySelector('.dotab-frame')) }; })()`);
      rec.check(`bottombar.${theme}`, `the bar takes the ${theme} theme: its raised ground and the main ink for a figure`, drawn.ground === ground && drawn.value === drawn.main, drawn);
      await page.shot(`bottombar-${theme}`);
    }
    await page.evaluate(`document.documentElement.dataset.theme = 'dark'`);

    // Figures that change.
    const cells = `dt.all('.dotab-bottombar__groups :is(.dotab-bottombar__label, .dotab-bottombar__unit, .dotab-bottombar__mark)').map((e) => [e.getBoundingClientRect().x, e.getBoundingClientRect().width])`;
    await give(page, { sent: [1.1, 0, 3], received: [0, 1, 2], signal: -41, load: 7, memory: 9, free: 1 });
    const low = await page.evaluate(cells);
    await give(page, { sent: [888.8, 100, null], received: [947.3, null, 200], signal: -78, load: 100, memory: 100, free: 888 });
    const high = await page.evaluate(cells);
    rec.check('bottombar.still', 'from the shortest figure to the longest, to another state and to none at all, nothing on the bar moves', low.length > 15 && low.flat().every((at, index) => near(at, high.flat()[index], 0.01)), { low, high });

    const nothing = await page.evaluate(`(() => { const i = ${item('No value')}; return { value: i.querySelector('.dotab-bottombar__value').textContent, unit: getComputedStyle(i.querySelector('.dotab-bottombar__unit')).visibility, said: i.querySelector('.dotab-bottombar__said').textContent }; })()`);
    rec.check('bottombar.nothing', 'a figure the program does not have is a dash without its unit, and is read as no value', same(nothing, { value: '\u2013', unit: 'hidden', said: 'Received, No value, What line 2 receives each second' }), nothing);

    const marks = {};
    for (const load of [50, 85, 99]) {
      await give(page, { load });
      marks[load] = await page.evaluate(`(() => { const i = ${item('Load')}; return [i.querySelector('.dotab-bottombar__mark').textContent, getComputedStyle(i.querySelector('.dotab-bottombar__value')).color]; })()`);
      marks[load].push(await page.accessibleName(item('Load')));
    }
    rec.check('bottombar.states', 'a state is a mark of its own shape, an ink and a word: the item is named by its label, value, unit and state in that order',
      new Set(Object.values(marks).map(([mark]) => mark)).size === 3 && new Set(Object.values(marks).map(([, ink]) => ink)).size === 3
        && same(Object.values(marks).map(([, , name]) => name), ['Load, 50 %, Good', 'Load, 85 %, Warning', 'Load, 99 %, Danger']), marks);

    const spoken = await page.evaluate(`({ tag: ${BAR}.tagName, parent: ${BAR}.parentElement.className, name: ${BAR}.getAttribute('aria-label'), live: dt.all('.dotab-bottombar, .dotab-bottombar *').filter((e) => e.matches('[aria-live], [role="status"], [role="alert"], [role="log"], [role="timer"]')).length, above: ${BAR}.closest('[aria-live]') !== null, groups: dt.all('.dotab-bottombar__group').map((g) => g.getAttribute('role')), loose: dt.all('.dotab-bottombar__item > *').filter((e) => !e.matches('.dotab-bottombar__said') && e.getAttribute('aria-hidden') !== 'true').length })`);
    rec.check('bottombar.spoken', 'the bar is a landmark with the name the program gave, its groups are named groups, each item has one text to read, and nothing of it is a live region',
      spoken.tag === 'FOOTER' && spoken.parent === 'dotab-frame' && spoken.name === 'Live figures' && spoken.live === 0 && !spoken.above && spoken.groups.every((role) => role === 'group') && spoken.loose === 0, spoken);

    // Room running out: the least priority first, of equals the last; one line at every width.
    await give(page, { sent: [12, 3, null], received: [90, 5, null], load: 40, signal: -50 });
    const kept = { 1280: ['Line 1', 'Line 2', 'Line 3', 'This PC'], 800: ['Line 1', 'This PC'], 600: ['Line 1', 'This PC'], 360: ['This PC'] };
    for (const [width, names] of Object.entries(kept)) {
      await page.viewport(Number(width), 800);
      const seen = await read(page);
      const standing = seen.groups.filter((g) => g.seen);
      rec.check(`bottombar.${width}`, `at ${width} pixels the groups of least priority are behind "+${6 - names.length}", the others stand whole on one line beside it, the bar is as high as ever and the page does not scroll`,
        same(seen.seen, names) && seen.count === `+${6 - names.length}` && seen.said === `More groups: ${6 - names.length}`
          && standing.every((g) => g.y === 776 && g.foot === 800 && g.x >= 0 && g.right <= seen.more.x + 0.5) && seen.more.right === Number(width)
          && seen.bar.y === 775 && seen.bar.foot === 800 && seen.content.foot === 775 && seen.scroll[0] <= seen.inner[0] && seen.scroll[1] <= seen.inner[1], seen);
      await page.shot(`bottombar-${width}`);
    }

    // What is put away still says that something is wrong, and room that comes back is used at once.
    await page.viewport(360, 800);
    await give(page, { signal: -77, sent: [12, 3, null], received: [90, 5, null] });
    const warned = await read(page);
    rec.check('bottombar.more-warns', 'the button carries the mark and the word of the worst state among the groups it lists, though no size changed', warned.count === '\u25B2+5' && warned.said === 'More groups: 5, Warning', [warned.count, warned.said]);
    await page.viewport(800, 800);
    const five = (await read(page)).seen;
    await give(page, { sent: [12], received: [90] });
    const fewer = (await read(page)).seen;
    rec.check('bottombar.room-back', 'a group the program takes away leaves its room to the next', same(five, ['Line 1', 'This PC']) && same(fewer, ['Line 1', 'Network', 'This PC', 'Disk'].filter((name) => fewer.includes(name))) && fewer.length > five.length, [five, fewer]);
    await give(page, { sent: [12, 3, null], received: [90, 5, null], signal: -50 });

    // The list, by the keyboard.
    const focus = () => page.evaluate(`(() => { const e = document.activeElement; return e === ${MORE} ? 'more' : e === ${LIST} ? 'the list' : e.querySelector('.dotab-bottombar__said')?.textContent ?? e.className; })()`);
    const order = await page.evaluate(`(() => { ${item('Load')}.focus(); return true; })()`);
    await page.press('Tab');
    const next = await focus();
    await page.press('Enter');
    await page.waitFor('the list', `${LIST} !== null`);
    await page.frames();
    const opened = await page.evaluate(`({ role: ${LIST}.getAttribute('role'), name: ${LIST}.getAttribute('aria-label'), expanded: ${MORE}.getAttribute('aria-expanded'), groups: dt.all('.dotab-bottombar__group', ${LIST}).map((g) => g.getAttribute('aria-label')), ...dt.box(${LIST}), inside: innerWidth, bar: dt.box(${BAR}).y, items: dt.all('.dotab-bottombar__item', ${LIST}).map((i) => dt.box(i).h) })`);
    const first = await focus();
    rec.check('bottombar.list', 'Tab goes from an item to the button, Enter opens the groups put away as a list above the bar, inside the window, with the keyboard on the first thing to press',
      order && next === 'more' && first === 'Signal, -50 dBm, Good' && opened.role === 'dialog' && opened.name === 'More groups: 4' && opened.expanded === 'true' && same(opened.groups, ['Line 2', 'Line 3', 'Network', 'Disk'])
        && opened.x >= 4 && opened.x + opened.w <= opened.inside && opened.y >= 0 && opened.y + opened.h <= opened.bar + 1 && opened.items.every((h) => h >= 24), { next, first, opened });
    await page.shot('bottombar-list');
    await give(page, { sent: [12, 77.7, null], received: [90, 5, null], signal: -49 });
    rec.check('bottombar.list-lives', 'the figures in the open list go on changing', await page.evaluate(`${LIST}.textContent.includes('77.7') && ${LIST}.textContent.includes('-49')`), await page.evaluate(`${LIST}.textContent`));
    await page.press('Escape');
    await page.frames();
    const escaped = [await page.evaluate(`${LIST} === null`), await focus()];
    await page.press('Enter');
    await page.frames();
    await page.press('Tab');
    await page.frames();
    const tabbed = [await page.evaluate(`${LIST} === null`), await focus()];
    rec.check('bottombar.list-closes', 'Escape closes the list and gives the keyboard back to the button; Tab closes it and goes on from there', same(escaped, [true, 'more']) && tabbed[0] && tabbed[1] !== 'Signal, -49 dBm, Good' && !tabbed[1].includes('bottombar__item'), { escaped, tabbed });

    await page.evaluate(`${MORE}.focus()`);
    await page.press('Enter');
    await page.frames();
    await page.press('Enter');
    await page.frames();
    const pressed = await page.evaluate(`({ closed: ${LIST} === null, front: dt.tab('Tasks').getAttribute('aria-selected') })`);
    rec.check('bottombar.list-press', 'Enter on an item of the list does what the program gave it and closes the list', same(pressed, { closed: true, front: 'true' }), pressed);

    const clickMore = async () => { const at = await page.evaluate(`dt.box(${MORE})`); await page.mouse('mousePressed', at.x + 20, at.y + 12); await page.mouse('mouseReleased', at.x + 20, at.y + 12); await page.frames(); return page.evaluate(`${LIST} !== null`); };
    const turns = [await clickMore(), await clickMore(), await clickMore()];
    await page.mouse('mousePressed', 300, 300);
    await page.mouse('mouseReleased', 300, 300);
    await page.frames();
    turns.push(await page.evaluate(`${LIST} !== null`), await clickMore());
    await page.viewport(790, 800);
    turns.push(await page.evaluate(`${LIST} !== null`));
    rec.check('bottombar.mouse', 'a press of the button opens the list and another closes it, as a press elsewhere and a window of another size do', same(turns, [true, false, true, false, true, false]), turns);

    // What is pressed on the bar itself.
    await page.evaluate(`${item('Load')}.click()`);
    await page.frames();
    const target = await page.evaluate(`({ about: dt.tab('About') !== null, button: ${item('Load')}.tagName, text: ${item('Memory')}.tagName, box: dt.box(${item('Load')}), tip: ${item('Load')}.title })`);
    rec.check('bottombar.item', 'an item with an action is a button of at least 24 by 24 pixels that does it; one without is plain text', target.about && target.button === 'BUTTON' && target.text === 'SPAN' && target.box.w >= 24 && target.box.h >= 24 && target.tip === 'Opens what this desk is', target);

    const words = {};
    for (const locale of ['en', 'ko', 'vi', 'uz', 'kk']) {
      await page.evaluate(`dt.setValue(document.querySelector('.dotab-locale-switch select'), ${JSON.stringify(locale)})`);
      await page.frames();
      words[locale] = [await page.evaluate(`${MORE}.getAttribute('aria-label')`), await page.accessibleName(item('Load'))];
    }
    rec.check('bottombar.words', "the library's words on the bar follow the interface's language, all five", new Set(Object.values(words).map(([more]) => more)).size === 5 && new Set(Object.values(words).map(([, name]) => name)).size === 5, words);

    await page.evaluate(`dt.rules(':root { --dotab-bottombar-height: 33px; }')`);
    await page.frames();
    const taller = await read(page);
    rec.check('bottombar.token', 'a program that sets the height gets it, and the desk ends above it', taller.bar.y === 767 && taller.bar.foot === 800 && taller.content.foot === 767, taller);
    await page.media('print');
    const printed = await page.evaluate(`getComputedStyle(${BAR}).display`);
    await page.media('');
    rec.check('bottombar.print', 'the bar is not printed, and is as it was afterwards', printed === 'none' && same((await read(page)).seen, taller.seen), printed);
    quiet(page, 'bottombar');
    await page.close();

    // Left to itself the demo's figures change each second.
    const running = await open('/', { ...size, bar: true });
    const now = () => running.evaluate(`dt.all('.dotab-bottombar__groups .dotab-bottombar__value').map((v) => v.textContent).join()`);
    const before = await now();
    rec.check('bottombar.runs', "the demo's figures change by themselves", await running.settles(`dt.all('.dotab-bottombar__groups .dotab-bottombar__value').map((v) => v.textContent).join() !== ${JSON.stringify(before)}`), before);
    quiet(running, 'bottombar.runs');
    await running.close();

    // Written by hand, as the look's document has it: no script puts a group away, and none is cut.
    const byHand = await open('/vanilla.html', { width: 600, height: 800 });
    const markup = /<footer class="dotab-bottombar"[\s\S]*?<\/footer>/.exec(readFileSync(new URL('../../docs/look.md', import.meta.url), 'utf8'))[0];
    await byHand.evaluate(`document.querySelector('.dotab-frame').insertAdjacentHTML('beforeend', ${JSON.stringify(markup)})`);
    const hand = [];
    for (const width of [600, 200]) {
      await byHand.viewport(width, 800);
      hand.push(await byHand.evaluate(`(() => { const bar = ${BAR}.getBoundingClientRect(), on = dt.all('.dotab-bottombar__group').map((g) => g.getBoundingClientRect()).filter((r) => r.y < bar.bottom); return { h: bar.height, foot: bar.bottom, on: on.length, whole: on.every((r) => r.right <= innerWidth), scrolls: document.documentElement.scrollHeight > innerHeight, content: dt.box(document.querySelector('.dotab-frame__content')).h + dt.box(document.querySelector('.dotab-frame__content')).y }; })()`));
    }
    rec.check('bottombar.by-hand', "the markup of the look's document makes the same bar in a page without React, where a group that does not fit is left out whole and adds nothing to the page",
      hand.every((seen) => seen.h === 25 && seen.foot === 800 && seen.whole && !seen.scrolls && near(seen.content, 775)) && hand[0].on === 2 && hand[1].on === 1, hand);
    quiet(byHand, 'bottombar.by-hand');
    await byHand.close();
  },

  /* ── The bottom bar as what it holds comes and goes ────────────────────────────────────── */
  async barchanges() {
    const MORE = `document.querySelector('.dotab-bottombar__more')`, LIST = `document.querySelector('.dotab-bottombar__list')`;
    const page = await open('/?bar=still', { width: 600, height: 800, bar: true });
    /** A group some 210 pixels wide with one item to press, of which two stand in 600 pixels. */
    const one = (name, more = {}) => ({ name, items: [{ label: `${name}1`, value: 1, reserve: '0'.repeat(20), press: true }], ...more });
    const give = async (...groups) => { await page.evaluate(`demoGroups(${JSON.stringify(groups)})`); await page.frames(); };
    const focus = () => page.evaluate(`(() => { const e = document.activeElement; return e === document.body ? 'nowhere' : e === ${MORE} ? 'more' : e === ${LIST} ? 'the list' : e.matches('.dotab-bottombar') ? 'the bar' : e.id !== '' ? e.id : e.querySelector('.dotab-bottombar__said')?.textContent ?? e.className; })()`);
    const listed = () => page.evaluate(`${LIST} === null ? null : dt.all('.dotab-bottombar__group', ${LIST}).map((g) => g.getAttribute('aria-label'))`);
    const standing = () => page.evaluate(`dt.all('.dotab-bottombar__groups > *').filter((g) => getComputedStyle(g).visibility !== 'hidden').map((g) => g.getAttribute('aria-label'))`);
    const openList = async () => { await page.evaluate(`${MORE}.focus()`); await page.press('Enter'); await page.frames(); };
    await page.evaluate(`(() => { window.heard = []; addEventListener('demo-press', (e) => heard.push(e.detail)); const field = document.createElement('input'); field.id = 'field'; document.querySelector('main').append(field); })()`);

    // The list was open as the last group came back to the bar; later, one goes again.
    await give(one('A'), one('B'), one('C'), one('D'));
    await openList();
    const wasOpen = await listed();
    await give(one('A'), one('B'));
    await page.evaluate(`document.getElementById('field').focus()`);
    await page.type('a');
    await give(one('A'), one('B'), one('C'), one('D'));
    await page.type('b');
    await page.press('Enter');
    const typed = { list: await listed(), focus: await focus(), text: await page.evaluate(`document.getElementById('field').value`), heard: await page.evaluate('heard') };
    rec.check('barchanges.stays-closed', 'a list that went as every group fitted does not open again by itself: what is typed goes on into its field, and Enter presses nothing on the bar',
      same(wasOpen, ['C', 'D']) && same(typed, { list: null, focus: 'field', text: 'ab', heard: [] }), { wasOpen, typed });

    // The keyboard is on something of the bar that goes.
    await give(one('A'), one('B'), one('C'), one('D'));
    await openList();
    const on = await focus();
    await give(one('A'), one('B'), one('C', { priority: 1 }), one('D'));
    const back = [await focus(), (await listed()).sort()];
    await page.press('Escape');
    await page.frames();
    back.push(await focus(), await listed());
    rec.check('barchanges.focus-list', 'the item with the keyboard goes back to the bar while others stay listed: the list takes the keyboard, and Escape closes it',
      on === 'C1, 1' && same(back, ['the list', ['B', 'D'], 'more', null]), { on, back });
    await openList();
    await give(one('A'), one('C'), one('D'));
    const gone = [await focus(), await listed()];
    await give(one('A'), one('C'));
    gone.push(await focus());
    await give(one('A'), one('B'), one('C'), one('D'));
    await openList();
    await give(one('A'), one('B'));
    gone.push(await focus(), await listed());
    await give(one('A'), one('B'), one('C', { priority: 1 }), one('D'));
    await page.evaluate(`dt.all('.dotab-bottombar__groups .dotab-bottombar__item').find((i) => i.textContent.includes('A1')).focus()`);
    await give(one('A', { priority: -1 }), one('B'), one('C', { priority: 1 }), one('D'));
    gone.push(await focus());
    rec.check('barchanges.focus-kept', 'whatever goes with the keyboard on it, the keyboard is on the bar or its button, never on the body: the last of the list, the button itself, an item put away', !gone.includes('nowhere') && gone.at(-3) === 'the bar' && gone.at(-1) === 'more', gone);
    const two = { items: [...one('C').items, { label: 'C2', value: 2, press: true }] };
    await give(one('A'), one('B'), one('C', two), one('D'));
    await openList();
    await page.press('ArrowDown');
    const second = await focus();
    await give(one('A'), one('B'), one('C'), one('D'));
    rec.check('barchanges.focus-item', 'one item that goes from a group that stays leaves the keyboard to the list', second === 'C2, 2' && await focus() === 'the list', [second, await focus()]);
    await page.press('Escape');
    await page.evaluate(`document.activeElement.blur()`);
    await give(one('A'), one('B'), one('C'), one('D', { priority: 1 }));
    rec.check('barchanges.focus-untaken', 'a bar that has not the keyboard takes it from nobody as its groups come and go', await focus() === 'nowhere', await focus());

    // Under the property `zoom`.
    const zoomed = {};
    await page.viewport(1000, 600);
    for (const zoom of [1, 0.5, 2]) {
      for (const where of ['documentElement', 'querySelector(".dotab-bottombar")']) {
        await page.evaluate(`document.${where}.style.zoom = ${zoom}`);
        for (const count of [2, 3, 14]) {
          await give(...Array.from({ length: count }, (_, at) => ({ name: `G${at}`, items: [{ label: 'n', value: 1, reserve: '0'.repeat(count === 2 ? 4 : 16) }] })));
          const key = `${where.slice(0, 8)} ${zoom} ${count}`;
          zoomed[key] = await page.evaluate(`(() => {
            const r = (e) => e.getBoundingClientRect(), bar = r(document.querySelector('.dotab-bottombar')), groups = dt.all('.dotab-bottombar__groups > *');
            const on = groups.filter((g) => getComputedStyle(g).visibility !== 'hidden'), more = getComputedStyle(${MORE}).visibility !== 'hidden' ? r(${MORE}).width : 0, sum = (of) => of.reduce((all, g) => all + r(g).width, 0);
            return { dropped: on.filter((g) => r(g).top >= bar.bottom - 1).length, over: sum(on) + more > bar.width + 1, early: more > 0 && sum(groups) <= bar.width, lone: on.length < groups.length && more === 0, away: groups.length - on.length };
          })()`);
          if (zoomed[key].away > 0) {
            await openList();
            zoomed[key].list = await page.evaluate(`(() => { const r = ${LIST}.getBoundingClientRect(), b = document.querySelector('.dotab-bottombar').getBoundingClientRect(); return [r.left >= 0 && r.right <= innerWidth, r.top >= 0, Math.abs(r.bottom - b.top) <= 2.5]; })()`);
            await page.press('Escape');
            await page.frames();
          }
        }
        await page.evaluate(`document.${where}.style.zoom = ''`);
      }
    }
    await page.viewport(600, 800);
    rec.check('barchanges.zoom', 'under the property zoom, of the page or of the bar, no group drops out of sight without the button, none goes that would fit, and the list stands over the bar inside the window',
      Object.values(zoomed).every((seen) => seen.dropped === 0 && !seen.over && !seen.early && !seen.lone && (seen.list ?? []).every(Boolean)) && Object.values(zoomed).filter((seen) => seen.list).length >= 6, zoomed);

    // A list longer than its room, with nothing to press in it, or one thing.
    await page.viewport(300, 150);
    const scrolled = [];
    for (const press of [false, true]) {
      await give(...Array.from({ length: 14 }, (_, at) => ({ name: `Long group ${at}`, items: [{ label: 'n', value: at, press: press && at === 0, reserve: '0'.repeat(30) }] })));
      await openList();
      const top = () => page.evaluate(`${LIST}.scrollTop`);
      for (let times = 0; times < 6; times += 1) await page.press('ArrowDown');
      scrolled.push(await page.settles(`${LIST}.scrollTop > 100`), await top());
      await page.press('End');
      scrolled.push(await page.settles(`${LIST}.scrollTop + ${LIST}.clientHeight >= ${LIST}.scrollHeight - 1`));
      await page.press('Escape');
      await page.frames();
    }
    await page.viewport(600, 800);
    rec.check('barchanges.scroll', 'the arrows and End scroll a long list that has nothing else to go to', scrolled.filter((seen) => seen === false).length === 0, scrolled);

    // The order, in the list and on the bar.
    await give(one('A'), one('B'), one('C'), one('D'));
    await openList();
    await give(one('A', { priority: -1 }), one('B'), one('C'), one('D'));
    const inOrder = [await listed(), await focus()];
    await page.press('Escape');
    await page.frames();
    rec.check('barchanges.list-order', "a group put away while the list is open takes its place in the bar's order, and the keyboard stays where it was", inOrder[1] !== 'nowhere' && same(inOrder[0], ['A', 'D']), inOrder);
    await give(one('A'), one('B'), one('C'), one('D'));
    const firstTwo = await standing();
    await give(one('D'), one('C'), one('B'), one('A'));
    rec.check('barchanges.reordered', 'groups given in another order are fitted anew', same(firstTwo, ['A', 'B']) && same(await standing(), ['D', 'C']), [firstTwo, await standing()]);

    // A dialog opened by an item of the list, and another window in front.
    await give(one('A'), one('B'), one('C'), one('D'));
    await page.evaluate(`(() => { const d = document.createElement('dialog'); d.id = 'asks'; d.innerHTML = '<button id="yes">Yes</button>'; document.body.append(d); addEventListener('demo-press', () => d.showModal(), { once: true }); heard.length = 0; })()`);
    await openList();
    await page.press('Enter');
    await page.frames();
    const asks = [await focus(), await listed(), await page.evaluate('heard.join()')];
    await page.evaluate(`document.getElementById('asks').close()`);
    await page.frames();
    asks.push(await focus());
    await openList();
    await page.evaluate(`window.dispatchEvent(new Event('blur'))`);
    await page.frames();
    asks.push(await focus(), await listed());
    rec.check('barchanges.focus-returns', 'a dialog an item of the list opened gives the keyboard back to the button as it closes, and so does the list as another window comes in front', same(asks, ['yes', null, 'C1', 'more', 'more', null]), asks);

    // A figure that is lost, in a group put away.
    const lost = {};
    for (const state of ['ok', 'muted', 'warn', 'danger']) {
      await give(one('A'), one('B'), one('C', { items: [{ label: 'C1', value: null, state, reserve: '0'.repeat(20) }] }));
      lost[state] = await page.evaluate(`[${MORE}.textContent, ${MORE}.getAttribute('aria-label')]`);
    }
    rec.check('barchanges.lost', 'the button warns of a listed figure that is lost where the program gives it a state that warns, and not where it says ok',
      same(lost, { ok: ['+1', 'More groups: 1'], muted: ['+1', 'More groups: 1'], warn: ['\u25B2+1', 'More groups: 1, Warning'], danger: ['\u25C6+1', 'More groups: 1, Danger'] }), lost);

    // What a second of figures costs.
    const crowd = (value, state) => Array.from({ length: 8 }, (_, at) => ({ name: `G${at}`, items: [1, 2, 3].map((n) => ({ label: `n${n}`, value, state, reserve: '000' })) }));
    await give(...crowd(1, 'ok'));
    const reads = async (...groups) => { await page.evaluate(`(() => { const own = Element.prototype.getBoundingClientRect; window.reads = 0; Element.prototype.getBoundingClientRect = function () { window.reads += 1; return own.call(this); }; window.restore = () => { Element.prototype.getBoundingClientRect = own; }; })()`); await give(...groups); return page.evaluate('(restore(), reads)'); };
    const cost = { values: await reads(...crowd(222, 'ok')), states: await reads(...crowd(222, 'warn')) };
    rec.check('barchanges.cost', 'figures that change within their room have the bar measure nothing, and twenty-four that change their state have it measured once', cost.values === 0 && cost.states > 0 && cost.states <= 10, cost);

    // An earlier group of the open list goes, with the keyboard on a later one.
    await give(one('A'), one('B'), one('C'), one('D'), one('E'));
    await openList();
    await page.press('End');
    const onLast = await focus();
    await give(one('A'), one('B'), one('D'), one('E'));
    const earlier = [await focus(), await listed()];
    await page.press('Escape');
    await page.frames();
    earlier.push(await focus(), await listed());
    rec.check('barchanges.earlier-goes', 'an earlier group of the list goes: the keyboard stays on its item, and Escape closes the list', onLast === 'E1, 1' && same(earlier, ['E1, 1', ['D', 'E'], 'more', null]), { onLast, earlier });

    // Groups given in another order, with the keyboard on one of them: in the list, either way, and on the bar.
    const moved = [];
    await give(one('A'), one('B'), one('C'), one('D'), one('E'));
    await openList();
    await page.press('End');
    await give(one('A'), one('B'), one('E'), one('C'), one('D'));
    moved.push(await focus(), await listed());
    await give(one('A'), one('B'), one('D'), one('C'), one('E'));
    moved.push(await focus(), await listed());
    await page.press('Escape');
    await page.frames();
    for (const [name, groups] of [['A1', ['B', 'A', 'C']], ['B1', ['B', 'A', 'C']], ['A1', ['A', 'B', 'C']], ['B1', ['B', 'A', 'C']]]) {
      await page.evaluate(`dt.all('.dotab-bottombar__groups .dotab-bottombar__item').find((i) => i.textContent.includes('${name}')).focus()`);
      await give(...groups.map((group) => one(group)));
      moved.push(await focus());
    }
    rec.check('barchanges.moved', 'groups given in another order, in the list and on the bar, leave the keyboard on the item it was on', same(moved, ['E1, 1', ['E', 'C', 'D'], 'E1, 1', ['D', 'C', 'E'], 'A1, 1', 'B1, 1', 'A1, 1', 'B1, 1']), moved);

    // An item whose press the program takes away, on the bar and in the list.
    const still = (name) => ({ items: [{ ...one(name).items[0], press: false }] });
    const turned = [];
    await give(one('A'), one('B'), one('C'), one('D'));
    await page.evaluate(`dt.all('.dotab-bottombar__groups .dotab-bottombar__item').find((i) => i.textContent.includes('A1')).focus()`);
    await give(one('A', still('A')), one('B'), one('C'), one('D'));
    turned.push(await focus());
    await openList();
    turned.push(await focus());
    await give(one('A', still('A')), one('B'), one('C', still('C')), one('D'));
    turned.push(await focus());
    await page.press('Escape');
    await page.frames();
    turned.push(await focus());
    rec.check('barchanges.turned', 'an item that turns from a button into text leaves the keyboard to the button of the bar, or to the open list', same(turned, ['more', 'C1, 1', 'the list', 'more']), turned);

    quiet(page, 'barchanges');
    await page.close();
  },
};

const asked = process.argv.slice(2);
const unknownSuites = asked.filter((name) => !(name in suites));
if (unknownSuites.length > 0) {
  console.error(`no such suite: ${unknownSuites.join(', ')} (there are: ${Object.keys(suites).join(', ')})`);
  // The browser and the demo's server are up by now: left running they would keep this process alive for good.
  await chrome.stop();
  await demo.stop();
  process.exitCode = 2;
} else {
  const started = Date.now();
  try {
    for (const name of asked.length > 0 ? asked : Object.keys(suites)) {
      console.log(`\n── ${name}`);
      try {
        await suites[name]();
      } catch (error) {
        rec.check(`${name}.ran`, 'the suite ran to its end', false, String(error?.stack ?? error).split('\n').slice(0, 4));
      }
    }
  } finally {
    await chrome.stop();
    await demo.stop();
  }
  const failed = rec.failed();
  rec.write({ browser: chrome.version, seconds: Math.round((Date.now() - started) / 1000), suites: asked.length > 0 ? asked : Object.keys(suites) });
  console.log(`\n${rec.checks.length - failed.length} of ${rec.checks.length} checks hold (${chrome.version})`);
  if (failed.length > 0) process.exitCode = 1;
}
