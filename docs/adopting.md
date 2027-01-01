# Adopting dotab

How a program takes dotab on, and, for the program dotab came out of, how the names and the
behaviour map.

## In a new program

1. **Install** the package from its repository and import the styles once, in the entry module:
   `import 'dotab/styles.css'`, and `import 'dotab/styles/base.css'` when the whole page is the
   program's own.
2. **Declare the registry**: one `defineTabType` per surface, in a module of its own, outside any
   component. Decide for each type whether one tab of it is enough (`multiInstance` left out) or
   several make sense (`multiInstance: true`), and what a new tab starts with (`initialState`).
3. **Mount the provider** once, above the router if there is one: the registry, a storage key of
   the program's own with a version in it (`'my-program.desk.v1'`), guards for the stored state
   (`decode`), and what a first visit shows (`initialSession`), if not an empty desk.
   `initialSession` runs when the store gave nothing and before anything is written to the key,
   so it is also where a stored desk of an older shape is read and turned into a session.
4. **Draw the frame**: `AppFrame` with a `TopBar` and the `Desk`. The desk needs a parent with a
   definite height; the frame gives it one. Figures that should stay in view go in a thin bar under
   it (`bottomBar`, below).
5. **Write the surfaces.** A surface reads its tab through `useTab()` and keeps in the tab's
   state what should come back after a reload. It rests while `useTabVisible()` is false, and it
   never measures itself once at mount.
6. **Link what moves together**: put a `TabLinkGroupControl` in the toolbar of each surface that
   can be linked, read `tab.linkGroup.shared` while linked and the tab's own state otherwise, and
   use `useLinkedState` for what should follow at once without being stored.
7. **Open a list's items beside it**, where the program has lists: call `tab.openListItem` where an
   item is pressed, and have the item's surface read `tab.linkGroup.shared` while linked. Give each
   list a name of its own, and the item's type `multiInstance: true`; a list with items of several
   types names the others with each press (`alongside`), and a desk whose lists share one side for
   their items names the types of them all (`shareWith`). A program that opens a thing in
   one tab only calls `pressListItem` in a `dispatch` of its own, and opens the tab as it does
   elsewhere when the answer is `'tab'`. It then says two things the desk otherwise finds out:
   `place`, which is `besidePlaceIn(session, tabId, plane)` with the size of the `.dotab-plane`
   element's box, and `collapsed`, whether the desk shows one strip (`useViewportCollapsed`);
   without it a collapsed desk splits a window nobody sees. Where the desk may be stacked it hands
   `besidePlaceIn` its own steps and `stacked`, whether `stackQuery` matches. A program that builds a `TabHandle`
   itself (for `TabProvider`, or a test) must give it `openListItem`, which the type asks for.
   On a narrow screen nothing stands beside a list unless the desk divides there (`collapseQuery:
   null` with `stackQuery: STACK_MEDIA_QUERY`, and `narrowHeadings` for the room of its tabs) and `steps` reach down to it; "The place comes from
   the list's own window" in `docs/concepts.md` says what to think of when picking the least one.
8. **Announce changes**: after a save, `announce` the topics of what changed; a surface that
   shows them depends on `useTopicVersion` and on `useRefresh().generation`.
9. **Give the words**: `labels={labelsFor(locale)}` from `dotab/locales`, or a set of the
   program's own for a language dotab does not hold. The words added since the first set (the
   names of new link groups, and those of the menus and the keyboard) are a type of their own,
   `DotabExtraLabels` with its English in `DEFAULT_EXTRA_LABELS`, apart from the first set and
   `DEFAULT_LABELS`, whose keys are as they were: a dictionary checked to cover every key of
   `DotabLabels`, by its type or by the keys of `DEFAULT_LABELS`, keeps passing, and whatever a
   program leaves out of the new words is English.
10. **Test the program's own gestures** as pure functions over a session, importing the model from
    `dotab/core`: no browser is needed for them.

Three things are easy to get wrong:

