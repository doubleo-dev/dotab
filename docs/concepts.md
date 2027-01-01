# How dotab works

This document explains the design: what the desk is made of, which rules it keeps and why. The
reference (`docs/api.md`) lists every export; the look has its own document (`docs/look.md`).

## 1. The desk, as a person sees it

Opening a program shows one window filling the content area, with a tab strip along its top.
Every tab strip ends with a **"+" launcher** listing the surfaces on offer, under the program's
headings; a program that hands the desk a `launcher` of its own lists its own entries there
instead (its projects, say), under their groups, and opens what is chosen itself, told the window
whose launcher was used. An entry that is a list may bring its items (`children`), which stand under
it, set in, as a group named by it. In the menu the arrows, Home and End move, and a typed letter goes
to the next entry that begins with it. The same menu is drawn inside a window in exactly two places: the lone
window of an empty desk, and a window just split open and not yet given a tab.

Windows split right or down from their own controls, resize by dragging the divider between two
of them, swap by dragging one window's drag handle onto another, and close from their controls;
closing a window returns its room to its neighbour. None of it needs a drag: the drag handle,
pressed, opens the window's menu (trade places, make the sides equal, widen, narrow, make taller
or shorter by a twentieth of the split), and a divider taken by the keyboard moves by the arrow
keys. A window whose last tab closes, or is dragged
away, leaves the desk the same way when it has a neighbour; only the last window of the desk
stays, empty, with the launcher.

Tabs reorder by dragging within a strip and move between windows by dragging across strips.
Dragging a tab onto a window's **body** lights one of five zones: the left, right, top or bottom
quarter splits that window with the tab alone in the new half on that side, and the middle moves
the tab into that window's strip. The same moves need no drag: a tab's menu (the pointer's other
button, Shift+F10 or the Menu key) moves it to another window, named by its number and the tab it
shows, moves it one place left or right along its strip (the drop's own call, so the collapsed
strip moves it as a drag along it does), splits it off into a new window to the right or below,
closes it, or closes the other tabs of its window.

A tab closes by its close control, by its menu, by Delete, and by the mouse's middle button pressed
and released on it. The middle button does just what the close control does, to that tab alone: a tab
behind another closes without coming to the front, and a program hears of it as of any close. The
browser's own uses of that button (autoscroll, and pasting the selection on Linux) are kept off the
tabs. It does nothing new anywhere else: on the strip beside its tabs, on the "+", on the list of a
full strip's tabs, on a window's controls or in a tab's body.

In a launcher the key drawn at an entry's end (1 to 9 unless the program says otherwise:
`launcherShortcuts`) chooses the entry, pressed bare while the list has the keyboard.

From the keyboard each strip is one stop of the Tab order (the WAI-ARIA tabs pattern): the arrow
keys move along it, Home and End go to its ends, Enter or Space bring a tab forward, Delete closes
it (a window's last tab gives the keyboard to the desk's focused tab, or to an empty window's
launcher); F6 and Shift+F6 go from window to window. With Alt, Ctrl or the command key, and Delete
with Shift, a key is left to the browser. Tab in a menu closes it and goes on from where it was
opened, and a choice in a "+" launcher gives the keyboard back to the "+" (what the choice opens
may take it on); a menu with nothing to choose holds the keyboard itself, so Escape always closes it, and
a window whose menu would offer nothing (the lone window of a desk) has none. In a full
strip the tabs behind give up room until each name is down to eight Hangul letters' width (a
program may set another, `--dotab-tab-name-floor`; a shorter name stays whole). A strip whose tabs
do not fit even so scrolls by a button at each end and by the wheel, and a
button lists every tab of the window in a menu; the "+" stays in view, and every menu opens
inside the viewport.

None of these moves resets a tab. Splitting, resizing, swapping, closing a neighbour or moving a
tab to another window leaves every surface exactly as it was, scroll position included. A tab
that throws shows a failed-tab panel with a retry inside its own error boundary; it never blanks
the rest of the desk.

The whole arrangement survives a reload: the window tree with its split ratios, every window's
tab list, each tab's state, the link groups with what they share, and the focused tab.

