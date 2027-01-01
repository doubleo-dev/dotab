# Changelog

dotab's versions are three numbers. From 5.0.0 on: an update that changes in a large way how the
screen as a whole looks or behaves is a major version; a change of the interface that a program
built on the version before cannot take as it is, is a minor one; everything such a program can
take without a change of its own, a new feature too, is a patch. A released version is never
released again under another number. Up to 4.10.0 a change that broke a program was a major
version and a feature a minor one, also where it changed a program's screen without its asking,
and no patch was tagged. Each version is an annotated tag `v<version>` on `main`. The versions up
to 2.13.0 were given on 2026-12-25 to the history that stood; the package's own version field read
0.1.0 until 2.16.0.

## 5.1.0 (unreleased)

A thin bar under the desk, for figures a program keeps in view. A minor version by the rule above for its words alone: a
dictionary typed as the whole set does not compile until it has them. Every other program takes it without a change of its own.

Added:

- `BottomBar`, `BottomBarGroup` and `BottomBarItem` (`dotab/react`), and `bottomBar` of `AppFrame`, which puts the bar under the
  desk. One line, 25 pixels high with its rule (`--dotab-bottombar-height`); it never wraps and never grows
- an item is a label, a value, a unit, a state (`ok`, `warn`, `danger`, `muted`) and a tooltip, all but the value as wanted; with
  `onClick` it is a button, with `href` a link. Figures have one width, and `reserve` keeps the room of a value's longest text
- a value of `null` or `undefined`, an empty text and `NaN` are drawn as a dash and read as "No value", and are never `ok`: that state is neither
  drawn nor read, while `warn`, `danger` and `muted` are ("No value, Danger")
- groups that do not fit go, those of least `priority` first, into a list behind a button at the bar's end, which shows the
  worst state among them
- the bar is a landmark, named by `label`. Nothing on it is announced as it changes; each item is read as label, value, unit, state, and the
  tooltip of a plain figure after them, each time
- the classes `dotab-bottombar…` (`docs/look.md`), which a page without React writes by hand, as it does the top bar
- seven words of `DotabExtraLabels` (`bottomBar`, `moreGroups`, `noValue`, `stateOk`, `stateWarn`, `stateDanger`, `stateMuted`);
  the Vietnamese, Uzbek and Kazakh ones have not been read by anybody who speaks the language

For a program built on dotab:

- nothing changes until it hands `AppFrame` a `bottomBar`: the frame, the desk and every size are those of 5.0.1
- to have one: `<AppFrame bottomBar={<Figures />}>`, where `Figures` is a component of its own that reads the figures and returns a
  `BottomBar`. "Figures in a bar under the desk" in `docs/adopting.md` has it whole. The desk is then 25 pixels less high
- a dictionary of a program's own typed as the whole (`DotabAllLabels`) does not compile until it has the seven new words; a
  partial one shows them in English
- it may rely on this: the bar's height is the token's at every width, a group is on the bar whole or not at all, and a narrower bar
  shows no group that a wider one put away
- while the list is open its groups are drawn twice, in it and unseen on the bar: nothing in a group should have an id
- the height is a token, set in a sheet; a settings file has no entry for it, as it has none for the top bar's

## 5.0.1 (2026-12-29)

A page with many dropdowns no longer stands still as they are drawn. A patch by the rule above: a program
built on 5.0.0 takes it without a change of its own.

Mended:

- taking over many selects, a part of the page with many swapped in, and a script that sets many asked for a style pass of the whole
  page for each: a table of 124 held Chrome for six seconds. They ask for all at once now, reading first and writing afterwards,
  and write only what changes

For a program built on dotab:

- nothing to do. A select hidden by a class, and the name a label around it gives, show in the button a microtask later than
  before, and before the page is painted

## 5.0.0 (2026-12-28)