- **A registry built inside a component** has a new identity on every render, and every open
  surface then renders with it. Build it outside, or with `useMemo`. Where it must be built anew
  now and then (the titles in another language), keep each type's `load` the same function, a
  thunk of the module: a surface loaded on demand is kept by that function, and one handed a new
  function on a rebuild is loaded again and shows its loading fallback meanwhile.
- **A state that names something by an id of the page** (a connection number, an index into a
  list fetched this visit) means nothing after a reload. Name things by what the server calls
  them.
- **What the launcher offers is presentation.** `offers` hides a type from the menu; it does not
  stop a stored tab, a URL or another tab from opening it. What a person may not see must be
  refused where the data is.

### The program's settings file

The theme's colour, the names and colours of link groups and the sign of a linked tab are kept in a
file of the program's own, `dotab.config.json`. Start from `dotab.config.example.json`, which is
dotab's own look written out, or write only what differs; `docs/look.md` ("Settings") describes every
entry. dotab reads no file: the program hands it the parsed object.

With a build, import the file and hand it to the provider:

```tsx
import settings from './dotab.config.json';

<DotabProvider types={TYPES} settings={settings as DotabSettingsFile} locale={locale} labels={labelsFor(locale)}>
```

(TypeScript reads the word of `sign` in a JSON file as any string, hence the `as`; the reader checks
it.) `locale` picks a new group's name where the file gives one per language, and may be left out
where the document's `lang` is kept right. Another object may be handed in while the desk is up.

Without a build, the server writes the file's content into the page as data, and the script parses
it:

```html
<script type="application/json" id="dotab-settings">{ "theme": { "accent": "#1d4ed8" } }</script>
```

```js
const settings = JSON.parse(document.getElementById('dotab-settings').textContent);
const desk = mountDesk(element, { types, settings });
```

A server that writes JSON into a page escapes `<` in it (`\u003c`). A page with the bar and the controls
but no desk, or one that must not show dotab's own colour before the desk is up, applies them itself,
as early as it applies the theme:

```js
applySettings(readSettings(settings).settings);
```

The desk's own actions (`createLinkGroupWithTab`, `openListItem`, the link control) name and colour a
new link from the settings. A program that applies the pure operations itself (`openLinkedBeside`,
`pressListItem`, `createLinkGroupWithTab` in a `dispatch`) hands them the palette, and no `names`:
`palette: linkGroupNamesFor(readSettings(settings).settings, locale, labels.linkGroupNames)`.

A page that runs no script sets the tokens in its own sheet; `settingsProperties` gives the names and
values to write into a `:root` block when the program is built.

A program that set `--dotab-accent` or `--dotab-link-N` in a sheet of its own takes those rules out when
it takes up a file: a token set there wins over the settings.

### The refresh of the tabs in view

The bar's last button may refresh the tabs a person sees, in place of `RefreshButton`, which has every
mounted tab read again, those behind another too.

In React, inside the provider:

```tsx
const topics = useTopics();
<RefreshTabsButton
  refreshTab={(tab) => topics.announce(tabRefreshTopic(tab.id))}
  onRefresh={probeServers}
/>
```

Without React, hand `mountDesk` the hook and an element of the page's bar:

```js
mountDesk(element, {
  types,
  refreshTab: (tab) => readAgain(tab.id), // 'refreshed', 'held' or 'failed', or a promise of one
  onRefresh: () => readTheBarAgain(),
  outside: { refresh: document.getElementById('refresh') },
});
```

`outside` takes `link` too: the link control, once on the bar for the tab in front, in place of one in every
heading. Either element stays the page's own: it may be emptied or filled anew, by an answer of the server
swapped in, say, and dotab puts its part back into it. Taken out of the document it holds nothing: the link
control then stands in the headings again, and the button nowhere, until the element is back. An element
that replaces it is another one, which dotab does not know: swap what is in the element, not the element.