## 2. A pure model and a thin renderer

Everything the desk *is* lives in one immutable value, the **session** (`src/core/session.ts`):

```ts
interface Session<S, G> {
  version: 1;
  tree: WindowNode;              // the window tree
  tabs: TabRecord<S>[];          // the open tabs, each with its state
  linkGroups: LinkGroup<G>[];    // named groups of tabs and what each shares
  focusedTabId: string | null;
}
```

Every change is a pure `(session, args) => Session` operation: `openTab`, `closeTab`, `moveTab`,
`moveTabIntoSplit`, `splitWindowEmpty`, `swapWindows`, `closeWindow`, `resizeWindow`,
`setTabState`, `createLinkGroupWithTab`, `driveLinkGroup` and the rest. They are tested directly
under `node --test`, with no DOM and no test framework.

The rendering layer only draws the session and dispatches those operations. One hook owns the
value (`useDotabSession`, mounted once by `DotabProvider`); a component never applies an
operation itself, it calls what that hook hands down. This is what keeps the part that needs a
browser to test as small as it can be.

Three rules of the model are easy to miss from the operations' names:

- **An operation that changes nothing returns the very session it was given.** A surface may
  write the state it already holds on every render; nothing renders again and nothing is written
  to storage. Payloads are compared structurally (`sameValue`), so they must be plain data.
- **Ids are minted clear of the session they join.** The id counters restart at 1 on every page
  load while a stored session carries ids from earlier loads, so every fresh `tab-N`, `window-N`,
  `held-N` or `follow-N` is checked against the session before it is used.
- **An emptied window with a neighbour leaves the desk.** `closeTab`, `moveTab` and
  `moveTabIntoSplit` collapse the split whose window they emptied. The tree-level operations in
  `windowTree.ts` keep an empty window; the session decides.

### The window tree

A binary split tree (`src/core/windowTree.ts`). A leaf is a window: an ordered list of tab ids
and the one in front. A split holds two nodes side by side (`row`) or one above the other
(`column`) and the share of the room the first takes, clamped to [0.1, 0.9].

### What a tab holds

```ts
interface TabRecord<S> { id: string; typeId: string; title: string | null; state: S }
```

`typeId` names a **tab type** of the program's registry. `title` is a title a person gave the
tab, `null` meaning the type's own. `state` is the program's own plain data: what the tab is
bound to and how it shows it. The model never looks into it. A program declares its shape with
the `S` type parameter, usually a union over its tab types, and guards it on load.

A tab type is single-instance unless it says `multiInstance: true`: opening it again brings its
one tab forward (and hands it the state asked for, so an intent that names a subject does not
land on whatever the tab happened to show). A multi-instance type opens another tab each time.

## 3. The renderer is flat

`layoutWindowTree` turns the tree into one rectangle per window and per split, as fractions of
the desk. The desk draws every window as an absolutely positioned slot in one list keyed by the
window's id, every divider in one list keyed by the split's id, and every open tab's body in a
layer of its own keyed by the tab's id, laid over the body area of the window that holds it.

Flat, not nested, because React remounts an element whose place in the tree changes. With the
windows nested inside the splits that hold them, splitting a window or lifting a neighbour after
a close would reset every tab below that point. Flat, a split, a divider drag, a swap, a tab
moved between windows or the collapse to one strip only changes rectangles.

**Every tab in every window stays mounted; the inactive ones are hidden.** Rendering only the
active tab would unmount the others, and an unmounted subtree's state is gone. Two things follow
for a surface:

- It must not measure itself once at mount: a hidden tab has no size. Measure in handlers and
  observers.
- It should rest while hidden. `useTabVisible()` is true while the tab is its window's shown one
  and the browser tab itself is showing; a surface that polls reads it and pauses.

A tab's surface renders again when its own record, the link groups or the window holding it
change, and not otherwise: a divider dragged or a tab opened elsewhere renders no surface.

While a tab or a window is being dragged the bodies let the pointer through, so the window body
beneath still lights its drop zones and takes the drop. A drag carries a payload type of the
desk's own, so another desk on the page, or another program in the next browser window, neither
lights a zone for it nor takes it.