A dropdown of dotab's own in place of the browser's, every list that opens a little denser, and a window that floats over
the desk. A major version by the rule above: the screen of every program changes in a large way without its asking (its
selects of dotab's parts are drawn and opened anew, its lists are lower and smaller in type), and a dialog becomes a window
that is moved and resized where a program asks for it.

### Touch as a mouse, for a program that asks

Added:

- `data-dotab-touch="same"` on the document's root (`<html>`): everything of dotab's is drawn and reached under a finger exactly
  as with a mouse. No size, gap, reach or look hangs on the pointer then: a window's heading, the rows of every list, the menus of
  narrow headings, the dividers, the link control's dot and pen, the marks of a tab, a floating window's grip, the file viewer's bar,
  and the keys of the launcher, which are drawn there too

For a program built on dotab:

- one that sets nothing sees no difference: touch keeps its sizes
- the attribute stands in the page before dotab is drawn (in the markup, say), and on the root of every document that holds a part of
  dotab: the page in a file viewer's frame has a root of its own
- what a finger does is as it was: a pinch and a swipe over a file, a tap the browser gave to the mark beside it, and the desk that
  stands still while an on-screen keyboard takes its height
- a rule of a program's own for touch is the program's to put under the switch

### The dropdown and the lists

Added or changed:

- `ownSelect(select)` takes over a native `<select>` and answers `{ sync, release }`; `ownSelects(root)` every one under
  `root`, those that come later included, and answers the way to stop; `closeSelectList()` closes the open list, for a
  press the page does not hear (inside a frame). All three from `dotab/vanilla`. `OwnSelect` of `dotab/react` is a
  `<select>` drawn so
- the select stays in the document as the one truth: its value, form, validation, label, options, `input` and `change`.
  It keeps its place and size, unseen and out of the tab order, with a button over it that opens a listbox in the top layer
- a choice the form refuses is said in the browser's own words under the control, in the page's flow, until it is made
- a sheet of its own, `dotab/styles/select.css`, which `dotab/styles.css` holds
- dotab's own selects (the file viewer's zoom, the link control, `TopBarSelect`, `LocaleSwitch`) are drawn so
- `--dotab-list-type` (13px) and `--dotab-list-row` (27px): the type and the least row of every list that opens. The type
  was 14 pixels, a row 29 in a menu and 31 in the launcher; under a finger no row is lower than it was: 31
  pixels at least, 40 where it was 40 (a launcher of two levels, the menus of a desk with narrow headings), and 40 in a dropdown
- `typedLauncherEntry` is exported from `dotab/core`: where typed letters lead in a list of names

For a program built on dotab:

- its bar's `TopBarSelect` and `LocaleSwitch` and the link control are a `button.dotab-select__button` over the select: a
  test that presses or focuses the select presses the button; one that sets its value goes on working
- a page that loads the file viewer without `dotab/styles.css` loads `select.css` beside `viewer.css`
- a select of the program's own stays the browser's until the program takes it over. A `multiple` one, and one inside
  `[data-native-select]`, is left alone
- a sheet that styles its selects styles `.dotab-select__button` with them, and gives `.dotab-select` a width it gave as a share
- a program that saves by Enter on a select says `data-enter="leave"` on it: Enter then opens nothing and reaches the
  program's listeners, its target the button
- a script sets the select as it always did (`value`, `selectedIndex`, `option.selected`, new options): the button follows
- a program that wants the lists as they were sets the two tokens to `14px` and `29px`

### The floating window

Added or changed:

- `floatWindow(dialog, options)` (`dotab/vanilla`, `dotab/react`) opens a `<dialog>` as a floating window: moved by its bar,
  resized from four edges and four corners by a mouse or a finger, and by the arrow keys (with Shift: resized) at
  the grip in its corner; modal or beside the page; kept inside the page; full width and fixed at 767 pixels or less
- `FloatingWindow` (`dotab/react`) is the component over it, with a bar, a title and a close mark
- `moveFloat`, `resizeFloat`, `keepFloatInside`, `isFloatPlace`, `FLOAT_EDGES` and `FLOAT_MIN_SIZE` (`dotab/core`) are its arithmetic
- the token `--dotab-float-overlay`, the dimming behind a modal one, the classes `dotab-float…` (`docs/look.md`), and two words in each language: `floatGrip`, `floatGripHint`

For a program built on dotab:

- nothing changes until it calls either. `dotab-dialog` and its backdrop are drawn as before where no `floatWindow` opened them
- a dialog that scrolled itself needs an element inside that scrolls (`dotab-float__body`): a floating window does not clip
- a `dotab-dialog` that is floated has no padding of its own (1.75rem and 2rem otherwise): its title lies along the edge as a bar,
  and the room round the rest belongs to the element that scrolls
- a floating window is not printed: what floats over a page is no part of it. A program that prints one says so
  (`.dotab-float[open] { display: flex; }` in its own print sheet)