The button is drawn, named in the desk's language, busy and announced by dotab, so it is the same in
every program. Without `refreshTab` there is none. Where `Desk` is handed a `collapseQuery`,
`RefreshTabsButton` takes the same one.

#### For the CELLTRACE application

It has `<RefreshButton onRefresh={probeServers} />` last on the bar of `components/AppShell.tsx`, and
its reads depend on `useRefresh().generation` (`state/useApi.ts`, `pages/LogPage.tsx`,
`state/queues.tsx`). To change over:

1. In `AppShell.tsx` put the `RefreshTabsButton` of the example above in its place, and take the import
   of `RefreshButton` out.
2. Leave `useApi.ts` and `LogPage.tsx` as they are: inside a tab the same `generation` now rises for that
   tab alone.
3. `QueuesProvider` stands outside every tab and hears no tab's topic. Have it read
   `useTopicVersion('queues')` in place of `useRefresh()`, and let `onRefresh` announce it:
   `onRefresh={() => { probeServers(); topics.announce('queues'); }}`.
4. A call without `keep: true` passes through `'loading'` when it reads again, and what is typed in its
   rows goes. Either give such calls `keep`, or have the hook answer `'held'` for a tab with something
   unfinished in it.
5. The checks that name the old button (`shell-components.test.ts`, `server-probe.test.ts`) name the new
   one; its test id is `dotab-refresh-tabs`.

### Figures in a bar under the desk

`BottomBar` is for what a program wants in view whatever tab is in front: rates, loads, voltages. It is handed to the
frame, which puts it under the desk; the desk gives up 25 pixels and nothing else moves.

```tsx
function Figures() {
  const { lines, load } = useFigures(); // the program's own: read once a second, say
  return (
    <BottomBar label="Live figures">
      {lines.map((line) => (
        <BottomBarGroup key={line.id} label={line.name} priority={1}>
          <BottomBarItem label="Sent" value={line.sent?.toFixed(1)} unit="MB/s" reserve="000.0" />
          <BottomBarItem label="Received" value={line.received?.toFixed(1)} unit="MB/s" reserve="000.0" />
        </BottomBarGroup>
      ))}
      <BottomBarGroup label="This PC" priority={2}>
        <BottomBarItem label="Load" value={load} unit="%" reserve="000" state={load > 90 ? 'danger' : load > 75 ? 'warn' : 'ok'}
          title="The load of this PC's processors" onClick={openLoad} />
      </BottomBarGroup>
    </BottomBar>
  );
}

<AppFrame topBar={<Bar />} bottomBar={<Figures />}><Desk /></AppFrame>
```

- **Read the figures in the component that draws them**, as here, not in the one that draws the desk: what changes every
  second then draws the bar again and no more.
- **Keep each value's room** with `reserve`, its longest text (`'000.0'`), and nothing moves as it changes.
  A value without it can push a group off a bar that is nearly full, and let it back, as it grows and shrinks. Where the unit
  changes too, write it in the value (`'1.2 GB/s'`) and in `reserve`.
- **Say what is missing**: hand over `null` or `undefined`, never a 0 that was not measured. A dash is drawn. A
  missing figure is never `ok`, whatever `state` says; where its loss is itself the trouble give `warn` or `danger` with it, which is
  drawn and read ("No value, Danger") and shows on the button of the list.
- **A state** is `ok`, `warn`, `danger` or `muted` (a figure that is known but no longer current), a mark, an ink and a word. An item
  whose state changes gives `ok` while all is well, which keeps the mark's room. What it is that is wrong the tooltip or the item's action says.
- **Give `priority`**: where the groups do not fit, the lowest go first, of equals the one further right, into a list behind a
  "+3" at the bar's end. The button shows the worst state among them. A group goes whole, so keep groups short: one wider than
  a phone is always in the list there.
- **An item with `onClick` is a button, with `href` a link**, each a stop of the Tab key, as on the top bar. In the open list
  the arrows, Home and End move among them, Escape and Tab close it, and so does a press on one.
