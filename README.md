# dotab

A desk of tiled windows and tabs for web applications. Every surface a program offers opens as a
tab; windows split, resize and swap; tabs move between them, link into groups that move together,
and follow each other's changes. One top bar sits above it all, and one set of styles gives every
program that uses dotab the same look.

dotab began as the window system of the CELLTRACE application and was taken out of it so that
other programs can share it. It is a library with no run-time dependency but React.

![The desk in the dark theme: three windows, a viewer and an outline linked in one group](docs/images/desk-dark.png)

## What you get

- **Windows.** The desk is a tree of tiled windows. A window splits right or down from its own
  controls, resizes by dragging the divider, trades places with another by its drag handle, and
  closes into its neighbour. Pressed rather than dragged, the handle opens the window's menu,
  which does the same without a drag: trade places with another window, make the two sides of its
  split equal, widen, narrow, make taller or shorter by a step. It is a tiling: what
  floats over it is a window of the program's own (below).
- **Tabs.** Each window has a tab strip ending in a "+" launcher that lists the surfaces on offer.
  Tabs reorder within a strip, move between windows, and split a window when dropped on one of its
  edges. In a full strip a tab keeps enough of its name to be read (`--dotab-tab-name-floor`), and
  a strip whose tabs do not fit so scrolls, with a button at each end and a list of every tab
  of the window, and its "+" stays in view. A menu on each tab (the pointer's other button,
  Shift+F10 or the Menu key) moves it to another window, one place left or right along its strip,
  splits it off into a new window to the right or below, closes it, or closes the other tabs of
  its window: no drag is needed. A tab also closes by its close control and by a press of the
  mouse's middle button anywhere on it. A tab type opens once or many times, as it declares. Every open tab stays mounted, so
  nothing a person set up is lost by looking at another tab, and one tab that fails shows a panel
  with a retry while every other goes on working. A surface loaded on demand that failed to load
  is loaded again by that retry.
- **The keyboard.** Each tab strip is one stop of the Tab order, named after its window, as the
  WAI-ARIA tabs pattern has it: Left and Right move along it, Home and End go to its ends, Enter
  or Space bring a tab to the front and Delete closes it, and Shift+F10 or the Menu key opens its
  menu; a tab names its body, a tab panel. A divider is a focusable separator moved by the arrow
  keys, and F6 and Shift+F6 take the keyboard from window to window.
- **Linked tabs.** Tabs join named link groups, and a linked tab wears its group's colour. The
  members of a group share one state (a cursor, a selection): any member drives it and the others
  follow. The group and what it shares survive a reload.
- **Tabs that follow each other at once.** Members of a group can also share state that lasts as
  long as the page (a scroll position, a zoom), so scrolling one scrolls the others immediately.
  Tabs that are not linked at all, but show the same data, read it again when another tab
  announces that it changed.
- **An item beside its list.** An item pressed in a list opens in a tab at the list's side (or below
  it, in a tall window), in a part split off the list's own window, and the two are linked: the next
  item pressed shows in the same tab. The wider the window, the smaller the item's share; in one too
  small the item is an ordinary tab.
- **A top bar.** A frame that fills the viewport (on a phone, what the browser's bar leaves of
  it), a 48-pixel bar with the brand, the program's own items, a theme toggle, a language switch
  and a refresh that makes every tab read again.
- **A bottom bar**, for a program that wants one: 25 pixels under the desk for figures that change every second (rates, loads,
  voltages), on one line that never wraps and, with the room of each value reserved, never jitters. Groups that do not fit go into a list, the least important first.
- **The whole arrangement is kept.** The window tree with its ratios, every tab with its state,
  the link groups and the focus come back after a reload.
- **A narrow viewport collapses, never removes.** At 767 pixels and narrower every tab gathers into one
  strip, which draws the tabs' names without their glyphs while they do not fit with them; widened
  again, every window is back where it was. A program may have the desk divide there instead, one
  window below the other on a phone held upright (`collapseQuery: null` with `stackQuery`), and
  have a window's heading keep its tabs readable and its actions in reach at any width
  (`narrowHeadings`).