## 4. Link groups: tabs that move together

A **link group** is a named set of tabs with one state they share:

```ts
interface LinkGroup<G> { id; name; paletteIndex; scope: string | null; members: string[]; shared: G }
```

**The group is the single source of truth.** Any member may drive `shared` (`driveLinkGroup`); a
change from one tab updates the group, and every other member follows by deriving what it shows
from the group. A tab that is not a member cannot drive it. A surface therefore reads one value:
the group's while it is linked, its own state otherwise.

Groups are made on demand, named from an ordered palette (Amber, Cyan, Violet, Lime, Rose, Slate,
Teal, Coral, then "Amber 2" …), renamed by a person and pruned when their last member leaves. The
palette entry colours the members' tabs on the strip, so a person sees which tabs move together
without reading; the group's name is in each tab's tooltip and in its description for a
screen reader. A new group is named in the interface's language: each label set holds the eight
names (`linkGroupNames`; 호박, 하늘, 보라 … in Korean), and the desk's link control hands them to
`createLinkGroupWithTab` as `names`. A group keeps the name it was given when the language changes,
and a tint already held under its English name is passed over. A program's settings (`docs/look.md`,
"Settings") may give a palette of its own, of one to eight names and colours, in place of the eight. A group may be scoped to one thing (a document, a dataset); a tab's link control offers
only groups over the same thing, and two groups over the same thing are permitted, because a
person comparing two regions of one document wants two independent cursors. `rescopeLinkGroup`
turns a whole group to another thing at once.

There are two kinds of shared state, on purpose:

| | Kept where | Survives a reload | For |
|---|---|---|---|
| `linkGroup.shared`, driven by `driveLinkGroup` | the session | yes | a cursor, a selection: what a person would expect back |
| `useLinkedState(key, initial)` | memory, per group | no | a scroll position, a zoom: what should follow at once and not be stored on every tick |

### An item beside its list

A press on an item of a list opens the item beside the list and links the two (`src/core/beside.ts`):
the list's window splits and the item's tab stands alone in the new part, or, where a window for
items stands at its side already (`alongside`, `shareWith`, below), the tab opens there and nothing
splits. Either way it is focused, and the group the two are in holds the item pressed. From then on the list drives that tab. `pressListItem` is the
rule, and answers which of these it did:

| `how` | When | What a person sees |
|---|---|---|
| `drive` | the list is linked to a tab of the item's type, in front in its window | that tab shows the item; the focus stays on the list |
| `forward` | that tab is behind another, or the desk is collapsed | it shows the item and comes forward, focused |
| `join` | the list is in no link, and the one made for it before still holds a tab of the item's type, in front | the list joins it and drives it |
| `beside` | none of these, and there is room, or another kind of the list's items stands at its side, or another list's item does (`shareWith`) | the item opens at the list's side, linked |
| `tab` | none of these | nothing yet: the program opens the item as a tab (`openListItem` does so itself) |

**The place comes from the list's own window** (`besidePlace`, `BESIDE_STEPS`): the longer side
decides, a half from 1,200 pixels, a third from 1,800, a quarter from 2,400, at the right of a window
wider than tall and below one taller than wide. The size is the model's, the plane's pixels times
the window's fractions (`besidePlaceIn`), not the drawn box, which is a few pixels less by its half
of the dividers: half of a plane of 2,400 pixels counts as 1,200.

A program's own steps may reach down to a narrow screen, where those above give nothing. On a desk
that draws every division down (section 7) the item goes below the list, and the height of the list's
window as it stands there is what the steps are held against, whatever its width (`stacked`).
**The least step is the floor**: under it an item opens as a tab. To pick one, think of what must
still be read in each half: a heading of 26 pixels under a finger, and enough rows of the list to
press the next one. A half from 400 pixels leaves the list some 200, its heading and four rows;
with less, a tab serves better. On a screen wider than tall the same number is a width, and half of
it is what a surface must be readable in.

