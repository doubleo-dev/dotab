/**
 * A dropdown of dotab's own in place of the browser's: `ownSelect` takes over a native `<select>`,
 * `ownSelects` every one of a part of the page, those that come later included. Plain DOM, with no
 * React and no desk, so a page that wants the control alone loads this alone.
 *
 * The select stays in the document as the one truth: its value, its form, its validation, its
 * `input` and `change` events, its options. It keeps its place and its size, unseen, with a button
 * over it that shows its choice and opens the list; what reads or sets the select goes on working.
 */
import { placeMenu } from './core/placement.ts';
import { typedLauncherEntry } from './core/typed.ts';

/** A select taken over: `sync` shows it as it is now, which nothing in a page should need to ask for; `release` gives it back. */
export interface OwnedSelect {
  sync(): void;
  release(): void;
}

/** The class of a select taken over, of what holds it and its button, and of the open list. */
const TAKEN = 'dotab-select__native';
/** Letters typed no further apart than this (ms) are read together. */
const TYPED_TOGETHER = 700;

const owned = new WeakMap<HTMLSelectElement, OwnedSelect>();
let made = 0;
/** Closes the list that is open, if one is: there is one at a time. */
let closeOpen: ((refocus: boolean) => void) | null = null;

/** Closes the list that is open, as a press outside it does: for a press the page does not hear, inside a frame. */
export function closeSelectList(): void {
  closeOpen?.(false);
}

/** Whether a script only asks whether a choice is valid (`checkValidity`), which no browser says anything to a person for. */
let asking = false;
const heard = new WeakSet<HTMLFormElement | HTMLSelectElement>();
/** Has the form, or the select, tell when it is only asked: the event of a refusal does not say. */
function hearAsking(element: HTMLFormElement | HTMLSelectElement): void {
  if (heard.has(element)) return;
  heard.add(element);
  const native = element.checkValidity;
  Object.defineProperty(element, 'checkValidity', {
    configurable: true,
    value: () => {
      asking = true;
      try {
        return native.call(element);
      } finally {
        asking = false;
      }
    },
  });
}

/**
 * What only a computed style tells of a control (whether it is hidden, what of its label is), asked for
 * all that are in doubt at once, in a microtask: every answer is read first and written afterwards.
 * Read and written one by one, each control of a long table cost a style pass of the whole page.
 */
const doubtful = new Set<() => () => void>();
function settle(): void {
  const asked = [...doubtful];
  doubtful.clear();
  const answers = asked.map((read) => read());
  for (const write of answers) write();
}
function doubt(read: () => () => void): void {
  if (doubtful.size === 0) queueMicrotask(settle);
  doubtful.add(read);
}

/** One observer for every select: one taken out of the page's flow, or put back, by a class or a rule, changes its size. */
const resized = new Map<Element, () => void>();
let sizes: ResizeObserver | null = null;
function watchSize(select: HTMLSelectElement, told: () => void): void {
  sizes ??= new ResizeObserver((entries) => {
    for (const { target } of entries) resized.get(target)?.();
  });
  resized.set(select, told);
  sizes.observe(select);
}
function forgetSize(select: HTMLSelectElement): void {
  sizes?.unobserve(select);
  resized.delete(select);
  if (resized.size > 0) return;
  sizes?.disconnect();
  sizes = null;
}