- **The tooltip (`title`) of a plain figure is read after it** each time a screen reader comes to it: keep it short. One of a button or a link is
  its description.
- **A dialog an item opens** gives the keyboard back to the item, or to the list's button, as it closes. If every group came to fit
  meanwhile that button is gone, and the browser leaves the keyboard nowhere: a program whose groups come and go sets the focus itself then.
- **Nothing is announced as it changes.** What a person must be told at once (a line lost) the program says elsewhere, in a
  banner or a live region of its own. A screen reader finds the bar among the landmarks and reads each figure whole.
- **While the list is open its groups are drawn twice**, in it and, unseen, on the bar: give nothing in a group an id, and have
  no component inside one fetch for itself.

A page without React writes the bar as markup, as it does the top bar (`docs/look.md`, "The bottom bar").

### Values of the program's own beside the session's

The operations spread the session they are given, so a field a program adds beside `tree`, `tabs`,
`linkGroups` and `focusedTabId` is carried along untouched by every operation, written by the
store and read back by the decoder. That is the place for a value that belongs to the desk as a
whole (the geometry of a floating panel, say). A rule tying such a value to the tabs (a panel that
is docked exactly when its tab is open) goes in the provider's `reconcile`, which runs after every
operation.

## A file viewer

`dotab/viewer` is the bar, the keys, the wheel and the fingers over a file; the program reads the file and
draws it. It needs no React and nothing of the desk but the tokens, so a page that holds a viewer alone, in a
sandboxed frame say, loads its script and three sheets. A program that has touch drawn as
a mouse is (`data-dotab-touch="same"`) says so on that page's `<html>` as well: every document that draws a part of dotab needs the
attribute on its own root, a frame inside a floating window too.

```ts
import 'dotab/styles/tokens.css';
import 'dotab/styles/viewer.css';
import 'dotab/styles/select.css'; // the zoom's dropdown; `dotab/styles.css` holds it
import { mountViewer, readViewerLook, viewerLabelsFor } from 'dotab/viewer';

const viewer = mountViewer(element, {
  kind: 'pages',
  pages: [{ width: 794, height: 1123 }],
  draw: (page, scale) => drawPage(page, scale), // an ImageBitmap or a canvas, `scale` pixels for a CSS pixel
}, {
  labels: viewerLabelsFor('ko'),
  look: readViewerLook(kept),
  onLook: (look) => keep(look),
  print: () => printFile(),
});
const { pages, shown } = await viewer.ready; // refused where nothing can be shown
```

- **Three kinds of document.** `pages` are drawn as they come into view and given back when they are far; a
  picture is a document of one page. `elements` is an element the browser lays out, scaled as a whole: a gesture
  stretches it and lays it out once at its end; name its `pages` to have one at a time, and call
  `refresh()` when some have come or gone. `media` is a video or an audio element the program made; it never plays
  by itself, and one the browser cannot play says so.
- **What `draw` gives is the viewer's from then on.** A program makes a new canvas or bitmap for each call and
  neither keeps nor uses it again: the viewer empties it when the page is far away, which is what gives its memory
  back. One page is asked for at a time, and one that takes longer than `drawTime` (30 seconds) says that it could
  not be drawn; the call itself is not ended, so what a program can end by itself (a worker, say) it ends sooner.
- **The text over a page.** `text` fills a layer over the page once for each drawing. At a high zoom a page is not
  drawn again, since no canvas grows without end, and `text` is not called either: a layer that sizes itself by
  `var(--dotab-viewer-scale)`, the scale in force, which each page carries, stays over its words; one that sizes
  itself by the number it was given does not.
- **What a file may cost.** `maxPixels` bounds all drawings that stand at once, at four bytes a pixel (64 million,
  256 MB, where none is named): name what the program can spare in one tab. What is farthest goes first; where the
  pages in view alone would take more, they are drawn less sharp: the viewer says so in the zoom's
  tooltip and once to a screen reader, and `look()` and `onLook` tell the program (`softer`). A scroll or a
  resize can change it, and `onLook` speaks of a choice alone: a program that wants it as it stands asks `look()`. `maxPages` (2,000) bounds the pages laid out: the
  viewer says after the last one how many the file has, and `ready` tells the program (`shown` of `pages`).
  A program that must read a page to know its size reads no more than it allows here.