**The division follows the shape of its room.** A place taken from `besidePlaceIn` says how things
stand at the press; the desk then turns the division it made (`turnSplits`) when the room it divides
has become longer the other way by a tenth (`TURN_MARGIN`): side by side in room wider than tall, one
above the other in room taller than wide. A page zoomed, or a window made wider that is still taller
than wide, turns nothing; a screen turned on its side does. Nothing turns while somebody types under a
finger and the page only loses height, which is the on-screen keyboard's doing. The split says so by
its id, `follow-N`. A split a person makes on a stacked desk, where no side is offered, follows too.
Every other split is `held-N` and keeps the direction it was given; a program has that for an item
too with a place of its own, or none; one that wants its own place to follow says `kind: 'follow'` in it. A `split-N` is one an earlier
version stored: one across that parts a list from the item opened beside it is read as one that
follows, any other as held.

**The link is marked by its id alone**: `beside-N`, where a group a person makes is `lg-N`. It takes
the list's name, numbered where another group has the name ("Orders 2"), and the last tint no other
group holds, since groups made by hand take the first; with a settings file, of the program's own palette. The session gains no field, so a build that
knows nothing of this reads it. A list closed and opened again finds its link by that mark, that name
and the scope (`standingBesideLink`); a group a person made, or renamed, is not found and is left as
it is. A list that is itself in a group over another scope leaves that group when an item opens beside
it, since a tab is in one group only.

**A name belongs to one list, not to a type of list.** It is all that tells one list's link from
another's. Two lists of one name share a link: the second, opened while the first is still linked,
joins it and drives the first one's item. "Orders" may join the link of a list called "Orders 2",
even while its own still stands, since that is how a second link of "Orders" is numbered. And a name
in the interface's language is not found after the language changes.

**An item's type should be `multiInstance`.** The one tab of a single-instance type, open already, is
not opened again: it comes forward where it is and is linked there, so with the list in the same
window it covers the list. Opened as a plain tab (no room) while another list's link holds it, it is
handed the item's state and still shows what that link holds.