/** Sets an attribute, or takes it off for `null`, only where that changes it. */
function put(element: Element, name: string, value: string | null): void {
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

/** Whether an option may be chosen: not disabled, nor in a disabled group, nor hidden. */
function choosable(option: HTMLOptionElement): boolean {
  const group = option.parentElement;
  return !option.disabled && !option.hidden && !(group instanceof HTMLOptGroupElement && group.disabled);
}

/**
 * Takes over a native select, once: asked again it answers what it answered before. A select of
 * several choices, or one shown as a list (`multiple`, `size`), is left as it is.
 *
 * `data-enter="leave"` on the select leaves Enter to the program while the list is closed (an editor
 * saved by Enter, say): it opens nothing, and goes on to the program's own listeners.
 */
export function ownSelect(select: HTMLSelectElement): OwnedSelect {
  const before = owned.get(select);
  if (before !== undefined) return before;
  if (select.multiple || select.size > 1) return { sync() {}, release() {} };

  made += 1;
  const id = `dotab-select-${made}`;
  // A program that draws the holder itself (React, which must find its own elements where it put them)
  // gives the select in one.
  const drawn = select.parentElement?.classList.contains('dotab-select') === true ? select.parentElement : null;
  const holder = drawn ?? document.createElement('span');
  holder.classList.add('dotab-select');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dotab-select__button';
  button.setAttribute('role', 'combobox');
  button.setAttribute('aria-haspopup', 'listbox');
  button.setAttribute('aria-expanded', 'false');
  const shown = document.createElement('span');
  shown.className = 'dotab-select__shown';
  shown.id = `${id}-shown`;
  button.append(shown);

  const tabIndex = select.getAttribute('tabindex');
  const hidden = select.getAttribute('aria-hidden');
  // Moved, the select loses the keyboard it may have: the button takes it on.
  const focused = document.activeElement === select;
  if (drawn === null) {
    select.before(holder);
    holder.append(select);
  }
  holder.append(button);
  if (select.dataset.testid !== undefined) button.dataset.testid = `${select.dataset.testid}-button`;
  select.classList.add(TAKEN);
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');

  let list: HTMLDivElement | null = null;
  let watched: IntersectionObserver | null = null;
  let rows: { readonly option: HTMLOptionElement; readonly row: HTMLElement }[] = [];
  let active = -1;
  let typed = { letters: '', at: 0 };
  // Whether the select alone was asked for a report, not its form; and the words of a refusal.
  let alone = false;
  let said: HTMLElement | null = null;

  /** An option set by a script is told by no event: its own setter tells of it. */
  function watchOptions(): void {
    const native = Object.getOwnPropertyDescriptor(HTMLOptionElement.prototype, 'selected')!;
    for (const option of select.options) {
      if (Object.hasOwn(option, 'selected')) continue;
      Object.defineProperty(option, 'selected', {
        configurable: true,
        enumerable: true,
        get: () => native.get!.call(option) as unknown,
        set: (value: unknown) => {
          native.set!.call(option, value);
          sync();
        },
      });
    }
  }

  /** A label's own words as a person is given them: without the control it may hold, and what is hidden in it. */
  function wordsOf(label: HTMLLabelElement): string {
    const seen = getComputedStyle(label).visibility;
    const read = (node: Node): string => {
      if (node instanceof Text) return node.data;
      if (!(node instanceof Element) || node === holder || node.getAttribute('aria-hidden') === 'true') return '';
      const { display, visibility } = getComputedStyle(node);
      // Asked of the label's own parts alone: the label may stand in a dialog that is closed.
      if (display === 'none' || (visibility !== 'visible' && visibility !== seen)) return '';
      const words = node.getAttribute('aria-label') ?? (node instanceof HTMLImageElement ? node.alt : [...node.childNodes].map(read).join(''));
      return display.startsWith('inline') || display === 'contents' ? words : ` ${words} `;
    };
    return [...label.childNodes].map(read).join('').replace(/\s+/g, ' ').trim();
  }
  // A label around the control is read, not pointed at, so its words are watched as they change.
  const heardLabels = new WeakSet<HTMLLabelElement>();
  const labelled = new MutationObserver((changes) => {
    if (changes.some((change) => !holder.contains(change.target))) doubt(ask);
  });
  // What `ask` last found: whether the select is hidden, and the words of the labels around it.
  let gone = false;
  let words = '';
  /** Whether a label holds the control, whose words are its name then unless the select says another. */
  function namedAround(): boolean {
    return !select.hasAttribute('aria-labelledby') && !select.hasAttribute('aria-label') && [...select.labels].some((label) => label.contains(holder));
  }
  /** Reads what a computed style alone tells; answers what writes it. */
  function ask(): () => void {
    // Shown where the select is: one hidden, by itself or by a class, has no button in view.
    const none = getComputedStyle(select).display === 'none';
    const read = namedAround() ? [...select.labels].map(wordsOf).join(' ').trim() : '';
    return () => {
      gone = none;
      words = read;
      sync();
    };
  }

  /** Shows the select as it is now. It asks for no style and no box: what does is `ask`. */
  function sync(): void {
    if (select.form !== null) hearAsking(select.form);
    if (button.hidden !== gone) button.hidden = gone;
    const chosen = select.selectedOptions[0];
    // A space that does not break keeps the line's height where the choice has no words.
    const choice = chosen?.label.trim() || '\u00a0';
    if (shown.textContent !== choice) shown.textContent = choice;
    if (button.disabled !== select.matches(':disabled')) button.disabled = select.matches(':disabled');
    const labels = [...select.labels];
    // A label around the control holds the choice as well, which is the control's value and no part of its name.
    const around = labels.some((label) => label.contains(holder));
    for (const label of labels) {
      if (!around || heardLabels.has(label)) continue;
      heardLabels.add(label);
      labelled.observe(label, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'aria-label', 'alt'] });
    }
    if (!around) labels.forEach((label, index) => { if (label.id === '') label.id = `${id}-label-${index}`; });
    const named = select.getAttribute('aria-labelledby') ?? (around ? '' : labels.map((label) => label.id).join(' '));
    // As ARIA has it: what the select is pointed at goes before what it is called.
    const called = select.hasAttribute('aria-labelledby') ? null : select.getAttribute('aria-label') ?? (around && named === '' ? words : null);
    // The name, then the choice: a label that holds the select would otherwise read every option.
    put(button, 'aria-label', called);
    put(button, 'aria-labelledby', called === null && named !== '' ? named : null);
    if (said !== null && (!select.willValidate || select.validity.valid)) unsay();
    for (const name of ['title', 'aria-describedby', 'aria-invalid'] as const) {
      const own = select.getAttribute(name);
      const value = said === null || name === 'title' ? own : name === 'aria-invalid' ? 'true' : [own, said.id].filter(Boolean).join(' ');
      put(button, name, value);
    }
    put(button, 'aria-required', select.required ? 'true' : null);
    if (button.disabled || gone) close(false);
  }

  function mark(place: number, still = false): void {
    rows[active]?.row.removeAttribute('data-active');
    active = place;
    const row = rows[place]?.row;
    if (row === undefined) {
      button.removeAttribute('aria-activedescendant');
      return;
    }
    row.setAttribute('data-active', '');
    button.setAttribute('aria-activedescendant', row.id);
    if (!still) row.scrollIntoView({ block: 'nearest' });
  }

  /** To the first option that may be chosen from `from` on; whether there is one. */
  function step(from: number, by: 1 | -1): boolean {
    for (let place = from; place >= 0 && place < rows.length; place += by) {
      if (choosable(rows[place]!.option)) {
        mark(place);
        return true;
      }
    }
    return false;
  }

  /** What a key of the list does to the option in hand; whether it is one. */
  function walk(key: string): boolean {
    const last = rows.length - 1;
    // As many options as the list shows at once, less one that stays in view.
    const page = () => Math.max(1, Math.floor((list?.clientHeight ?? 0) / Math.max(1, rows[0]?.row.offsetHeight ?? 1)) - 1);
    if (key === 'ArrowDown' || key === 'ArrowRight') step(active + 1, 1);
    else if (key === 'ArrowUp' || key === 'ArrowLeft') step(active - 1, -1);
    else if (key === 'Home') step(0, 1);
    else if (key === 'End') step(last, -1);
    else if (key === 'PageDown') void (step(Math.min(active + page(), last), 1) || step(last, -1));
    else if (key === 'PageUp') void (step(Math.max(active - page(), 0), -1) || step(0, 1));
    else return false;
    return true;
  }

  function draw(menu: HTMLDivElement): void {
    rows = [];
    const rowOf = (option: HTMLOptionElement): HTMLElement => {
      const row = document.createElement('div');
      row.className = 'dotab-select__option';
      row.id = `${id}-option-${rows.length}`;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      if (!choosable(option)) row.setAttribute('aria-disabled', 'true');
      row.dataset.value = option.value;
      row.textContent = option.label.trim() || '\u00a0';
      rows.push({ option, row });
      return row;
    };
    const drawn: HTMLElement[] = [];
    for (const child of select.children) {
      if (child instanceof HTMLOptionElement && !child.hidden) drawn.push(rowOf(child));
      if (!(child instanceof HTMLOptGroupElement) || child.hidden) continue;
      const group = document.createElement('div');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', child.label);
      const title = document.createElement('div');
      title.className = 'dotab-select__group';
      title.setAttribute('aria-hidden', 'true');
      title.textContent = child.label;
      group.append(title, ...[...child.children].filter((option): option is HTMLOptionElement => option instanceof HTMLOptionElement && !option.hidden).map(rowOf));
      drawn.push(group);
    }
    menu.replaceChildren(...drawn);
  }

  function place(menu: HTMLDivElement): void {
    const anchor = button.getBoundingClientRect();
    menu.style.minWidth = `${anchor.width}px`;
    menu.style.maxHeight = '';
    const at = placeMenu(anchor, { width: menu.offsetWidth, height: menu.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
    menu.style.left = `${at.left}px`;
    menu.style.top = `${at.top}px`;
    menu.style.maxHeight = `${at.maxHeight}px`;
  }

  function open(): void {
    if (list !== null || button.disabled) return;
    closeOpen?.(false);
    ask()();
    // Worked by its keys while it is scrolled away, it comes back into view, as the browser's own does.
    if (!inView()) button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    // A press of a finger gives a button the keyboard in no browser of a phone; the list goes with it.
    if (document.activeElement !== button) button.focus({ preventScroll: true });
    const menu = document.createElement('div');
    menu.className = 'dotab-select__list';
    menu.id = `${id}-list`;
    menu.setAttribute('role', 'listbox');
    const name = button.getAttribute('aria-label');
    const names = button.getAttribute('aria-labelledby');
    if (name !== null) menu.setAttribute('aria-label', name);
    else if (names !== null) menu.setAttribute('aria-labelledby', names);
    // The keyboard stays on the button: a press in the list must not take it.
    menu.addEventListener('pointerdown', (event) => event.preventDefault());
    menu.addEventListener('mousedown', (event) => event.preventDefault());
    menu.addEventListener('pointermove', (event) => {
      const over = rows.findIndex(({ row }) => row.contains(event.target as Node));
      if (over >= 0 && over !== active && choosable(rows[over]!.option)) mark(over, true);
    });
    menu.addEventListener('click', (event) => {
      event.stopPropagation();
      const over = rows.findIndex(({ row }) => row.contains(event.target as Node));
      if (over >= 0) choose(over);
    });
    list = menu;
    draw(menu);
    // What stands outside an open modal dialog cannot be pressed; the top layer is over every box.
    (button.closest('dialog[open]') ?? document.body).append(menu);
    if (typeof menu.showPopover === 'function') {
      menu.popover = 'manual';
      menu.showPopover();
    }
    place(menu);
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-controls', menu.id);
    const chosen = rows.findIndex(({ option }) => option.selected);
    if (chosen >= 0) mark(chosen);
    else step(0, 1);
    closeOpen = close;
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('scroll', onMoved, true);
    window.addEventListener('resize', onMoved);
    window.addEventListener('blur', onLeft);
    // The button taken out of sight by what is no scroll: another tab in front, a fold closed.
    watched = new IntersectionObserver((seen) => {
      if (seen.at(-1)?.isIntersecting === false) close(false);
    });
    watched.observe(button);
  }

  function close(refocus: boolean): void {
    if (list === null) return;
    list.remove();
    list = null;
    watched?.disconnect();
    rows = [];
    active = -1;
    typed = { letters: '', at: 0 };
    closeOpen = null;
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-controls');
    button.removeAttribute('aria-activedescendant');
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('scroll', onMoved, true);
    window.removeEventListener('resize', onMoved);
    window.removeEventListener('blur', onLeft);
    if (refocus) button.focus({ preventScroll: true });
  }

  function choose(at: number): void {
    const option = rows[at]?.option;
    if (option === undefined || !choosable(option)) return;
    close(true);
    take(option);
  }

  /** Makes an option the choice, and says so as the browser does. */
  function take(option: HTMLOptionElement): void {
    if (option.selected) return;
    option.selected = true;
    sync();
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    // A listener may have put another choice in its place.
    queueMicrotask(sync);
  }

  function onOutside(event: Event): void {
    const target = event.target as Node;
    if (!list?.contains(target) && !button.contains(target)) close(false);
  }
  function onLeft(): void {
    close(false);
  }
  /** The keyboard gone from the button: to another control, another tab, a dialog. */
  function onBlur(): void {
    close(false);
  }

  /**
   * The browser's refusal in the browser's words, in the page under the button, which they push down
   * what follows for: its own bubble goes with the focus, which the button has. They stay until the
   * choice is one the form takes, so nothing moves under a press.
   */
  function say(words: string): void {
    unsay();
    said = document.createElement('span');
    said.className = 'dotab-select__said';
    said.id = `${id}-said`;
    // No part of the control's name, whose label may hold it: its description, read as the control is given the keyboard.
    said.setAttribute('aria-hidden', 'true');
    said.textContent = words;
    holder.append(said);
    sync();
  }
  function unsay(): void {
    said?.remove();
    said = null;
  }
  /**
   * Refused by the form. The browser's own bubble is kept away: it would point at the unseen select and
   * lie over the list. The first control a form refuses is given the keyboard and the words, as a
   * browser does; one of the page's own before it is left to the browser.
   */
  function onInvalid(event: Event): void {
    event.preventDefault();
    if (asking) return;
    const { form } = select;
    const first = alone || form === null ? select : [...form.elements].find((field) => 'validity' in field && (field as HTMLSelectElement).willValidate && !(field as HTMLSelectElement).validity.valid);
    if (first !== select) return;
    button.focus();
    say(select.validationMessage);
    if (alone || form === null) return;
    // The browser would go on to the first one after it that nobody has seen to.
    const seen = (other: Event) => other.preventDefault();
    form.addEventListener('invalid', seen, true);
    setTimeout(() => form.removeEventListener('invalid', seen, true));
  }
  /** Whether any of the button is in view: in the window, and in every box around it that cuts what stands out of it. */
  function inView(): boolean {
    const at = button.getBoundingClientRect();
    const within = (box: { top: number; bottom: number; left: number; right: number }) => at.bottom > box.top && at.top < box.bottom && at.right > box.left && at.left < box.right;
    if (!within({ top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth })) return false;
    for (let around = holder.parentElement; around !== null && around !== document.body; around = around.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(around);
      if ((overflowX !== 'visible' || overflowY !== 'visible') && !within(around.getBoundingClientRect())) return false;
      // In the top layer nothing around it cuts it.
      if (around.matches('dialog:modal')) return true;
    }
    return true;
  }
  /** The page, or a box in it, moved under the list: it goes with its button, and closes once the button is out of sight. */
  function onMoved(event: Event): void {
    if (list === null || (event.target instanceof Node && list.contains(event.target))) return;
    if (button.isConnected && inView()) place(list);
    else close(false);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) return;
    const { key } = event;
    if (event.ctrlKey || event.metaKey) {
      // Ctrl with an arrow, Home, End or a page scrolls what is behind an open list.
      if (list !== null && /^(Arrow|Page|Home$|End$)/.test(key)) event.preventDefault();
      return;
    }
    const used = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.altKey) {
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        used();
        if (list === null) open();
        else close(true);
      }
      return;
    }
    const letter = [...key].length === 1 && (key !== ' ' || (typed.letters !== '' && event.timeStamp - typed.at <= TYPED_TOGETHER));
    if (list === null && key === 'Enter' && select.dataset.enter === 'leave') {
      // Not the press of a button either, which would open the list.
      event.preventDefault();
      return;
    }
    if (list === null && letter) {
      // As the browser's own does: the name typed is chosen without the list.
      used();
      typed = { letters: (event.timeStamp - typed.at <= TYPED_TOGETHER ? typed.letters : '') + key, at: event.timeStamp };
      const all = [...select.options].filter((option) => !option.hidden);
      const found = all[typedLauncherEntry(all.map((option) => (choosable(option) ? option.label : '')), all.findIndex((option) => option.selected), typed.letters)];
      if (found !== undefined) take(found);
      return;
    }
    if (list === null) {
      const moves = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(key);
      if (!moves && key !== 'Enter' && key !== ' ') return;
      used();
      if (event.repeat) return;
      open();
      // Opened by a key that moves, the list has moved: the neighbour is in hand, as the browser's own chose it.
      if (moves) walk(key);
      return;
    }
    if (walk(key)) used();
    else if (key === 'Escape') { used(); close(true); }
    else if (key === 'Tab') close(false);
    else if (key === 'Enter' || (key === ' ' && !letter)) {
      used();
      if (!event.repeat) choose(active);
    } else if (letter) {
      used();
      typed = { letters: (event.timeStamp - typed.at <= TYPED_TOGETHER ? typed.letters : '') + key, at: event.timeStamp };
      const found = typedLauncherEntry(rows.map(({ option }) => (choosable(option) ? option.label : '')), active, typed.letters);
      if (found >= 0) mark(found);
    }
  }
  /** Firefox presses a button as Space is let go, whatever became of the key's press. */
  function onKeyUp(event: KeyboardEvent): void {
    if (event.key === ' ') event.preventDefault();
  }
  function onClick(): void {
    if (list === null) open();
    else close(true);
  }
  function onFocus(): void {
    button.focus();
  }
  function onReset(event: Event): void {
    // The form puts its fields back after its listeners have run.
    if (event.target === select.form) setTimeout(() => {
      unsay();
      sync();
    });
  }

  button.addEventListener('keydown', onKeyDown);
  button.addEventListener('keyup', onKeyUp);
  button.addEventListener('click', onClick);
  button.addEventListener('blur', onBlur);
  button.addEventListener('focus', refresh);
  select.addEventListener('invalid', onInvalid);
  select.addEventListener('focus', onFocus);
  select.addEventListener('input', sync);
  select.addEventListener('change', sync);
  document.addEventListener('reset', onReset);

  // A value set by a script is told by no event: the select's own setters tell of it.
  for (const name of ['value', 'selectedIndex'] as const) {
    const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, name)!;
    Object.defineProperty(select, name, {
      configurable: true,
      enumerable: true,
      get: () => native.get!.call(select) as unknown,
      set: (value: unknown) => {
        native.set!.call(select, value);
        sync();
      },
    });
  }
  hearAsking(select);
  Object.defineProperty(select, 'reportValidity', {
    configurable: true,
    value: () => {
      alone = true;
      try {
        return HTMLSelectElement.prototype.reportValidity.call(select);
      } finally {
        alone = false;
      }
    },
  });
  Object.defineProperty(select, 'focus', { configurable: true, value: (options?: FocusOptions) => button.focus(options) });

  // Of the list of options too: `select.options.selectedIndex`.
  const indexed = Object.getOwnPropertyDescriptor(HTMLOptionsCollection.prototype, 'selectedIndex')!;
  Object.defineProperty(select.options, 'selectedIndex', {
    configurable: true,
    get: () => indexed.get!.call(select.options) as unknown,
    set: (value: unknown) => {
      indexed.set!.call(select.options, value);
      sync();
    },
  });
  watchSize(select, () => doubt(ask));

  const observer = new MutationObserver(() => {
    watchOptions();
    refresh();
    if (list === null) return;
    const kept = rows[active]?.option;
    draw(list);
    active = -1;
    const again = rows.findIndex(({ option }) => option === kept);
    if (again >= 0) mark(again);
    else step(0, 1);
    place(list);
  });
  observer.observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'required', 'label', 'hidden', 'class', 'style', 'selected', 'title', 'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-invalid'] });
  // A fieldset may switch its fields off.
  const fieldset = select.closest('fieldset');
  if (fieldset !== null) observer.observe(fieldset, { attributes: true, attributeFilter: ['disabled'] });

  /** All of it: at once what the select says itself, and in a moment what its style does. */
  function refresh(): void {
    sync();
    doubt(ask);
  }

  const handle: OwnedSelect = {
    sync: refresh,
    release() {
      if (!owned.delete(select)) return;
      close(false);
      observer.disconnect();
      forgetSize(select);
      doubtful.delete(ask);
      labelled.disconnect();
      unsay();
      document.removeEventListener('reset', onReset);
      select.removeEventListener('focus', onFocus);
      select.removeEventListener('invalid', onInvalid);
      select.removeEventListener('input', sync);
      select.removeEventListener('change', sync);
      heard.delete(select);
      for (const name of ['value', 'selectedIndex', 'focus', 'checkValidity', 'reportValidity']) Reflect.deleteProperty(select, name);
      Reflect.deleteProperty(select.options, 'selectedIndex');
      for (const option of select.options) Reflect.deleteProperty(option, 'selected');
      select.classList.remove(TAKEN);
      if (tabIndex === null) select.removeAttribute('tabindex');
      else select.setAttribute('tabindex', tabIndex);
      if (hidden === null) select.removeAttribute('aria-hidden');
      else select.setAttribute('aria-hidden', hidden);
      if (drawn !== null) button.remove();
      else if (holder.contains(select)) holder.replaceWith(select);
      else holder.remove();
    },
  };
  owned.set(select, handle);
  watchOptions();
  refresh();
  if (focused) button.focus({ preventScroll: true });
  return handle;
}

/**
 * Takes over every select under `root`, now and as they come (a fragment swapped in, a dialog, an
 * editor made by a script), and lets go of each that leaves the page. Answers the way to stop,
 * which gives them all back. A select inside an element marked `data-native-select` is left alone.
 */
export function ownSelects(root: ParentNode & Node): () => void {
  const held = new Map<HTMLSelectElement, OwnedSelect>();
  const look = () => {
    for (const select of root.querySelectorAll('select')) {
      if (!held.has(select) && !owned.has(select) && select.closest('[data-native-select]') === null) held.set(select, ownSelect(select));
    }
    for (const [select, handle] of held) {
      if (select.isConnected) continue;
      held.delete(select);
      handle.release();
    }
  };
  look();
  const observer = new MutationObserver(look);
  observer.observe(root, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    for (const handle of held.values()) handle.release();
    held.clear();
  };
}