- **Where nothing can be shown** `ready` is refused, and it always settles once the viewer is on the screen: with a
  `ViewerRefusal` whose `reason` is `empty`, `size` (one that is no positive number), `time` or `gone`, or with the
  error of the program's own `draw` for the first page, or of the media.
- **Where the keys are heard** is the viewer's own element, or what `keys` names: the window, for a page that is
  a viewer alone. Ctrl with the wheel, `+`, `-` or `0` over the viewer is the viewer's and no longer zooms the
  browser's page; elsewhere it still does.
- **A viewer in another window** is told by `do(command)`. Read what comes from there with `isViewerCommand` and
  `readViewerLook`, which let nothing else through.
- **What stays the program's:** reading a file, what reading and drawing it may take beyond the
  drawings' own memory, where a stranger's file may be read, saving it, and printing.

## Coming from the CELLTRACE application's shell

dotab is that shell made generic. What follows is for the day the application takes dotab in
place of its own copy.

### What became what

| The application (`gui/src/`) | dotab |
|---|---|
| `shell/windowTree.ts`, `shell/dropZone.ts`, `shell/collapse.ts` | `core/windowTree.ts`, `core/dropZone.ts`, `core/collapse.ts`, the same operations |
| `shell/session.ts`: `ShellSession`, `TabRecord { binding, viewer }` | `core/session.ts`: `Session<S, G>`, `TabRecord<S> { state }` |
| `setTabBinding`, `setTabViewer`, `rebindServerBaseUrl` | `setTabState`, `updateTabState`, `mapTabStates` |
| `openTab(session, args)` over the module's registry | `openTab(session, args, types)`: the registry is handed in |
| `shell/linkGroups.ts` over `workbench/linkGroup.ts`: `ShellLinkGroup { dumpArtifactId, cursor, scrollTopPage, selection }` | `core/linkGroups.ts`: `LinkGroup<G> { scope, shared }` |
| `driveGroupCursor`, `driveGroupScroll`, `driveGroupSelection` | `driveLinkGroup`, `updateLinkGroup` over the one shared value |
| `repointGroupArtifact` | `rescopeLinkGroup` with `memberState` |
| `renameSessionGroup`, `pruneEmptyGroups` | `renameLinkGroup`, `pruneEmptyLinkGroups` |
| `shared/palette.ts` | `core/palette.ts` |
| `shell/sessionPersistence.ts` | `core/persistence.ts`: `decodeSession(raw, options)`, stores |
| `shell/openIntent.ts` with its fixed paths and bindings | `core/openIntent.ts`: paths and prefix are options, the query comes back as `params` |
| `shell/tabTitle.ts` | `core/tabTitle.ts`; a type's `nameOf` gives the name |
| `state/caseChanges.ts` | `core/topics.ts`, `useTopicVersion`, `useAnnounce` |
| `state/refresh.tsx` | `useRefresh`, `RefreshButton` |
| `state/useShellSession.ts`, `state/shellSession.tsx` | `useDotabSession`, `DotabProvider`, `useDotab` |
| `state/shellTab.tsx`: `useShellTab` | `useTab`; the group viewport and view options are `useLinkedState` |
| `state/tabVisibility.tsx`, `state/useViewportCollapsed.ts`, `state/theme.ts` | `useTabVisible`, `useViewportCollapsed`, `useTheme` and the plain theme functions |
| `pages/ShellPage.tsx` | `Desk` |
| `components/shell/ShellWindow.tsx`, `WindowTree.tsx`, `TabStrip.tsx`, `TabLauncher.tsx`, `TabBodyLayer.tsx`, `TabErrorBoundary.tsx`, `LinkGroupControl.tsx` | `DeskWindow`, `WindowPlane`, `TabStrip`, `TabLauncher`, `TabBodyLayer`, `TabErrorBoundary`, `LinkGroupControl` |
| `components/AppShell.tsx` | `AppFrame`, `TopBar`, `Brand`, `ThemeToggle`, `LocaleSwitch`, `RefreshButton` and the bar's items |
| the `shell.*` and `nav.*` words of `i18n/*.ts` | `dotab/locales` |