- **Floating windows.** A `<dialog>` of the program's stands over the desk, moved by its bar and
  resized from any edge or corner, or by the arrow keys at its grip: modal, for what asks and waits,
  or beside the page, which stays in use. It never leaves the page, and on a narrow screen it takes
  the whole width.
- **One look.** Dark and light themes from one set of tokens, the desk's chrome, and the controls
  a surface is built from (panels, forms, buttons, tables, badges, banners, a dialog), held to
  their contrast and to a least size, and a print sheet that puts the tab in front on paper.
- **A settings file.** A program gives its theme's colour, the names and colours of its link groups,
  and whether a linked tab wears the colour or carries a dot of it, in one JSON file; dotab derives
  every shade from the colours given and keeps each readable.
- **Five languages** for the desk's own words: English, Korean, Vietnamese, Uzbek and Kazakh.

## Getting started

dotab is installed from its Git repository; it is not published to a registry. It needs Node 24
or later to build, and React 18 or 19 in the program that uses it.

```sh
npm install git+ssh://git@github.com/doubleo-dev/dotab.git#<tag or commit>
```

The package builds itself on installation (`prepare`), so the program imports compiled modules
with their type declarations.

dotab's versions are three numbers, and each is an annotated tag on `main` (`v5.1.0`). From the
version after 4.10.0: an update that changes in a large way how the screen as a whole looks or
behaves is a major version; a change of the interface that a program built on the version before
cannot take as it is, is a minor one; everything such a program can take without a change of its
own, a new feature too, is a patch. A released version is never released again under another
number. (Up to 4.10.0 a feature was a minor version, also where it changed a program's screen
without its asking, and no patch was tagged.) `CHANGELOG.md` says what each version brought and
what a program must follow. Pin a tag, or the commit a tag names.

### A first desk

```tsx
import { useState } from 'react';
import { createRoot } from 'react-dom/client';

import {
  AppFrame,
  Brand,
  Desk,
  DotabProvider,
  RefreshButton,
  ThemeToggle,
  TopBar,
  applyTheme,
  defineTabType,
  readStoredTheme,
  useTab,
  useTheme,
} from 'dotab';
import 'dotab/styles.css';
import 'dotab/styles/base.css';

/** What a Notes tab keeps. It comes back with the tab after a reload. */
interface NotesState {
  readonly text: string;
}

function Notes() {
  const tab = useTab<NotesState>();
  return (
    <div className="dotab-page">
      <label className="dotab-field">
        <span className="dotab-field__label">Notes</span>
        <textarea value={tab.tab.state.text} onChange={(event) => tab.setState({ text: event.target.value })} />
      </label>
    </div>
  );
}

function Counter() {
  const [count, setCount] = useState(0);
  return (
    <div className="dotab-page">
      <button type="button" className="dotab-button dotab-button--primary" onClick={() => setCount(count + 1)}>
        Pressed {count} times
      </button>
    </div>
  );
}

// The registry: every surface the program offers, declared once, outside any component.
const TYPES = [
  defineTabType<NotesState>({ id: 'notes', title: 'Notes', icon: 'NT', initialState: () => ({ text: '' }), component: Notes }),
  defineTabType({ id: 'counter', title: 'Counter', icon: 'CN', multiInstance: true, component: Counter }),
];

function Bar() {
  const { theme, toggle } = useTheme();
  return (
    <TopBar brand={<Brand name="MY PROGRAM" mark="MP" theme={theme} />}>
      <ThemeToggle theme={theme} onToggle={toggle} />
      <RefreshButton />
    </TopBar>
  );
}

function App() {
  return (
    <DotabProvider types={TYPES} storageKey="my-program.desk.v1">
      <AppFrame topBar={<Bar />}>
        <Desk />
      </AppFrame>
    </DotabProvider>
  );
}

applyTheme(readStoredTheme());
createRoot(document.getElementById('root')!).render(<App />);
```

That is a whole program: a top bar, a desk whose launcher offers Notes (one tab) and Counter (as
many as wanted), windows that split and resize, and an arrangement that survives a reload. The
same file is `examples/first-desk.tsx`, which is type-checked with the library.

### See it run

```sh
npm install
npm run demo          # the demo at http://127.0.0.1:5290, reading the library's own sources
```