- an element in the bar that only listens for clicks (a `span`, an element of the program's own) moves the window until it has
  a control's role or `tabindex="0"`
- a floating window has one more stop of the Tab key, its grip, after everything it holds

## 4.10.0 (2026-12-28)

Each entry of a launcher may have a key, drawn at its end, that chooses it.

Added or changed:

- in the dropdown of a "+" and in an empty window's list, of types and of a program's own entries alike, the
  first nine entries in the order drawn (children in their place) show the keys 1 to 9. The key, pressed bare
  while the list has the keyboard, does what a press on the entry does. An open dropdown takes it also while the
  keyboard is still on the "+", as after a press of the mouse
- `launcherShortcuts`, on `Desk` and `mountDesk` (`shortcuts` of `TabLauncher`), says which keys: `false` for none,
  or `(entry, place) => key`. `shortcut` of a `LauncherEntry` (a child too) and of a `TabTypeDefinition` is that
  entry's own key and goes before it; `null` is none
- `launcherShortcuts(entries, shortcuts)` of `dotab/react` answers the keys as they are given out

For a program built on dotab:

- its launcher shows 1 to 9 and takes them without its doing anything; `launcherShortcuts: false` leaves it as it was
- a key is what `KeyboardEvent.key` gives, a letter in either case; the keys the launcher uses itself (the arrows,
  Home, End, Enter, Space, Escape, Tab) cannot be given; of two entries with one key the first in the order drawn has it
- a key pressed by itself goes before the typed letters that find an entry by its name: a program whose names begin with
  figures, or that gives letters as keys, can no longer find an entry by typing those first. Within 0.7 seconds of a
  letter that led to an entry a key is one more letter of the name, and chooses nothing
- a key is the character typed: a keyboard whose figures stand behind Shift gives 1 to 9 with Shift
- the text content of an entry's element ends in its key: read `.dotab-launcher__label` for the name. The key is
  hidden from a screen reader, which is told it by `aria-keyshortcuts`
- the hint is not drawn where the pointer is a finger
- no word was added in any language

## 4.9.0 (2026-12-28)

A window's heading is three pixels higher.

Added or changed:

- a window's heading is 27 pixels high above its rule, 29 under a finger (4.5.0 to 4.8.0: 24 and 26):
  `--dotab-window-header-height` is `28px`, `30px` under a finger, the rule counted. A tab, its two marks and
  a narrow heading's one control are as high as the heading; a tab's name stays 13 pixels and stands in the middle
  under the line along the tab's top; the controls of a wide heading stay 24 pixels high

For a program built on dotab:

- what it measured against a heading of 24 or 26 pixels it measures again: a tab's body begins 3 pixels lower and is
  as much less high, in every window of a desk divided downwards
- a program that sets `--dotab-window-header-height` itself keeps its own height

## 4.8.0 (2026-12-28)

A program's own launcher may list the items of a list under it, and a typed letter finds an entry.

Added or changed:

- `children` of `LauncherEntry`, one level: an entry's own items, drawn under it, set in, in a `role="group"`
  named by the entry's label, on the "+" and in an empty window alike. The arrows, Home and End walk both levels
  in the order seen; a child is chosen as any entry is (`onChoose` is handed the child). A child that cannot be
  drawn costs that child, not its entry (`drawableLauncherEntries` counts it)
- under a finger every entry of a launcher of two levels is 40 pixels high
- a typed letter in either launcher, of types or of entries, goes to the next entry that begins with it, round the
  end; the same letter again goes on to the next, and letters typed within 0.7 seconds of one another to the
  entry that begins with them. A Hangul consonant stands for the syllables it begins. A letter that finds an entry
  goes no further than the menu, so a program's own one-letter shortcut does not act on it
- the keys of an input method's composition are left to it: its Escape no longer closes the launcher
- the ids of a launcher's headings are its own also where a page holds two desks

For a program built on dotab:

- a program without `children` sees its launcher drawn as before. Two things of the keyboard differ for it too: the
  typed letters, and an Escape that ends a composition, which leaves the menu open
- an entry of an empty window's list keeps its element, and the keyboard its place, while the program's list changes
  around it
- the ids of the headings read `dotab-launcher-<n>-heading-<n>` (they were React's); nothing should name them
- no word was added in any language

## 4.7.0 (2026-12-28)

Two parts of a program's own bar: the link control, once in place of one in every heading, and a button that
refreshes the tabs in view, the same in every program. The name of a link group is a field only while it is
changed.

Added or changed:

- `outside.link`, on `Desk` and `mountDesk`: an element of the program's own (of its bar, say) that the link
  control is drawn in, once, for the tab in front of the window with the focus, in place of one in every
  heading. For a tab that cannot be linked it does nothing, and says so
- there the control has a second form, a dot in the group's colour (a ring for none) that opens the groups as
  a menu; the program's sheet says where it is shown (`dotab-common` in `docs/look.md`)
- the element of `outside.link` and of `outside.refresh` stays the program's: it may be emptied or filled anew
  (what is dotab's comes back into it) and taken away, when the link control stands in the headings again
- the field that renames a link group is opened by a pen beside the select and stands in its place: Enter and
  leaving it keep the name, Escape leaves it as it was. Until now the field always stood open
- `RefreshTabsButton` (React) and `refreshTab`, `onRefresh` and `outside.refresh` of `mountDesk`: a button
  that has the tab in front of each window read again, through one hook of the program's (`RefreshTab`:
  `'refreshed'`, `'held'` for a tab with something unfinished in it, `'failed'`), and no tab behind
  another. It is busy meanwhile (its arrow turns, unless the person asked for less motion), takes no
  second press, keeps the focus, and says how many tabs were refreshed, held back or failed
- `tabsInView` and `refreshTabs`, the command itself (at most eight tabs at once, each for at most twenty
  seconds; it never rejects), and `MountedDesk.refreshTabsInView()`
- `tabRefreshTopic(tabId)`: announced, it raises `useRefresh().generation` inside that tab alone
- `busy` of `TopBarButton`, and the look of a bar button that carries `aria-busy="true"`
- five words of `DotabExtraLabels` (`refreshTabs`, `tabsRefreshed`, `tabsHeld`, `tabsFailed`,
  `noTabsToRefresh`); the Vietnamese, Uzbek and Kazakh ones have not been read by anybody who speaks
  the language
- the labels `renameLinkGroupNamed` and `cannotLink`, in the five languages (the Kazakh, Uzbek and Vietnamese
  ones read by no speaker yet)

For a program built on dotab:

A program that sets nothing new sees this of the link control in a window's heading, against 4.6.0:

- the field that renames a group is there only while its pen is pressed open. `.dotab-link-control__rename`
  is not in the page before that (a test or a script presses `.dotab-link-control__pen` first), stands in the
  select's place and is 9rem wide in a heading (it was 6.5rem)
- a changed name is kept on leaving the field, as before, and by Enter, after which the focus is on the pen and
  no longer in the field; Escape, which did nothing there, drops what was typed
- the control of a linked tab is 175 pixels wide (it was 255), of any other 129 as before; the heading is as
  high as it was
- its parts stand in the order badge, select, pen (it was select, badge, field), and the select's tooltip is the
  name of the group (it was "Link group"; without a group it still is)
- a desk stored by 4.6.0 is read as it is, and 4.6.0 reads what this version stores

And whoever uses more of dotab than that:

- a dictionary of a program's own typed as the whole (`DotabAllLabels`) does not compile until it has the seven
  new labels, as with 4.5.0; a partial one shows them in English
- `RefreshButton` is as it was. "The refresh of the tabs in view" in `docs/adopting.md` says how to take up the new
  button, and what the CELLTRACE application would change

## 4.6.0 (2026-12-28)

A file viewer's shell: the bar, the keys, the wheel and the fingers over what a program draws.

Added or changed:

- `dotab/viewer`, an entry of its own without React, and its sheet `dotab/styles/viewer.css`:
  `mountViewer(element, document, options)` shows a document of pages the program draws one by one
  (`kind: 'pages'`; a picture is one page), one built of elements (`'elements'`) or a video or sound
  (`'media'`). Zoom from 25 to 500% by the buttons, a menu, Ctrl with the wheel about the pointer, Ctrl with
  `+`, `-` and `0`, and two fingers; fitted to the width or whole, for a large
  photo smaller than that too; one page at a time or all under one
  another; a page number to type; print, which the program does; for media play, the place in time, the
  level, full screen and their keys
- `do(command)` for a program that holds the viewer in another window, `isViewerCommand` and `readViewerLook`
  for what comes from there or from a store
- bounds of its own: `maxPixels` for all drawings that stand at once, `maxPages` for the pages laid out,
  `drawTime` for one drawing; a document without pages or with a size that is none is refused with a
  `ViewerRefusal`, and `ready` says how many pages the file has and how many are shown
- where a size asks for more pixels than that the pages are drawn less sharp, which the viewer says and `look()`
  tells (`softer`)
- `--dotab-viewer-scale` on each page, for a layer of text that stays over its words, and `refresh()` for a
  document of elements whose pages are still arriving
- its words in the five languages, `viewerLabelsFor`, apart from the desk's. The Vietnamese, Uzbek and Kazakh
  ones have been read by nobody who speaks them

For a program built on dotab:

- nothing to follow: no entry that was there reaches the viewer, and the desk's sheet does not hold it
- a canvas or bitmap `draw` has given belongs to the viewer, which empties it: never keep one or use it again
- the viewer draws no file: what reading one may cost, and where a stranger's file is read, stay the program's

## 4.5.0 (2026-12-28)

A button copies the address of a tab.

Added or changed:

- `tabAddress`, on `Desk` and `mountDesk`: the address that opens a tab, or `null` for a tab without one.
  Each tab with an address then carries a button before its close mark that copies it, a tab behind without
  coming forward, and a tab's menu, and the menu of a window with a narrow heading, the entry
  `copy-address`. A narrow heading without room for the button on every tab has it on none, and the entries
  only. The clipboard API is used where there is one, else the browser's copy command, so it works over
  plain HTTP; where neither does, the address is shown, selected, to be copied by hand. What became of it is
  said once to a screen reader, and shown on the button for two seconds. A press within half a second of a
  button's coming to stand where it is, as the second of a double press on a tab's name may be, copies nothing.
  From the keyboard the arrows go from tab to tab as before, and Tab from the tab they are on to its button
- `--dotab-tab-name-size`, `13px`: a tab's name is a little smaller than the page's text (it was 14 pixels), and
  its floor with it (104 pixels, it was 112). A heading is 24 pixels high above its rule with a mouse and 26
  under a finger (they were 26 and 28)
- the marks of a tab stand close, measured from ink to ink: about 4 pixels from the name to the copy mark, 6 to the
  close mark, 6 to the tab's edge, and 6 from its other edge to the glyph. The close mark is a drawing in place
  of the letter "×". **Beside a copy button it is 15 pixels wide to press, and the button as much**, less
  than the 24 of every other control: a tab's menu, Delete and the middle button do the same. Under a finger
  a tap from 8 pixels left of the copy mark's middle to 8 right of it copies, and one 10 right of it closes the
  tab; dotab goes by where the finger was, since a browser may give a tap to the mark beside it: one at the very
  start of a tab no longer closes the tab before it either, nor does the second press of a double one on a
  name close the tab whose mark came under it (marks pressed one after another in one place close as before). A tab without a
  copy button keeps its 24 pixels
- the labels `copyAddress`, `copyAddressOf`, `addressCopied`, `addressNotCopied` and `address`, in the five languages. The
  Kazakh, Uzbek and Vietnamese ones are translations that no speaker has read yet

For a program built on dotab:

- nothing to follow: without `tabAddress` a desk is drawn as with 4.4.0
- with it, `tabAddress` is called while the desk renders and again at the press, so it must be pure and
  cheap; each tab is wider by the button, so a strip is full, and scrolls, sooner; the button of the tab the arrows
  are on is a stop of the Tab key after it
- a sheet or a test that counts on a heading of 27 or 29 pixels finds 25 or 27; a program that wants the
  earlier name sets `--dotab-tab-name-size: 14px`, and `--dotab-window-header-height` for its room
- a test that finds the close mark by its text finds none: its class, or its `aria-label`, is what to go by
- a full dictionary of a program's own (`DotabAllLabels`) needs the five labels; a partial one is as good as before

## 4.4.0 (2026-12-27)

A division made for an item beside its list follows the shape of its room and no longer turns
because the screen changed its size, and the tab strip is as high as its names need.

Added or changed:

- `kind` (`SplitKind`), on the place of an item (`BesidePlace`) and on `splitWindow`,
  `splitWindowWithTab`, `splitWindowEmpty` and `moveTabIntoSplit`: `'held'`, the default, keeps the
  direction the split was given; `'follow'` has it follow the shape of the room it divides, side by
  side where that is wider than tall and one above the other where it is taller than wide, turned
  only once the other side is longer by a tenth. `besidePlace` and `besidePlaceIn` answer places
  that follow, and so does the tab's own `openListItem`
- `turnSplits`, `followShape`, `followsShape`, `adoptEarlierSplits` and `TURN_MARGIN` are the pure
  parts. The desk turns what follows as its plane changes, by the action `turnSplits` (optional, as
  `closeOtherTabs` is), and not while the on-screen keyboard takes height from the page
- a window's heading is 26 pixels high above its rule with a mouse and 28 under a finger (it was 33
  with the link control in it, 31 without, and 40 in a narrow heading under a finger), and a tab's name
  stands in the middle of what is under the line along the tab's top, on one line in every tab. A tab,
  its close mark and the heading's buttons answer inside the heading, and nothing of them reaches out of it

Put right:

- a division made on a stacked desk (`stackQuery`) was kept as one across and stood side by side as
  soon as the query stopped matching, in a window still taller than wide: a page zoomed out by one
  step turned it, and zoomed in turned it back. One made there now follows, for an item at a computed
  place or by a person

For a program built on dotab:

- nothing to follow for a program that opens its items by the tab's own `openListItem`, or at the
  place `besidePlace` or `besidePlaceIn` gives. A test that compares that place whole finds `kind` in it
- a place of a program's own keeps its direction, as it did; `kind: 'follow'` in it has it follow
- the session of a desk changes as a division turns (the split's `direction`), so a listener is told;
  on a stacked desk a division that follows is stored as `'column'`
- a split's id is `held-N` or `follow-N` where it was `split-N`. A stored desk reads both ways: 4.3.0 takes
  the new ids as they are, and a `split-N` across between a list and the item opened beside it is read as
  one that follows. One down keeps its direction, also where 4.3.0 made it for an item
- a sheet or a test that counts on a heading of 32 or 41 pixels finds 27 or 29
  (`--dotab-window-header-height`, which a program may still set)
- as before, `STACK_MEDIA_QUERY` stacks every page under 600 pixels, so a division in one wider than tall
  still turns at that width. In nearly square room, within the tenth, a division that is open stays as it
  stands, where an item pressed anew might open on the other side

## 4.3.0 (2026-12-26)

An item opens where another list's item already stands: a desk keeps the division it has.

Added or changed:

- `shareWith`, on `pressListItem`, `openLinkedBeside` and `openListItem` (the pure one, the action
  and the tab's own): the types of the tabs in which the lists of a desk open their items. Where a
  link made here for another list (`beside-N`) has a tab of one of them in another window than the
  list's, an item that would split the list's window opens in that window instead, in front,
  focused and linked to its own list, with nothing split and no room asked. It comes last before a
  split: the list's own link's tab and its own other kinds (`alongside`) go first. Of several such
  windows, that of a tab in front, the link made last first; else that of the first such tab in
  the link made last that has one

For a program built on dotab:

- nothing to follow: a call that names no `shareWith` does what it did
- a program that names it names the types of items only: a list is a member of its own link, so
  a list's type would make that list's window a side and an item would open over the list.
  `'beside'` may answer a press for which `place` was `null`. A link a person made is never a
  side; one made here and renamed by a person still is

## 4.2.0 (2026-12-26)

A desk may divide on the narrowest screen, and a window's heading works at any width.

Added or changed:

- `stackQuery`, on `Desk` and `mountDesk` (with `collapseQuery: null`), and `STACK_MEDIA_QUERY` (at most
  767 pixels and taller than wide, or under 600 whatever the height, so that a phone's keyboard moves
  nothing): while the query matches, every division is drawn down, windows side by side standing one
  below the other; the session is not touched, and a wider screen shows them side by side again by
  their ratios. `stackTree`, and `stacked` on `projectSession`, `offeredDropZone`, `splitForZone`,
  `besidePlaceIn` and `openListItem`, are the pure parts; the desk then carries `dotab-desk--stacked`
- a division made there follows the screen: it is kept as one across, below while the desk is stacked
  and side by side once it is wide. One split is offered in place of two: "Split in two" for a window,
  "Split into a new window" for a tab (the new labels `splitWindow` and `splitTab`, menu entry `split`)
- there an item opens below its list, by the steps the height of the list's window reaches
- `narrowHeadings`, on `Desk` and `mountDesk`: a window's heading goes by its own room. In a window
  under 600 pixels (`NARROW_HEADING`), and in every window on a screen of at most 767, the strip draws
  names alone while its tabs do not fit with their glyphs, the link control is one button, and the
  window's actions stand in the menu of its one control; the keyboard follows as a heading changes.
  Under a finger the heading is 40 pixels high, every entry of the desk's menus as high, and a divider
  is taken from a little beside its bar. The desk carries `dotab-desk--narrow-headings`

Put right:

- a menu of the desk that closes because the browser's window changes its size gives the keyboard back
- "Close window", pressed from the keyboard or with a pointer, leaves the focus on the tab in front of the desk
- the keyboard on the list button of a full strip goes to the strip's tab when the strip has room again

For a program built on dotab:

- nothing to follow for a program that sets none of `stackQuery`, `narrowHeadings` and `collapseQuery`,
  unless its own tests expect the focus on the page's body after a window is closed or a menu is
  closed by a resize: it is on the desk now (see "Put right")
- with `narrowHeadings` a narrow window has no "Split right", "Split down" and "Close window" buttons:
  they are the entries `split-right`, `split-down` and `close` of `.dotab-menu[data-menu="window"]`,
  opened by `.dotab-window__drag-handle`, which is then named "Menu of Window 1". The window carries
  `dotab-window--narrow`. A program whose own `collapseQuery` ends below 767 pixels has narrow headings
  from there to 767, however wide its windows
- a program that finds an item's place itself hands `besidePlaceIn` its steps and `stacked`
- a program with words of its own gives `splitWindow` and `splitTab`; left out, they are English
- `TabStrip` takes `narrow`; `collapsed` still does the same

## 4.1.0 (2026-12-25)

A list with more than one kind of item opens each of them at its side.

Added or changed:

- `alongside`, on `pressListItem`, `openLinkedBeside`, `openListItem` (the pure one, the action
  and the tab's own) and `standingBesideLink`: the types of the tabs a list's other kinds of
  item open in. Where the list's link has a tab of one of them in another window than the
  list's, an item opens in that window, in front, focused and linked, with nothing split and no
  room asked; a list opened again joins the link that still holds a tab of either kind (one
  found by another kind's tab only where the item then opens beside the list)

For a program built on dotab:

- nothing to follow: a call that names no `alongside` does what it did
- a program that names it: the tabs of a link read one `shared`, so hold each kind of item
  under a key of its own; and `'beside'` may answer a press for which `place` was `null`

## 4.0.0 (2026-12-25)

A program keeps one settings file for dotab's look: the theme's colour, the link groups, dot or
tab colour.

Added or changed:

- a settings file (`dotab.config.json` by convention; a JSON Schema and an example stand in the
  repository) that a program hands to the provider or to `mountDesk`: the theme's colour, one
  for both themes or one for each; the link groups' palette, one to eight entries, each with a
  default name (one, or one for each language) and a colour; and the sign of a link group,
  `"tab"` (the tab's own colour) or `"dot"` (a dot after the tab's name)
- `readSettings` fills what is left out, falls back entry by entry, and answers the settings
  with the problems it met and the colours it moved; `applySettings` sets the result on the
  document's root, through script alone; `settingsProperties` gives the same for a sheet
- every drawn colour is derived from the one a program gives, so that an ink reads at 4.5:1 and
  a line or a dot at 3:1 whatever colour is given; a colour that would not is moved, and told
- a new link group takes its default name and its tint from the settings, also one made by
  opening a tab beside its list
- no settings at all is the look of 3.0.0, but for the dashed outline of a drop on the tab in
  front, which takes the stronger accent

For a program built on dotab:

- the accent's and the link groups' tokens in `tokens.css` now read
  `var(--dotab-dark-…, <colour>)` and `var(--dotab-light-…, <colour>)`: a test that reads the
  sheet's values as plain colours must take the fallback, and a loop that resolves `var()`
  must know a fallback. In a browser the computed values are colours as before
- a sheet that sets `--dotab-on-accent` must set it for the light theme too
- a sheet that sets one of these tokens itself still wins over the settings: take the rule
  out to let the file decide
- `createLinkGroupWithTab`'s `palette` and the answer of `linkGroupNamesFor` are plain lists
  of names; `openLinkedBeside`, `pressListItem` and `openListItem` take `palette`
- under the sign `"dot"` a linked tab carries `dotab-tab-strip__tab--dotted` in place of
  `--linked`; `data-link-slot`, the tooltip and the description stand under both

## 3.0.0 (2026-12-25)

A tab opened beside its list, in a window and a link made for it, is the library's own.

Added or changed:

- an item pressed in a list opens beside the list (or below it, in a window taller than wide),
  in a window made by a split whose share follows the list's own window (a half from 1,200
  pixels of its longer side, a third from 1,800, a quarter from 2,400; none below), the two
  tabs joined in a link group made for them and joined again the next time; a link a person
  made or renamed is left alone, and a linked tab hidden behind another comes forward
- `tab.openListItem` and the action `openListItem` do it for a program without a rule of its
  own; `besidePlace`, `besidePlaceIn`, `openLinkedBeside`, `pressListItem`, `openListItem`,
  `standingBesideLink` and `isBesideLinkGroup` are the pure parts, in the core
- `paletteSlot` stands in the core as well

For a program built on dotab:

- `TabHandle` has a new required member, `openListItem`: a program that builds a handle of its
  own must give it one. `DotabActions.openListItem` is optional
- a link made this way has the id `beside-<n>`; dotab's other link groups keep `lg-<n>`
- an item's type should be `multiInstance`, and a list's name must belong to one list: the
  guides say what happens otherwise

## 2.16.0 (2026-12-25)

A tab in a link group wears its group's colour, and a collapsed desk leaves the strip its room.

Added or changed:

- a tab in a link group wears the group's colour, not a circle: a pastel ground, and a strong
  line of the group's colour along its top (2 pixels behind, 3 in front), as the tab in front
  has its own
- the link groups' colours are pastels, one set for each theme
- the link control of a collapsed desk is one small button that opens the same choices, and
  its place in the heading is kept whatever tab is in front

Put right:

- a linked tab's group is its description, and no part of its name or of its body's
- a press on a tab never drops the glyphs of a collapsed desk's strip, nor brings them back
- a name with room for it is whole in a face whose plain weight is the wider one
- the tab in front is brought into view again when its own name grows

For a program built on dotab:

- no `.dotab-link-badge` stands inside a tab any more. A linked tab carries the class
  `dotab-tab-strip__tab--linked` and the attribute `data-link-slot`; its group's name is in
  its tooltip and its description
- `--dotab-link-0` to `--dotab-link-7` now differ by theme, and `--dotab-link-N-soft` are new:
  a sheet that set the former on `:root` alone must set both, for each theme
- a tab's name stands in `.dotab-tab-strip__room`, with an empty `.dotab-tab-strip__plain`
  before `.dotab-tab-strip__title`; a greatest width for a name belongs on the room
- in a collapsed desk `.dotab-window__link` holds a button (`.dotab-link-control__button`)
  and dotab's own menu, or nothing while the tab in front has no link control

## 2.15.0 (2026-12-25)

A collapsed desk draws its tabs' names alone while they do not fit with their glyphs.

Added or changed:

- a collapsed desk draws its tabs' names alone while they do not fit with their glyphs; the
  strip then carries `dotab-tab-strip--names-alone`. A desk that is not collapsed is unchanged

## 2.14.0 (2026-12-25)

A tab keeps enough of its name to be read in a full strip.

Added or changed:

- a tab keeps enough of its name to be read in a full strip: it gives up room only until its
  name shows the lesser of the whole name and `--dotab-tab-name-floor` (8em), then the strip
  scrolls; the fixed least width of 96 pixels is gone

Put right:

- the frame is as high as what is in view (`100dvh`), not as the page with the browser's bar
  hidden: on a phone the page no longer scrolls besides the tab's body

## 2.13.0 (2026-12-24)

The mouse's middle button closes the tab it is pressed on.

Added or changed:

- the mouse's middle button closes the tab it is pressed on

Put right:

- a launcher's entries are read once a redraw, and their contract is said plainly
- a launcher's entries() or onChoose that throws costs the launcher, not the desk
- a choice in a "+" launcher gives the keyboard back to the "+"
- a launcher's groups are named by their headings for assistive technology
- F6 reaches an empty window whose launcher lists nothing
- a row of entries() that cannot be drawn costs that row, not the desk

## 2.12.0 (2026-12-22)

The launcher can list a program's own entries in place of the tab types.

Added or changed:

- the launcher can list a program's own entries in place of the tab types

Put right:

- two Korean words read right whatever the window's name ends in
- the tab in front stays wholly in view whenever the strip's width changes
- a strip that scrolls is no Tab stop of its own
- a tab's tooltip says its kind once when its name already begins with it
- the danger button is the outline it was; a filled destructive button is its own class
- Delete on a window's last tab leaves the keyboard on the desk, not on the page
- a window whose menu offers nothing has none, and a menu with nothing to choose holds the keyboard
- Tab in a menu gives the keyboard back to its opener and goes on from there
- F6 is the desk's only when nothing has taken it and it was pressed in the desk
- the strip leaves keys with Alt, Ctrl or the command key, and Shift+Delete, to the browser
- the strip's one Tab stop follows the keyboard, however it came to a tab
- no menu on paper, and a desk with no body marked prints as drawn
- a menu of the strip closes when its anchor goes, and gives the keyboard to the strip
- the ids a tab and its body share are one to one
- a pressed bar button and a menu's focus ring take the accent's ink for text
- closeOtherTabs is an optional action, for a program that builds its own
- the layout for paper stands under @supports selector(:has(*))
- with no launcher entry, Delete on the desk's last tab gives the keyboard to a window control
- a window menu that stops being offered while open closes, and the keyboard goes to the move control
- a menu that holds the keyboard itself shows the keyboard's ring
- the close mark of the tab in front reads at 4.5:1 on its tinted ground
- the desk checks that the keyboard landed, and takes it itself when it did not
- in a full strip the tab in front keeps its own width
- the bar's brand and identity, written as links, are 24-pixel targets

## 2.11.0 (2026-12-22)

A tab's menu moves it left or right along its strip, without a drag.

Added or changed:

- a tab's menu moves it left or right along its strip, without a drag

Put right:

- DEFAULT_LABELS keeps the keys it had; the new English words are DEFAULT_EXTRA_LABELS

## 2.10.0 (2026-12-22)

The link-group control can be drawn in the window's heading.

Added or changed:

- the link-group control can be drawn in the window's heading

## 2.9.0 (2026-12-22)

A divider moves by the arrow keys, and F6 goes from window to window.

Added or changed:

- a divider moves by the arrow keys, and F6 goes from window to window

## 2.8.0 (2026-12-22)

A window's move control opens a menu that swaps and sizes it without a drag.

Added or changed:

- a window's move control opens a menu that swaps and sizes it without a drag

## 2.7.0 (2026-12-22)

A menu on each tab moves it, splits it off or closes it, without a drag.

Added or changed:

- a menu on each tab moves it, splits it off or closes it, without a drag

## 2.6.0 (2026-12-22)

A tab strip is one keyboard stop, worked by the arrow keys.

Added or changed:

- a tab strip is one keyboard stop, worked by the arrow keys

## 2.5.0 (2026-12-22)

A strip whose tabs do not fit scrolls by buttons, lists its tabs, and keeps its "+" in view.

Added or changed:

- a strip whose tabs do not fit scrolls by buttons, lists its tabs, and keeps its "+" in view

Put right:

- the launcher's menu opens inside the viewport, and is worked from the keyboard

## 2.4.0 (2026-12-22)

A new link group is named in the interface's language.

Added or changed:

- a new link group is named in the interface's language

## 2.3.0 (2026-12-22)

A tab type may leave out its glyph.

Added or changed:

- a tab type may leave out its glyph

## 2.2.0 (2026-12-22)

The desk prints the tab in front of the focused window, whole and in the light theme.

Added or changed:

- the desk prints the tab in front of the focused window, whole and in the light theme

## 2.1.0 (2026-12-22)

A destructive button is filled in the danger colour.

Added or changed:

- a destructive button is filled in the danger colour

Put right:

- a close mark, the window controls, the "+" and the bar's items offer 24 by 24 pixels

## 2.0.0 (2026-12-22)

The tab in front takes a ground in the accent's colour, where it stood on the same white as the others, and the focused window's heading is tinted and lined: each is marked twice.

Added or changed:

- the tab in front and the focused window are each marked twice

## 1.2.0 (2026-12-22)

Nothing is drawn under 12 pixels, a table's cells are 13, and a tab's page title leads its page.

Added or changed:

- nothing is drawn under 12 pixels, a table's cells are 13, and a tab's page title leads its page

## 1.1.0 (2026-12-22)

Korean faces are named, and a badge is set in the interface face.

Added or changed:

- Korean faces are named, and a badge is set in the interface face

Put right:

- every text reads at 4.5:1 and every mark that must be seen at 3:1

## 1.0.0 (2026-12-20)

The library as it stood once it had been split off into a repository of its own and completed: the model of a desk of windows and tabs, the React layer, the entry for a page without React, the words of the desk in five languages, the sheets and their tokens, the demo, the guides, the reference and the tests.