Classes take the prefix `dotab-` and tokens `--dotab-`:

| The application | dotab |
|---|---|
| `.shell`, `.shell__skip-link`, `.shell__content` | `.dotab-frame`, `.dotab-frame__skip-link`, `.dotab-frame__content` |
| `.shell__topbar`, `-spacer`, `-server`, `-label`, `-identity` | `.dotab-topbar`, `__spacer`, `__item`, `__label`, `__identity` |
| `.shell__brand-mark`, `-name`, `-logo` | `.dotab-brand__mark`, `__name`, `__logo` |
| `.theme-toggle`, `.locale-switch` | `.dotab-topbar__button`, `.dotab-locale-switch` |
| `.shell-desk`, `.shell-plane`, `.shell-divider`, `.shell-window`, `.shell-tab-body` | `.dotab-desk`, `.dotab-plane`, `.dotab-divider`, `.dotab-window`, `.dotab-tab-body` |
| `.tab-strip`, `.tab-launcher`, `.link-badge`, `.link-group-control` | `.dotab-tab-strip`, `.dotab-launcher`, `.dotab-link-badge`, `.dotab-link-control` |
| `.shell-tab-failed`, `.shell-tab-unknown`, `.page-loading`, `.shell-notice` | `.dotab-tab-failed`, `.dotab-tab-unknown`, `.dotab-tab-loading`, `.dotab-notice` |
| `.page`, `.panel`, `.form-grid`, `.field`, `.button`, `.data-table`, `.badge`, `.banner`, `.progress-bar`, `.no-servers-dialog`, `.pane-resizer` | `.dotab-page`, `.dotab-panel`, `.dotab-form-grid`, `.dotab-field`, `.dotab-button`, `.dotab-table`, `.dotab-badge`, `.dotab-banner`, `.dotab-progress`, `.dotab-dialog`, `.dotab-pane-resizer` |
| `--bg`, `--text`, `--accent`, `--border`, `--radius` … | `--dotab-bg`, `--dotab-text`, `--dotab-accent`, `--dotab-border`, `--dotab-radius` … |
| `--shell-topbar-height`, `--shell-divider-thickness`, `--shell-window-header-height` | `--dotab-topbar-height`, `--dotab-divider-thickness`, `--dotab-window-header-height` |

Every declaration of the application's rules for these classes stands in dotab under the mapped
name; the values are the same in both themes.

### What dotab does differently

Each of these is deliberate.

- **Closing the focused tab** whose emptied window collapses falls to the first tab shown
  anywhere when the neighbour shows none, as closing a window does; the application left the desk
  without a focus there.
- **Resizing a split** to the ratio it already has returns the same tree, and a ratio that is not
  a number moves nothing.
- **A divider states `touch-action: none`**: a drag by touch on it resizes the windows, where the
  application's divider left a touch to the browser's own panning, which takes the pointer from
  the divider and so ends the resize.
- **A link-group operation refuses a tab that is not open**, so no group can hold a member that
  does not exist.
- **A tab's state is compared by value** before it is replaced, whatever its shape.
- **Reopening a single-instance type hands the open tab any state the call carries**, an empty
  one included; the application kept the tab's binding when the reopen carried the binding
  `none`. An intent with nothing to say leaves `state` out, and the tab comes forward as it is.
- **A surface whose load failed is loaded again by Retry**, and by the next tab of its type.
  Reloading the page once when a build has been replaced under it (`shell/staleBuild.ts`) stays
  the application's own.