The demo (`demo/`) shows every part: a viewer and an outline that move together, a task list
that follows the task tabs and shows one beside itself, tabs that rest while hidden, fail
alone and load on demand, a launcher that offers by role, a URL that opens a tab, every control of
the look, a bottom bar of figures that change (`?bar=none` leaves it out), and other settings files to draw it all with (the About tab, or `?settings=plum`). A second
page, `/vanilla.html`, is the same desk in a page with no React of its own, and a third,
`/viewer.html`, the file viewer by itself.

## How it is put together

| Entry | What it holds |
|---|---|
| `dotab` | Everything a React program needs: the model, the components and the hooks. |
| `dotab/core` | The model alone: plain data and pure functions, no React and no DOM. |
| `dotab/react` | The components and hooks alone. |
| `dotab/vanilla` | The desk mounted into an element for a page that is not a React program, and the theme as plain functions. |
| `dotab/locales` | The desk's words in five languages. |
| `dotab/viewer` | The file viewer's bar, keys, wheel and fingers over what a program draws, without React ([A file viewer](docs/adopting.md#a-file-viewer)). |
| `dotab/styles.css` | The tokens, the desk's chrome and the controls, as one file. |
| `dotab/styles/base.css` | The page rules (body, headings, links): for a page that is wholly the program's own. |
| `dotab/styles/tokens.css`, `shell.css`, `controls.css`, `select.css` | The parts of `styles.css`, one by one. |
| `dotab/styles/viewer.css` | The file viewer's sheet, no part of `styles.css`. |

**The model is pure and the renderer is thin.** Everything the desk *is* lives in one immutable
value, the session: the window tree, the open tab records, the link groups and the focused tab.
Every change is a pure `(session, args) => session` function, tested without a browser. The
components only draw the session and dispatch those functions. A program can compose gestures of
its own from them and dispatch the whole as one step:

```ts
const { actions } = useDotab();
actions.dispatch((session) => openLinkedPair(session, documentId, types)); // a function of the program's own
```

`docs/concepts.md` explains the design; `docs/api.md` lists every export.

### A tab's state

A tab record carries a `state` that is the program's own plain data: what the tab is bound to and
how it shows it. The surface reads and writes it through `useTab()`:

```tsx
const tab = useTab<{ documentId: string; line: number }>();
tab.setState({ ...tab.tab.state, line: 42 }); // persisted with the desk; an equal value changes nothing
```

Keep it free of secrets (it is written to `localStorage`) and keyed on what survives a reload: an
address or an identifier, never an id minted for one page load. Give the provider a guard for it
(`decode={{ isTabState }}`), so that a stored desk the program can no longer read gives way to a
fresh one instead of a broken surface.

### Linked tabs

```tsx
function Viewer() {
  const tab = useTab<ViewerState, { line: number }>();
  const line = tab.linkGroup ? tab.linkGroup.shared.line : tab.tab.state.line; // the group's while linked
  const [scrollTop, setScrollTop] = useLinkedState('scrollTop', 0);            // shared at once, never stored
  return (
    <>
      <TabLinkGroupControl scope={`doc:${tab.tab.state.documentId}`} shared={() => ({ line })} />
      {/* … a click on a line: */}
      {/* tab.linkGroup ? tab.driveLinkGroup({ line: clicked }) : tab.setState({ ...tab.tab.state, line: clicked }) */}
    </>
  );
}
```

- `tab.linkGroup.shared` is the state the group's members hold in common. `tab.driveLinkGroup`
  changes it and every other member follows. It is part of the session, so it survives a reload.
- `useLinkedState(key, initial)` is `useState` shared by the members of the tab's group while the
  page lives: for what should follow at once and should *not* be stored (scroll, zoom). A tab in
  no group holds its own value; the first tab of a group gives the group the value it holds, a
  tab that joins later takes up the group's, and a tab that leaves keeps what it last showed.
  Set it whether the tab is linked or not, as with `useState`.
- `TabLinkGroupControl` is the control a surface puts in its toolbar: join a group, leave it,
  start a new one, rename it. A group may be scoped to one thing (`scope`); only groups over the
  same thing are offered.