**A list may have several kinds of item**, each in a type of tab of its own: an order, and its
invoice. The list's link has no tab of the second kind when one is first pressed, and the list's
window, being what the first split left, has seldom room for another. So a press names the types of
the list's other kinds (`alongside`), and a tab of one of them, in the list's link and in another
window than the list's, marks the side: the item opens in that window, in front and focused, and
joins the link, with nothing split and no room asked. It does so also where that tab is hidden behind
another. Of several such windows it is the one with such a tab in front, else that of the first in
the link. From then on each kind is driven in its own tab, the one behind coming forward. A list
opened again joins the link made for it that holds a tab of the item's type, else one that holds a
tab of another kind (where that tab shares the list's window, only when there is room to split it). The members share one state, so a list with two kinds holds each under a key of
its own.

**Several lists may share one side.** Two lists as tabs of one window would each split it, though the
first one's item already stands beside them. A program that wants one side for all names, with every
press, the types of the tabs in which the lists of its desk open their items (`shareWith`): types of
items only, since a list is in its link too, and its own type would make its window a side. Where a
link made for another list (`beside-N`, over any scope) has a tab of one of these types in another
window than the pressing list's, the item opens in that window, in front and focused, with nothing
split and no room asked. The list has a link of its own with it, by its own name, so each list goes on
driving its own tab there and brings it forward from behind the other's. This comes last before a
split: the list's own tab, the link made for it before and the side of its other kinds come first. Of
several such windows it is that of a tab in front, the links taken from the one made last. Where none
of them is in front, it is the window of the first such tab in the link made last that has one. A link
a person made is no such side, nor is a link the list itself is in; one made here and renamed by a
person still is, since the mark is its id.

Which press counts, whether a person wants items beside at all (`beside`), what a list is called
and what its link holds are the program's.

## 5. Topics: tabs that read again

Tabs that are not linked may still show the same data. Each holds its own copy, so a change made
in one stands unseen in the other until something tells it. A tab that changes a thing announces
its **topic** (any string the program chooses); every tab that shows it holds the topic's version
as a reason to read again. A version is a counter and nothing more: no payload travels, so the
reader always fetches the truth itself.

The top bar's refresh button announces one reserved topic, and `useRefresh().generation` is its
version: a page that missed an event comes back current without a reload of the browser.

The other refresh is of **the tabs in view** alone: `refreshTabs(tabsInView(session), hook)`, the
button `RefreshTabsButton`, or, without React, `refreshTab` and `outside.refresh` of `mountDesk`. It
asks the tab in front of each window, and none behind another, through one hook of the program's
(`RefreshTab`), at most eight at once and each for at most twenty seconds, and says how many were
refreshed, held back or failed. The hook knows the program's tabs; what it owes them is that nothing a
person typed is lost: a tab with something unfinished in it is left as it is and answers `'held'`. In a
program whose surfaces read by `useRefresh().generation` the hook is one line,
`(tab) => topics.announce(tabRefreshTopic(tab.id))`, which raises that number inside that tab alone; it
answers at once, so "refreshed" then says that the tab was asked. A hook that returns the promise of
the read says when it is over, and that it failed.

Only what is announced in the page is seen. Carrying a change made elsewhere is the program's
part: announce the topic when its server says so, from wherever that is heard
(`pageTopics().announce('tasks')` needs no component). The page has one bus, which every
provider uses unless it is handed its own: two desks on one page hear each other's topics, and a
provider handed a bus of its own hears only that. The bus belongs to the page, so a program that
renders on a server announces nothing there.

## 6. Persistence

The session is JSON (`encodeSession`, `decodeSession`) and a **store** keeps it between visits
(`createLocalStorageStore(key)`; any object with `load`, `save` and `clear` will do). The decoder
never throws: anything that is not a session in exactly this schema decodes to `null`, and the
desk starts from `initialSession` (a first visit's arrangement, or what an older format of the
program's own is migrated to) or from one empty window.

What decodes is repaired before use (`repairSession`): the ids of tabs, windows, splits and link
groups unique, every id on a strip backed by a record, a window's active tab one of its strip, no
record without a window, each link group naming only open tabs and each tab in one group, the
focus on an open tab.

Three things are the program's to decide:

- **The key.** Give each program its own and put a version in it.
- **The guards.** `isTabState` and `isShared` say whether a stored payload is one the program can
  still read. A session holding one that is refused does not decode at all: a desk half
  understood is worse than a fresh one.
- **Renames.** `renamedTabTypes` opens a tab stored under a type's old id as the type it became.

A stored tab whose type the program no longer registers stays on the desk and shows its type's id
in place of a surface. Nothing a person arranged is dropped silently.

A program that can read an older shape of its own does so in `initialSession`: it runs when the
store gave nothing (no value, or one that did not decode) and before anything is written over
the stored value, so it may read that value itself and answer the session it becomes.

The stored value names what was open, never who is signed in. Keep tokens, passwords and keys out
of a tab's state.

## 7. A narrow viewport, a narrow window

### One strip

Unless a program asks otherwise, at 767 pixels and narrower the desk renders every open tab in ONE strip, in the windows' depth-first order,
with the focused tab in front. This is a projection (`projectSession`): the session's tree is not
touched, so widening the viewport restores every split and ratio.

The strip stands for every window at once and shows none of them, so it offers no control that
acts on a window: no split, no close-window, and no edge of its body splits. A tab opened from
its launcher joins the window of the tab in front, and a tab dropped on another tab of the strip
takes that tab's place in that tab's window.

### A narrow heading

A program may have its headings go by their own room (`narrowHeadings`, off unless given). A heading
is then narrow under 600 pixels (`NARROW_HEADING`), whether the screen or a division made the window
so, and in every window on a screen of 767 pixels and narrower. Without the option a heading is the
same at any width; the one strip of a collapsed desk is drawn by the same rules, but for the actions of a
window, which it has none of.

While the tabs would not all fit with their glyphs, the strip of a narrow heading draws their names alone, which leaves
more of them in view, and scrolls if even those do not fit. The glyphs are back as soon as there
is room for them, whichever tab is in front: pressing a tab never drops them or brings them back.
The price is that they go a little earlier than the tab now in front would ask for. What a press
may still move is the tabs themselves: the tab in front takes its own width, so where the names
alone just fit, a long one brought to the front makes the strip scroll and its scroll buttons
appear, and a short one brought there takes them away again. A tab's
tooltip still says its kind, and the list of a full strip still shows the glyphs. A wider heading
keeps the glyphs, full or not. Where the row is under 240 pixels a full strip has no scroll
buttons, so that the tab in front keeps its name; its list, a swipe and the wheel do their work.

A link-group control in the heading (`linkControl`) is one small button there, so that the strip has
the row: it shows the group's mark and opens the choices as a menu. Its place
stays, empty, while the tab in front is one the program gives no control, so that the strip keeps
its width. Renaming a group waits for a wider heading, or for the control a surface draws itself.

The buttons that copy the addresses of the tabs (`tabAddress`) stand in a narrow heading too while there is
room for one on every tab beside its glyph; where there is not no tab has one, whichever is in front, and no
glyph goes for their sake. The window's menu copies the address of the tab in front in either case, and a
tab's own menu that tab's. In a wider heading every tab has its button, and a strip is full so much sooner.

The window's own actions stand in one menu, which the move control opens when it is pressed: split
right and down, trade places with another window, even, wider, narrower, taller, shorter, close, as
far as each applies. The keyboard on a button that goes as the window narrows is on that control
afterwards, and back on the button when the window widens. Under a finger the control is 40 pixels
wide and every entry of the desk's menus 40 pixels high; the heading itself is 26, as in any window
there (24 with a mouse), and its tabs and buttons answer over the whole of it. With
`data-dotab-touch="same"` on the document's root both are as with a mouse.

### A desk that divides on a narrow screen

A program may have its windows there in place of the one strip:

```tsx
<Desk collapseQuery={null} stackQuery={STACK_MEDIA_QUERY} narrowHeadings />
```

`collapseQuery: null` never collapses. While `stackQuery` matches (`STACK_MEDIA_QUERY`: at most 767
pixels and taller than wide, or under 600 pixels whatever the height, so that nothing jumps when a
phone's keyboard takes half of the page) the desk draws every division down: the window at the left stands
above, the one at the right below. It is a projection, as the one strip is (`projectSession`,
`stackTree`): the session's tree is not touched, so on a wider screen, or one turned on its side, the
windows stand side by side again. Every division keeps its own ratio in both forms, and a divider
dragged in one changes the other.

There one split is offered in place of "Split right" and "Split down": "Split in two" for a window,
"Split into a new window" for a tab (the labels `splitWindow` and `splitTab`). A tab dragged to the
left edge of a body is offered the upper half, to the right edge the lower. **What is divided there,
an item opened below its list too, follows the screen**: when it widens, the two windows stand side
by side, the upper one at the left. A division made downwards on a wide desk stays one below the
other everywhere.

Without `stackQuery`, `collapseQuery: null` keeps the windows side by side at any width.

## 8. URLs

The session is never in the URL. A URL may carry an **intent** to open and focus one tab:
`resolveOpenIntent(pathname, search, options)` resolves a program's fixed paths and the generic
`/open/<tab type id>` form to a type id and the query's parameters, or `null`. The program turns
the parameters into a tab's state, opens the tab and navigates back to the desk's own address.
Only a registered type resolves.

## 9. What is tested, and how

- **The model** (`test/*.test.ts`, `npm test`): every operation over nested trees and stored
  sessions, the same-reference promises, the collapse projection, the drop-zone geometry, the
  decoder over malformed input of every kind, link-group semantics, topics, the plain helpers.
- **The structure** (`test/structure.test.ts`): the core imports nothing but itself and names no
  DOM global; nothing outside the rendering layer imports a value from React.
- **The browser** (`test/browser/`, `npm run test:browser`): the demo driven in headless Chrome
  for what only a browser can show: pointer drags and drop zones, the launcher's place, tabs kept
  mounted and their scroll kept, linked tabs following each other, what a reload brings back, the
  collapse as the viewport narrows, the bottom bar's groups that do not fit, both themes and the five languages.
- **The example** (`examples/first-desk.tsx`) is type-checked, and a test holds the README's copy
  of it to the file.