- **The refresh and the topics are one bus for the page** (`pageTopics()`), used by every provider
  that is not handed its own and by everything outside a provider: a refresh button reaches the
  desk's tabs wherever on the page it is drawn, and code that is no component announces there.
  The application's refresh did nothing outside its provider.
- **A decoded session is repaired**: beside tab ids made unique, the ids of windows, splits and
  link groups are (the application minted colliding window ids until late October 2026, so a
  stored desk may hold them), and a strip id without a record, a record without a window, a tab in
  two groups, a group member that is not open and a focus that names no open tab are put right. A
  tree nested more than 64 deep is refused.
- **A surface renders again only for what it can see**: its own record, the link groups, the
  window holding it. Dragging a divider renders none, whatever the desk itself is handed.
- **A drag carries a payload type of the desk's own**, so two desks do not take each other's tabs.
- **What a link group shares for the life of the page starts from its first tab**: a tab that
  makes a group, or joins one nobody has set a value in, gives it the value it holds (a tab that
  left a group holds the last one it showed), where the application started such a group at the
  default.
- **The launcher's headings are the program's**, and what it offers is a predicate (`offers`) in
  place of a permission list. To keep the launcher fail-closed, the predicate answers `false` for
  a gated type until the permissions have loaded.
- **The words are a prop**, and the theme toggle is told the theme rather than holding it.
- **The language select is named by a label**: it carries `aria-label` with the word for
  "Language", so a screen reader calls it the language switch. The application's compact label
  was `display: none`, which left its select with no name at all: a screen reader read out only
  the language it showed.
- **The theme is kept under `dotab.theme`** unless a key is given; the application's is
  `celltrace.theme`.
- **The session knows nothing of the assistant panel**: its state is a field of the application's
  own beside the session's (see above), and the rule that docks it with its tab is a `reconcile`.
- **The frame's content carries the desk's inset** (10px above and below, 12px at the sides, and
  the gap between what stands in it): `.dotab-frame__content` pads, where the application left
  `.shell__content` bare and padded the page that held the desk (`.shell__content > .page`). What
  is mounted in the frame's content therefore wants no padding of its own; with both, the desk
  stands in twice as far.

### The assistant's window

`FloatingWindow` does what the application's own floating frame does: `start="corner"`, `size={{ width: 420, height: 560 }}`,
the saved geometry as `place`, `onPlace` to save it, and `label` for its name. The conversation's own header is
marked `data-float-bar`, which makes it what moves the window and leaves its look alone, docked and floating; its buttons
stay buttons. The host of the conversation's container is an element inside the window that fills it:
`display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden`, as `assistant-float__host` is today. Docking, minimising and the
moving of the one conversation between its hosts stay the application's own.

### What stays the application's own

The registry with its permissions and what each type tells the assistant; the shapes of a tab's
binding and viewer state and their guards; the gestures over dump artefacts (the linked bitmap and hex
pair, a viewer on a job's stage, a file's viewer); the fixed paths of its bookmarks; the one-shot
import of the two older stores; the assistant panel; the queues button, the server picker and its
badges on the top bar.

### The order of work

1. Add dotab as a dependency and to the list of run-time dependencies the application allows.
2. Load a stored `celltrace.shell.session.v1` into a `Session`: each record's `binding` and
   `viewer` become its `state`, each group's artefact its `scope` and its cursor, scroll and
   selection its `shared`. Keep reading the old key and write a new one, so a build from before
   the change still finds its own.
3. Replace the model modules by imports from `dotab/core`, keeping the application's gestures as
   functions over the new session; port their tests.
4. Replace the components and the hooks; give the desk the application's registry, its headings,
   an `offers` over the active server's permissions, and its words.
5. Rename the classes in the application's own stylesheet and in its browser checks by the table
   above, and remove the rules dotab now carries.
6. Run the application's own tests and browser checks, then compare the desk before and after on
   a stored session of some size.