- Groups are named from a palette (Amber, Cyan, Violet, Lime, Rose, Slate, Teal, Coral, or the
  same eight in the interface's language) whose tint marks the members' tabs, renamed by a
  person, and gone when their last member closes. A settings file gives a palette of the program's
  own.

### A list and its items

```tsx
function Orders() {
  const tab = useTab<OrdersState, { orderId: string }>(); // the list's own state, and what the link holds
  const press = (order: Order) => tab.openListItem({
    typeId: 'order',
    state: { orderId: order.id },           // what a new tab of the item starts with
    scope: 'orders',                        // what the link of the two is over
    shared: () => ({ orderId: order.id }),  // what the link holds: the item pressed
    name: 'Orders',                         // the link's name, by which the list finds it again
  });
  // …
}
// The item's tab shows what the link holds while linked, its own otherwise:
const orderId = tab.linkGroup ? tab.linkGroup.shared.orderId : tab.tab.state.orderId;
```

- The list's own window decides the place: from 1,200 pixels on its longer side the item takes a
  half of it, from 1,800 a third, from 2,400 a quarter (`steps` gives others, down to a narrow
  screen where the desk divides there), at the right of a window wider than tall and below one
  taller than wide. In a smaller window, on a collapsed desk, or with `beside: false` (a person's
  own choice, say) the item opens as a tab of the list's window.
- A linked list always shows the item in the tab it is linked to, whoever made the link. A tab
  hidden behind another comes forward.
- A list closed and opened again joins the link made for it. One a person made or renamed is theirs.
  The name is all it is found by, so give each *list* a name of its own ("Orders: open", "Orders:
  late"), not each type of list: two lists of one name share one link and one item, and "Orders"
  may take the link of "Orders 2".
- Declare the item's type `multiInstance: true`. The one tab of a single-instance type comes forward
  where it is, which may be over the list itself, and may go on showing what another list's link holds.
- A tab that shows the next item is not a new one: its `state` is still the first item's. It takes a
  `title` given with the press; a type that names its tabs by their state (`nameOf`) has its surface
  copy what the link holds into the state, which also keeps the item when the tab leaves the link.
- A list with several kinds of item, each in a type of tab of its own, names the others with every
  press: `alongside: ['order']` with an invoice, `alongside: ['invoice']` with an order. Where one
  stands at the list's side already, the other opens in that same window, linked, whatever room is
  left. Every tab of the link reads one `shared`, so it holds each kind under a key of its own:
  `shared: (held) => ({ ...held, invoiceId: invoice.id })`.
- A desk with several lists may keep one side for the items of them all. Each press then names the
  types those items open in, whichever list they are of: `shareWith: ['order', 'task']`. Name no type
  of a list there, or an item may open over that list. Where another
  list's item stands beside that list already, this list's item opens in the same window, in front,
  under a link of its own, whatever room is left. Without it each list splits its own window.
- A program with a logic of its own (one tab a thing, say) calls the pure `pressListItem(session,
  args, types)`, which answers what it did and leaves the plain tab to the program.

### Tabs that read again

Two tabs that show the same data, without being linked, stay in step through topics:

```tsx
const version = useTopicVersion(`task:${id}`); // a reason to read again
const { generation } = useRefresh();           // raised by the top bar's refresh button
useEffect(() => { void load(id); }, [id, version, generation]);

const announce = useAnnounce();
await save(task);
announce(`task:${task.id}`, 'tasks');          // every tab reading either topic reads again
```

Only what is announced in the page is seen. A change made elsewhere reaches the tabs when the
program announces it too: `pageTopics().announce('tasks')` from the handler of a server event,
for instance.

### A launcher of the program's own entries

The "+" lists the tab types on offer. A program that would rather list things of its own (its
projects, its documents) hands the desk a `launcher`, and every window's "+" and the launcher of
an empty window list those entries instead, under their group headings, in the order given:

```ts
const launcher = {
  entries: () => projects.map((project) => ({ id: project.id, label: project.name, detail: project.code, group: project.unit })),
  onChoose: (entry, { windowId }) => actions.openTab({ typeId: 'project', windowId, state: { id: entry.id } }),
  empty: 'No project yet',
};
<Desk launcher={launcher} />;      // or mountDesk(element, { types, launcher })
```

`entries()` is called while the desk renders: each time a "+" opens, and on every redraw while
a window is empty (once a redraw, whatever the number of empty windows). It must be pure and
cheap; a program that fetches its entries caches them on its own side. The list may change from
one call to the next; an open "+" holds the list it was opened with. `onChoose` is told the window
whose launcher was used, and dotab opens nothing itself. An `entries()` that throws costs the
launcher its entries (it shows its empty words), a row that cannot be drawn (a `null`, one with no
string `id` or `label`) costs that row (`drawableLauncherEntries`), and an `onChoose` that throws
costs the choice, never the desk; each is told once on the console. The menu is
the launcher's own: placed inside the viewport, scrolling when the list is longer than the room,
and worked from the keyboard the same way. Without `launcher` the "+" lists the types as before.

### The keys of the launcher

Each of the launcher's first nine entries, in the order drawn, shows a key at its end, 1 to 9, which
chooses it while the list has the keyboard, as a press on it does. A program that wants other keys
says so, for its own entries and for a launcher of types alike:

```ts
const entries = () => [{ id: 'new', label: 'New project', shortcut: 'n' }];     // one entry's own; `null` for none
<Desk launcherShortcuts={(entry, place) => keyFor[entry.id] ?? null} />;         // the rest by a rule
<Desk launcherShortcuts={false} />;                                              // none but the entries' own
```

A key is what `KeyboardEvent.key` gives, a letter in either case. A tab type takes a `shortcut` too.
The entries' own keys are given out before the rule's; of two entries with one key the first in the
order drawn has it and the other shows none. The keys the launcher uses itself (the arrows, Home, End,
Enter, Space, Escape, Tab) cannot be given. A key pressed by itself goes before the letters that find an entry by its
name, and is never taken with Ctrl, Alt or the command key, held down, or while an input method composes.
Right after typed letters that led to an entry (within 0.7 seconds) a key is one more letter of the name.
A key is the character the keyboard types at that moment: a Latin letter is not heard while a Korean layout is
on, and where figures stand behind Shift, as on a French keyboard, 1 to 9 are pressed with Shift or on the number pad.

### Dropdowns

dotab's own dropdown takes the place of the browser's over a native `<select>`, which stays in the
document as the one truth: its value, its form, its label, its events, its options that come and go.

```ts
const stop = ownSelects(document.body);      // every select of the page, those that come later included
const { sync, release } = ownSelect(select); // or one
closeSelectList();                           // for a press the page does not hear, inside a frame
```

In React, `<OwnSelect value={…} onChange={…}>` takes what a `<select>` takes. The list opens by a press,
Enter, Space or an arrow; the arrows, Home, End and a typed name move in it, Enter chooses, Escape, Tab
and a press elsewhere leave the choice as it was. A script sets
the select as ever, in whatever way, and the button follows. On the closed control an arrow, Home, End or a page opens the
list with that neighbour in hand, and a typed name is chosen at once. It prints as its value alone.
`data-enter="leave"` on a select leaves Enter on the closed control to the program (an editor saved by Enter).

### A window over the desk

`FloatingWindow` stands over the page for as long as it is rendered:

```tsx
<FloatingWindow title="Remarks" start="corner" size={{ width: 420, height: 560 }}
  place={place} onPlace={setPlace} onClose={() => setOpen(false)}>
  …
</FloatingWindow>
```

With `modal` the page behind it is out of reach and Escape asks to close it; without, both are in
use, Escape does nothing, and of several windows the one pressed last is in front. Without `size` it
is as large as what it holds, until a person resizes it. `place` and `onPlace` are for a program that
keeps where it was left (`isFloatPlace` checks what a store gives back). Without `title` it draws no
bar: what it holds has one of its own, any element marked `data-float-bar`,
which moves the window and keeps its own look, and `label` names it.
How far the page behind a modal one is dimmed is the token `--dotab-float-overlay` (`transparent`: not at all).

A page without React calls `floatWindow(dialog, { modal: true })` in place of `dialog.showModal()`:
the title of a `dotab-dialog` is then what moves it. What the dialog holds must scroll in an element of its own
(`dotab-float__body`, a column that a part with `flex: 1` fills), since the dialog itself does not clip; the padding of a
`dotab-dialog` is that element's to have. It closes as any dialog does.

### Figures under the desk

```tsx
<AppFrame topBar={<Bar />} bottomBar={
  <BottomBar label="Live figures">
    <BottomBarGroup label="This PC" priority={1}>
      <BottomBarItem label="Load" value={load} unit="%" reserve="000" state={load > 90 ? 'danger' : 'ok'} onClick={openLoad} />
    </BottomBarGroup>
  </BottomBar>
}>
```

`value` may be `null`, and a dash is drawn, never as `ok`, though any other `state` stands with it; `reserve` is the longest text the value takes, whose room is kept; of groups that do
not fit those of least `priority` wait behind a button at the bar's end. Nothing is announced as it changes. A program that gives
no `bottomBar` has the frame as it was. [Figures in a bar under the desk](docs/adopting.md#figures-in-a-bar-under-the-desk) has the rest.

### Without React

A page that is not a React program mounts the desk into an element and draws its surfaces with
the DOM (React still does the drawing underneath, so `react` and `react-dom` must be installed):

```ts
import { mountDesk, toggleTheme } from 'dotab/vanilla';

const desk = mountDesk(document.getElementById('desk')!, {
  storageKey: 'my-page.desk.v1',
  types: [{
    id: 'notes',
    title: 'Notes',
    mount(element, { tab }) {
      element.textContent = 'Drawn with the DOM.';
      return { update(next) { /* the tab changed */ }, unmount() { /* it closed */ } };
    },
  }],
});
desk.actions.openTab({ typeId: 'notes' });
```

A tab that links with others can have its link-group control drawn in its window's heading
rather than in a row of its own: `linkControl` (of `mountDesk`, and of `Desk`) says for a tab what
it is over and what a new group starts from, and the heading of each window draws the control for
the tab in front. A collapsed desk, or a narrow heading, draws it as one small button that opens a menu of the groups.

```ts
mountDesk(element, {
  types,
  linkControl: (tab) => (tab.typeId === 'viewer' ? { scope: `doc:${tab.state.docId}`, shared: () => ({ line: tab.state.line }) } : null),
});
```

The control speaks of one tab at a time, so a program may have it once in its own bar, in place of one in
every heading: `outside: { link: element }`, whole or as a dot with a menu (`dotab-common` in `docs/look.md`).

A program whose tabs have an address of their own says it with `tabAddress` (of `mountDesk`, and of
`Desk`): each tab then carries a button that copies its own, a tab behind without coming forward, and the
menu of every tab an entry. It works over plain HTTP too, and where nothing can copy it shows the address, selected.

```ts
mountDesk(element, {
  types,
  tabAddress: (tab) => (tab.typeId === 'viewer' ? `${location.origin}/open/viewer?doc=${tab.state.docId}` : null),
});
```

A page rendered on a server that wants only the look needs no script at all: the stylesheets give
it the top bar, the bottom bar, the panels and the controls under `dotab-` classes (`docs/look.md` has the markup).

## The look

Every colour, font and measure is a custom property (`--dotab-bg`, `--dotab-accent`,
`--dotab-radius` …) with a dark and a light value. The theme is the `data-theme` attribute on the
document element, set by `useTheme()` or the plain `applyTheme()`; nothing follows the system's
colour scheme by itself. A program changes the look in one place by setting tokens again:

```css
:root { --dotab-accent: #7aa2f7; --dotab-accent-strong: #9bb8ff; --dotab-accent-soft: rgba(122, 162, 247, 0.18); }
```

The accent and the link groups' colours are better given in a settings file, from which dotab derives
the whole family for both themes and keeps every ink readable on it:

```tsx
import settings from './dotab.config.json'; // { "theme": { "accent": "#1d4ed8" }, "linkGroups": { "sign": "dot" } }

<DotabProvider types={TYPES} settings={settings as DotabSettingsFile}>   {/* or mountDesk(element, { types, settings }) */}
```

`dotab.config.example.json` holds dotab's own look in full, and `dotab.config.schema.json` the shape.
Without settings nothing changes.

Every text colour reads at 4.5:1 or more on every surface in both themes, and what must be seen
without being text (a close mark, a field's edge, the line of the tab in front) at 3:1, a test
computing the ratios from the tokens. Nothing is drawn smaller than 12 pixels, a table's cells
are 13, Korean faces are named after the system's own, and every small target of the chrome
offers the pointer 24 by 24 pixels. On paper the desk prints the tab in front of the focused
window, whole and in the light theme, and nothing of the chrome.

`docs/look.md` lists the tokens, the settings and the classes, the sizes, and the print rules.

| Dark | Light | At 767 pixels and narrower |
|---|---|---|
| ![dark](docs/images/desk-dark.png) | ![light](docs/images/desk-light.png) | ![narrow](docs/images/desk-narrow.png) |

Under a finger some parts are larger, or reached further, than with a mouse. `<html data-dotab-touch="same">` has everything drawn
and reached as with a mouse ([Touch as a mouse](docs/look.md#touch-as-a-mouse)).

## Developing dotab

```sh
npm install            # development dependencies, and a first build
npm run typecheck      # the sources, the tests, the demo and the example
npm test               # the unit tests of the model and of the plain helpers (node --test)
npm run build          # dist/: compiled modules, declarations, and the stylesheets
npm run demo:build     # the demo, built for the browser checks
npm run test:browser   # the demo driven in headless Chrome (needs Chrome or Chromium)
npm run docs           # docs/api.md, written again from the sources
npm run check          # the type check, the unit tests, the build and the reference's check
```

| Path | What it is |
|---|---|
| `src/core/` | The model: window tree, session, link groups, collapse, drop zones, persistence, open intents, topics. Imports nothing. |
| `src/react/` | The provider, the desk and its parts, the two bars, the hooks. |
| `src/vanilla/` | The desk for a page without React. |
| `src/viewer/` | The file viewer: its arithmetic and its shell. |
| `src/locales/` | The label sets. |
| `src/styles/` | The stylesheets. |
| `src/theme.ts`, `src/settings.ts` | The theme as plain functions; the settings put on the page. |
| `dotab.config.schema.json`, `dotab.config.example.json` | The shape of a program's settings file, and dotab's own look written as one. |
| `test/` | Unit tests (`*.test.ts`), and `test/browser/`, the browser checks. |
| `demo/` | The demo program, in both forms. |
| `examples/` | The README's example, type-checked. |
| `docs/` | The concepts, the look, how to adopt dotab, and the generated reference. |

Rules the code keeps (the first three are held by tests of their own, `test/structure.test.ts`
and `test/thin-renderer.test.ts`):

- `src/core/` imports nothing but itself and names no DOM global, so it runs under `node --test`.
- An operation that changes nothing returns the very session it was given.
- A component applies no session operation itself: only the session hook imports one, and a
  component calls what that hook hands down.
- The tests run the TypeScript sources as they are (Node strips the types), so the sources use no
  `enum`, no `namespace` and no parameter properties, and every relative import ends in `.ts`.

The browser checks write their results and pictures to `test/browser/out/`. `CHROME` names the
browser to use when it is not in a usual place, and `DOTAB_SCRATCH` the directory for its
temporary profile.

## Limits

- **A tiling, not floating windows.** Every window is a slot of the tree.
- **Drags are the browser's own drag-and-drop**, so tabs and windows are dragged with a mouse or a
  trackpad, not by touch. Every drag has a way without one: a tab's menu moves it to another
  window, left or right along its strip, or splits it off, a window's menu (its drag handle,
  pressed) trades its place and sizes it, and a divider takes the arrow keys.
- **The keyboard does what the WAI-ARIA patterns ask and no more**: the tab strips, the menus,
  the dividers and F6 between windows. A program adds any shortcut of its own.
- **One desk's tabs stay in that desk.** A tab cannot be dragged into another program or another
  browser window.
- **Topics reach the page they are announced in**, not other browser tabs or other people.
- **The browser checks run in Chrome.** Other browsers are not checked.
- **A surface must not measure itself once at mount.** A tab behind another has no size; measure
  in handlers or observers, and use `useTabVisible()` to rest while hidden.

## Ownership

dotab is the property of doubleO Co., Ltd. and is not licensed for use outside it.
