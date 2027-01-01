# The look

dotab's look is four stylesheets over one set of tokens. A program takes the whole look by
loading them and using their classes, and changes it in one place by setting tokens again.

| Sheet | Import | What it styles |
|---|---|---|
| `tokens.css` | in `dotab/styles.css` | Nothing by itself: the custom properties everything else is drawn with. |
| `shell.css` | in `dotab/styles.css` | The frame, the top bar, the bottom bar, the desk, windows, tab strips, the launcher, link badges. |
| `select.css` | in `dotab/styles.css` | The dropdown over a native select; a page of the file viewer alone loads it beside `viewer.css`. |
| `controls.css` | in `dotab/styles.css` | What a surface is built from: pages, panels, forms, buttons, tables, badges, banners, a dialog. |
| `base.css` | `dotab/styles/base.css` | The page itself: `body`, headings, tables, links, native controls. |

`dotab/styles.css` is the first three as one file. `base.css` is separate because it styles
elements rather than classes: load it where the whole page is the program's own. Without it the
desk and the top bar still set their own font and colours, and the content of a tab inherits them.

Every class is prefixed `dotab-`, so loading the sheets changes nothing of a page that does not
use them.

## Themes

Dark is the default and matches bare `:root`. Light is `data-theme="light"` on the document
element. The attribute alone decides: nothing follows the system's colour scheme by itself.

```ts
import { applyTheme, readStoredTheme, toggleTheme } from 'dotab'; // or 'dotab/vanilla'

applyTheme(readStoredTheme()); // before the first paint: no dark flash for a person who chose light
toggleTheme();                 // the other theme, kept for the next visit
```

In a React program `useTheme()` holds the theme as state; call it once, where the top bar is
drawn. The choice is kept in `localStorage` under `dotab.theme` unless another key is given, so
programs on one origin that keep the default share the choice.

## Tokens

| Token | Dark | Light | For |
|---|---|---|---|
| `--dotab-bg` | `#0a0d11` | `#f5f7f9` | the page behind everything |
| `--dotab-bg-raised` | `#10141a` | `#ffffff` | the top bar, a window's header, inputs |
| `--dotab-bg-panel` | `#141920` | `#ffffff` | a window, a panel |
| `--dotab-bg-panel-muted` | `#10141a` | `#eef1f4` | the desk between windows, a muted panel |
| `--dotab-border` | `#232a33` | `#dce1e7` | lines |
| `--dotab-border-strong` | `#2f3947` | `#c3ccd6` | the edge of a button, a badge, a menu |
| `--dotab-border-field` | `#5f6b79` | `#7c8794` | the edge of a field a person types in or chooses from |
| `--dotab-text` | `#e6eaf0` | `#16202b` | what is read |
| `--dotab-text-muted` | `#93a0b0` | `#55636f` | what accompanies it |
| `--dotab-text-faint` | `#808b99` | `#626e7c` | labels, glyphs at rest, close marks, window controls |
| `--dotab-accent` | `#4fd1c5` | `#0d9488` | focus, the focused window's line, a primary button |
| `--dotab-accent-strong` | `#6ee7db` | `#0f766e` | links, the front tab's line, the label of a toggle that is on |
| `--dotab-accent-soft` | 18 % of the accent | 14 % | a drop zone, a selection, the front tab's ground |
| `--dotab-accent-wash` | 8 % of the accent | 7 % | the focused window's heading |
| `--dotab-on-accent` | `#011412` | the same | text set on the accent; a program that sets it sets it in both themes |
| `--dotab-overlay` | 55 % black | 35 % ink | behind a dialog |
| `--dotab-float-overlay` | 15 % black | 15 % ink | behind a modal floating window, whose page stays readable; `transparent` leaves it undimmed |
| `--dotab-ok`, `--dotab-warn`, `--dotab-danger`, `--dotab-info` | `#3ecf8e`, `#e8b93f`, `#e85f5f`, `#5b9cf6` | `#137a39`, `#a84d08`, `#b91c1c`, `#2563c9` | states, and the ink of their badges and banners |
| `--dotab-on-danger` | `#0a0d11` | `#ffffff` | text set on the danger colour: a destructive button |
| `--dotab-ok-soft`, `--dotab-warn-soft`, `--dotab-danger-soft`, `--dotab-info-soft` | 10 % of each dark state colour | the same | a banner's ground |
| `--dotab-font-sans`, `--dotab-font-mono` | the system's interface faces, then a Korean face of each system (Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, Noto Sans CJK KR); the system's monospaced faces | | text, badges included; glyphs and codes |
| `--dotab-font-size`, `--dotab-line-height` | `14px`, `1.5` | | the base text |
| `--dotab-radius` | `4px` | | every corner |
| `--dotab-topbar-height` | `48px` | | the top bar |
| `--dotab-bottombar-height` | `25px` | | the bottom bar, its rule counted: 24 pixels, the least target of the chrome, under a rule of one. Keep it at 25 or more where anything on the bar can be pressed |
| `--dotab-divider-thickness` | `6px` | | the divider, and so the gap, between two windows |
| `--dotab-list-type` | `13px` | | the type of every list that opens: a menu, the launcher, a dropdown |
| `--dotab-list-row` | `27px` | | the least height of a row of one; `31px` under a finger (`pointer: coarse`), where a dropdown's list, a launcher of two levels and the menus of a desk with narrow headings have 40 |
| `--dotab-window-header-height` | `28px` | | a window's header, its rule counted: the least height it is drawn at; `30px` under a finger (`pointer: coarse`) |
| `--dotab-tab-name-size` | `13px` | | a tab's name, a little under the page's own text; the floor below, in `em`, goes with it (104 pixels) |
| `--dotab-tab-name-floor` | `8em` | | what a tab's name keeps in a full strip, in the tab's own type (eight Hangul letters, about twelve Latin ones): a shorter name stays whole, a longer one is cut no shorter; keep it under 28 characters' width, where any name is cut |
| `--dotab-link-0` … `--dotab-link-7` | strong tones of the pastels: amber, cyan, violet, lime, rose, slate, teal, coral (`#d1ab5f` … `#dc8e6f`) | the same eight, set for the light ground (`#977007` … `#af5832`) | a link group's colour: the line along the top of its tabs, the mark in the link control |
| `--dotab-link-0-soft` … `--dotab-link-7-soft` | 45 % of a dusty shade of each | 42 % of a pale one | the ground of a tab in the group: laid once behind, twice in front |
| `--dotab-shadow-menu`, `--dotab-shadow-dialog` | | | what floats |

A state is never shown by colour alone: a word or a shape says it too.

Every colour is held to its contrast, in both themes, by `test/contrast.test.ts`, which computes
the ratios from the tokens themselves. Text reads at 4.5:1 or more on every surface it is drawn on
(the four `--dotab-bg…` tokens, a window's heading, focused or not, and a state's ink on its own
soft ground, a linked tab's name and close mark on each of the eight grounds, behind and in front);
the label on the accent and on the danger colour (a primary button, a destructive
confirmation) does too, and the label of a toggle of the bar that is on. What is not text but
must be seen (a close mark, at rest and under the pointer, the "+", a window control, the
divider's grip, a field's edge, the focus rings of a menu's entry and of a divider, the lines that
mark the focused window and the tab in front) stands at 3:1 or more. A program that sets tokens
again takes that care over.

The colours of the link groups come in two strengths: a quiet pastel ground
(`--dotab-link-3-soft`) and a strong tone of the same hue (`--dotab-link-3`), the line along the
tab's top, which stands at 3:1 or more on the ground. The grounds are held apart from each other and
from a tab in no group, the strong tones further apart, since they are what tells two groups in one
strip from each other. A program that sets one of a pair sets the other with it, in both themes.

The accent's tokens and the link groups' can come from a program's settings file instead, which
takes the care over the contrast itself: see "Settings" below. To change any other part of the look,
or one of these tokens alone, set tokens after the sheet:

```css
:root {
  --dotab-accent: #7aa2f7;
  --dotab-accent-strong: #9bb8ff;
  --dotab-accent-soft: rgba(122, 162, 247, 0.18);
  --dotab-accent-wash: rgba(122, 162, 247, 0.08);
  --dotab-radius: 2px;
}
:root[data-theme="light"] {
  --dotab-accent: #2f5fd0;
  --dotab-accent-strong: #2449a8;
  --dotab-accent-soft: rgba(47, 95, 208, 0.14);
  --dotab-accent-wash: rgba(47, 95, 208, 0.07);
}
```

## Settings

A program keeps its theme's colour, the names and colours of its link groups and the sign a linked
tab carries in one file, by custom `dotab.config.json`, and hands dotab the object parsed from it
(`docs/adopting.md` says how, with and without a build). `dotab.config.example.json` writes dotab's
own look out in full, and `dotab.config.schema.json` describes the shape for an editor. Everything
may be left out, and what is left out is dotab's own.

```json
{
  "$schema": "./node_modules/dotab/dotab.config.schema.json",
  "theme": { "accent": { "dark": "#7aa2f7", "light": "#1d4ed8" } },
  "linkGroups": {
    "sign": "dot",
    "palette": [
      { "name": { "en": "Red", "ko": "빨강" }, "colour": "#e11d48" },
      { "name": "Team", "colour": { "dark": "#60a5fa", "light": { "colour": "#2563eb", "ground": "#dbeafe" } } }
    ]
  }
}
```

| Setting | What it takes |
|---|---|
| `theme.accent` | The theme's colour, green in dotab's own look: one colour, or `dark` and `light`. A theme's value is a colour, or an object of `colour` and any of `strong`, `soft`, `wash` and `on`, the colours otherwise derived from it (the tokens `--dotab-accent-strong`, `-soft`, `-wash` and `--dotab-on-accent`). |
| `linkGroups.sign` | `"tab"`: a linked tab wears its group's colour, as in dotab's own look. `"dot"`: it looks like any tab and carries a dot of the colour after its name. |
| `linkGroups.palette` | One to eight entries, in the order new groups take them. A palette is as long as it is: with three, the fourth group has the first one's colour and its name with a number ("Red 2"), and a group stored from a longer palette is drawn with the entry its place falls on, counted round. A ninth entry is left out: more pastels than eight are not told apart. |
| `palette[].name` | The name a new group is given: one, or one per language tag. The interface's language is `locale`, else the document's `lang`; a language not given falls to English, then to the first name. Without a name the entry has the label set's own of its place. A group that exists keeps its name. |
| `palette[].colour` | One colour, or `dark` and `light`; a theme's value is a colour, or an object of `colour` and either of `line`, the line along the group's tabs or their dot, and `ground`, the ground of its tabs. |

A colour is `#rgb`, `#rrggbb` or `rgb(r, g, b)`; `soft`, `wash` and `ground` may let what is under
them through (`#rrggbbaa`, `rgba(r, g, b, a)`). Where one theme alone is given, the other takes the
same colour, moved for its own grounds.

**From one colour, every colour that is drawn**, in each theme, with its hue kept:

- The accent is the colour given, its lightness moved only where it would not stand at 3:1 on every
  surface. The strong accent is a step further from the surface and reads as text; the wash and the
  soft tint are the accent at dotab's own strengths, thinner where an ink would not read on them;
  the ink on the accent is dotab's own, white or black, the first that reads.
- A group's line, or its dot, is the colour given, moved only where it would not stand at 3:1 on
  what it is drawn on: the group's own ground for the line, any tab's for the dot. The ground of its
  tabs has the hue alone, at the lightness and the quiet strength of dotab's own eight, moved where
  an ink would not read on it.
- One of dotab's own colours, in any place, keeps the ground picked for it, which is a shade from
  what the rule gives.

**A colour given may be drawn lighter or darker**, and sometimes much: it is taken as far as 3:1
asks and no further, its hue kept. A bright yellow is the plainest case: `#ffd400` stays as it is on
the dark theme and becomes `#a58800` on white, where the yellow itself stands at 1.4:1. White ends
as a mid grey on the light theme, black as one on the dark. Pale and bright colours move on the
light theme, deep ones on the dark; to choose both, give one for each. `readSettings` lists every
colour of the file so moved, with where it came from and went to (`moved`), and the desk writes the
list on the console as information, apart from the problems; dotab's own colours, which may move a
little beside a program's accent, are not in it, since the file did not give them.

So text reads at 4.5:1 and marks stand at 3:1 whatever colour is given; `test/settings.test.ts`
holds it over some seven hundred colours, and dotab's own eight with them, as lines and as dots. A
derived colour given outright is used if the same holds with it. The strong accent also reads as
text on the soft tint, laid over any surface, so a program may draw a chip of the two. dotab's own
light pair, which it draws no text with, stands at 4.1:1 on the muted surface and 4.3:1 on the
page's ground (4.6:1 on a panel); it is left as it was, and a program that draws such a chip there
gives an accent of its own or another ink. The rule counts on dotab's own surfaces and inks: a
program that sets those tokens again takes the care over.

**What cannot be used costs itself alone.** A wrong type, a colour that is none, a sign that is
neither word, an unknown key: dotab's own stands in that one place. Two entries of one name, dotab's
own names counted, both stay, and a group of the later is given a number ("Red 2"). For each of
these `readSettings` lists a problem with its path (`linkGroups.palette[2].colour.dark`). The desk
tells each once on the console, with the names of its own label set counted.

**Where the colours stand.** `applySettings`, which the desk calls itself, sets
`--dotab-dark-accent`, `--dotab-light-link-3-soft` and so on (the token's name, after its theme) on
the document element, from script: no style attribute in markup and no style element, so a content
policy of `style-src 'self'` takes them. Each token of the sheet reads the property of its theme and
holds dotab's own value where there is none, so a change of theme and a print need nothing more.
They stand at the root and nowhere else, since the tokens are computed there and the desk's menus
are drawn in the body. A token the program's own sheet sets after dotab's (`--dotab-accent`) wins
over the settings: it replaces the very declaration that reads them. When the desk goes, they go.

**Two desks in one document** share these colours, as they share the theme: the ones applied last
are drawn, for both, whichever desk they came from, and a desk without settings beside one with them
is drawn in the other's. The sign, the names and the length of the palette stay each desk's own.
Hand both the same settings.

**A test that reads the sheet.** The accent's five tokens and the sixteen of the link groups are
written `var(--dotab-dark-accent, #4fd1c5)`: a property nothing defines without settings, then
dotab's own colour. A program's test that looks a token's colour up in `tokens.css` takes the
fallback, the part after the first comma; one that replaces `var(…)` by the token of that name finds
none, and a loop that does so until no `var(` is left does not end. The browser's computed style
gives the colour itself.

## Sizes

Nothing the sheets draw is smaller than 12 pixels: labels, a table's headings, badges, glyphs and
a compact table's cells are 12, a table's cells 13, the text 14 (`--dotab-font-size`), and a tab's
page title 16, at the house weight in the main ink. The small capitals of a label are spaced for
Latin letters; in Korean, Japanese and Chinese (by the `lang` of the page or of the element) they
keep the face's own spacing. Every small target of the chrome (a tab's close mark, the window
controls, the "+", the bar's selects and buttons) offers the pointer at least 24 by 24 pixels, and
a window's heading stays within 34 pixels.


### Touch as a mouse

Under a finger (`pointer: coarse`) some parts are larger or reached further than with a mouse: a window's heading, the rows of
the lists, the menus of narrow headings, the dividers, the link control's dot and pen, a floating window's grip, the file viewer's
bar; and the launcher's keys are not drawn. A program that wants one design for both says so on the document's root:

```html
<html data-dotab-touch="same">
```

Nothing of dotab's look or reach hangs on the pointer then. It is said on the root of every document that draws a part of dotab, the
page in a file viewer's frame too, also where the frame stands in a floating window. It belongs in the markup: it is read as a
page is drawn, and a list that is open while a script sets it stands a few pixels off until it is opened again. What a finger does stays: a pinch and a swipe
over a file, a tap beside a mark that the browser gave to it, and a desk that does not turn while an on-screen keyboard takes its
height.

## Print

On paper the desk is the tab in front of the focused window and nothing else: the bars, the tab
strips, the dividers and every other tab are left out, and that tab's body is printed whole, at its
own height and with nothing left to scroll. The tokens take the light theme's values on a white
page whatever the theme on screen. The printed body carries `dotab-tab-body--focused` (on screen
too: it is the body of the focused window's front tab), so a program's own print rules for what
it draws hang on that class:

```css
@media print {
  .dotab-tab-body--focused .my-wide-table { overflow: visible; }
}
```

The desk is laid out for paper only where a body carries the class, and only in a browser that
can ask for it (`@supports selector(:has(*))`): a desk composed by hand without a focused tab, or
printed by an older browser, prints as it is drawn, without the bar and the menus, rather than as
a blank page.

## The chrome, as markup

The React components draw this. A page rendered on a server writes it by hand and needs no
script but the theme's:

```html
<div class="dotab-frame">
  <a class="dotab-frame__skip-link" href="#content">Skip to content</a>
  <header class="dotab-topbar">
    <span class="dotab-brand">
      <span class="dotab-brand__mark" aria-hidden="true">MP</span>
      <span class="dotab-brand__name">MY PROGRAM</span>
    </span>
    <!-- or: <img class="dotab-brand__logo" src="logo.svg" alt="My program"> -->
    <div class="dotab-topbar__spacer"></div>
    <label class="dotab-topbar__item">
      <span class="dotab-topbar__label">Site</span>
      <select><option>North</option><option>South</option></select>
    </label>
    <span class="dotab-badge dotab-badge--muted">test</span>
    <span class="dotab-topbar__identity">kim · operator</span>
    <button type="button" class="dotab-topbar__button" aria-label="Toggle light or dark theme">☀</button>
  </header>
  <main id="content" class="dotab-frame__content">
    <!-- the page: panels and controls, or the element a desk is mounted into -->
  </main>
  <!-- a bottom bar, where the page has one -->
</div>
```

The bar is 48 pixels high. At 767 pixels and narrower it wraps what does not fit onto a second line at the
right, drops `dotab-topbar__identity`, and hides a `dotab-topbar__label` from sight while keeping
it for a screen reader. By custom the bar ends with the theme toggle, the language switch and,
last, the refresh: of the tabs in view (`RefreshTabsButton`), or of everything that reads
(`RefreshButton`).

| Class | What it is |
|---|---|
| `dotab-frame`, `__skip-link`, `__content` | The column that fills the viewport (what is in view of it: `100dvh`, so on a phone the page does not scroll by the height of the browser's bar), its first link, and the content under the bar. |
| `dotab-topbar`, `__spacer`, `__item`, `__item--none`, `__label`, `__identity`, `__button` | The bar; what pushes the items to the right; a plain item (fainter with `--none`, when there is nothing to name); a small label before a select; who is signed in; a square button, drawn in the accent while it carries `aria-pressed="true"` or, for as long as what a press began is under way, `aria-busy="true"` (with `aria-disabled="true"`: it keeps the focus, which a disabled button loses). Written as links (`a.dotab-brand`, `a.dotab-topbar__identity`, as a page rendered on a server may), the brand and who is signed in are targets of at least 24 pixels, their words where they were. |
| `dotab-brand`, `__mark`, `__name`, `__logo` | The program's mark: a short mark in a filled box and its name, or a logo 22 pixels high. |
| `dotab-refresh-tabs`, `__glyph`, `__said` | The refresh of the tabs in view (`RefreshTabsButton`, or `outside.refresh` of `mountDesk`): the place of its square button, the arrow that turns while the tabs read (and stands still for somebody who asked for less motion), and the line under it that says what became of them. |
| `dotab-locale-switch`, `--compact`, `__label` | The language switch; on the bar the compact form, the select alone. |

### The bottom bar

A React program draws it with `BottomBar` (`docs/adopting.md`, "Figures in a bar under the desk"). By hand:

```html
<footer class="dotab-bottombar" aria-label="Live figures">
  <div class="dotab-bottombar__groups">
    <div class="dotab-bottombar__group" role="group" aria-label="Line 1">
      <span class="dotab-bottombar__label" aria-hidden="true">Line 1</span>
      <span class="dotab-bottombar__item">
        <span class="dotab-bottombar__label" aria-hidden="true">Sent</span>
        <span class="dotab-bottombar__value" data-reserve="000.0" aria-hidden="true">12.5</span>
        <span class="dotab-bottombar__unit" aria-hidden="true">MB/s</span>
        <span class="dotab-bottombar__said">Sent, 12.5 MB/s</span>
      </span>
    </div>
    <div class="dotab-bottombar__group" role="group" aria-label="This PC">
      <span class="dotab-bottombar__label" aria-hidden="true">This PC</span>
      <button type="button" class="dotab-bottombar__item" data-state="warn">
        <span class="dotab-bottombar__mark" aria-hidden="true">▲</span>
        <span class="dotab-bottombar__label" aria-hidden="true">Load</span>
        <span class="dotab-bottombar__value" data-reserve="000" aria-hidden="true">85</span>
        <span class="dotab-bottombar__unit" aria-hidden="true">%</span>
        <span class="dotab-bottombar__said">Load, 85 %, Warning</span>
      </button>
    </div>
  </div>
</footer>
```

It stands after the content, 25 pixels high (`--dotab-bottombar-height`) on any screen and under a finger too, and is never
higher: it does not wrap. In a page written by hand a group that does not fit is left out whole, those further right first, and
nothing lists it; so write what matters most first, and put nothing that must be pressed where it may be left out.

| Class | What it is |
|---|---|
| `dotab-bottombar`, `__groups`, `__group`, `__group--away`, `__group--listed` | The bar, its line of groups, and a group, closed by a rule. `--away` is a group that does not fit: out of sight and reach, but measured; `--listed` the same group drawn in the open list. |
| `dotab-bottombar__item`, `__mark`, `__label`, `__value`, `__value--none`, `__unit`, `__said` | A figure: plain text, a `button` or an `a`, the label of these two in the ink of a link. `data-state` on it is `ok`, `warn`, `danger` or `muted`, whose mark (● ▲ ◆ ○) has a shape of its own; the value takes the ink of the last three. Figures have one width, and `data-reserve` on the value holds the longest text it takes, whose room is kept. `--none` is a figure that is not there: a dash, with its unit out of sight. `__said` is what a screen reader is told, label, value, unit and state; the drawn parts are hidden from it. |
| `dotab-bottombar__more`, `__more--none`, `dotab-bottombar__list` | The button with the number of groups put away, and the mark of the worst state among them (`warn` or `danger`), at the bar's right end; not drawn while all fit. The list it opens above the bar, whose type and rows are those of every list (`--dotab-list-type`, `--dotab-list-row`). |

## The controls

| Class | What it is |
|---|---|
| `dotab-page`, `dotab-page--full-width` | A surface's column: at most 1100 pixels wide, or the whole window. Inside a tab it is padded. |
| `dotab-page-header__title`, `__subtitle`, `dotab-page-header--tab` | A surface's heading; the `--tab` form is a strapline, since the strip already names the tab. A title class on an `h1`, `h2` or `h3` gives the house weight and no margin of the browser's; on another element it leaves that element's own. |
| `dotab-panel`, `--muted`, `__title`, `__subtitle`, `__hint`, `__header-row`, `__title-row` | A bordered box of content and its headings. Wide content scrolls inside it. |
| `dotab-form-grid`, `--compact`, `--tight`, `--panel-inset` | Fields in a wrapping row, aligned at their base. |
| `dotab-field`, `--inline`, `--checkbox`, `__label` | A label over (or beside) an `input` or a `select`. The control takes the field's face, size and colour at the weight of an element, so a class on the control itself (`dotab-table__mono` on an input that holds a code, say) has the last word. A `textarea` is the surface's own to draw. |
| `dotab-radio-option` | One radio button with its words. |
| `dotab-button`, `--primary`, `--danger`, `--destructive`, `--small`, `--active` | A button; the primary action; a destructive action, an outline in the danger colour, quiet enough for a button on every row; the confirmation of an action that destroys or cannot be undone, filled in the danger colour with its label in `--dotab-on-danger`; a small one; a toggle that is on. |
| `dotab-table`, `--compact`, `__mono`, `__empty`, `__actions`, `__action-stack`, `__fit` | A data table. Row actions go in an action stack inside the actions cell, so a label never wraps letter by letter. |
| `dotab-badge`, `--ok`, `--info`, `--warn`, `--danger`, `--muted`, `--live` | A small state label, in the interface's face; `--live` carries a dot for something happening now. |
| `dotab-progress`, `__fill`, `__fill--failed`, `__fill--paused` | A progress bar; set the fill's width. |
| `dotab-banner`, `--ok`, `--info`, `--warn`, `--danger` | A message across a surface. |
| `dotab-notice`, `__title`, `__list`, `__dismiss` | A notice above the desk that a person dismisses. |
| `dotab-dialog__backdrop`, `dotab-dialog`, `__title`, `__body`, `__actions`, `__hint` | A dialog that asks one thing and waits. |
| `dotab-float`, `--corner`, `__bar`, `__title`, `__controls`, `__body`, `__edge`, `__edge--n`, `__edge--ne`, `__edge--e`, `__edge--s`, `__edge--sw`, `__edge--w`, `__edge--nw`, `__grip` | A floating window: a `dialog` that `floatWindow` opened, which gives it the first class, the edges and the grip. The bar, the title of a `dotab-dialog` in it, or any element marked `data-float-bar`, moves it; the body is what scrolls, a column. It is not printed. `--dotab-float-width`, set by a program on the dialog, is the widest it is by its content. |
| `dotab-pane-resizer`, `--horizontal` | A surface's own drag bar between a side column and its main area, drawn as the desk's divider is. |

```html
<div class="dotab-page">
  <section class="dotab-panel">
    <div class="dotab-panel__header-row">
      <h2 class="dotab-panel__title">Stock</h2>
      <span class="dotab-badge dotab-badge--ok">in step</span>
    </div>
    <div class="dotab-form-grid">
      <label class="dotab-field">
        <span class="dotab-field__label">Item</span>
        <input value="Pallet wrap">
      </label>
      <button type="button" class="dotab-button dotab-button--primary">Save</button>
    </div>
  </section>
</div>
```

## The desk's own classes

A program rarely writes these, but its own styles and its tests may name them.

| Class | What it is |
|---|---|
| `dotab-desk`, `--stacked`, `--narrow-headings`, `__said` | The desk: it fills its parent, which must have a height. `__said`, unseen, tells a screen reader that a tab's address was copied. `--stacked` while it draws every division down (`stackQuery`); `--narrow-headings` where the program has them, whatever the width: under a finger its dividers are then taken from a little beside the bar. |
| `dotab-plane`, `dotab-plane--dragging`, `dotab-plane__window` | The plane windows are placed on; `--dragging` while a tab or a window of this desk is dragged. |
| `dotab-divider`, `--row`, `--column` | The bar between two windows, with a grip at its middle. |
| `dotab-window`, `--focused`, `--narrow`, `__header`, `__link`, `__link--compact`, `__link--empty`, `__controls`, `__control`, `__drag-handle`, `__body`, `__empty`, `__empty-hint` | A window and its parts; the hint is what an empty window says when it has no launcher to show. The focused window's heading is tinted and carries a 2-pixel line. The drag handle, pressed rather than dragged, opens the window's menu. On a desk with narrow headings (`narrowHeadings`) a window carries `--narrow` while its heading is narrow (under 600 pixels, or any on a screen of at most 767; not the one strip of a collapsed desk): the drag handle is then its one control, named "Menu of Window 1", and its menu holds the split and close actions too. Under a finger (`pointer: coarse`) that heading is 40 pixels high and its tabs and controls answer over all of it, the control as wide. `__link` holds the link-group control a program asks the heading to draw for the tab in front (`linkControl`), `__link--compact` in a narrow heading or a collapsed desk, where its place of 33 pixels is kept, `__link--empty`, while the tab in front has none. Its element carries `data-window-id`. |
| `dotab-window__drop-zone`, `--left`, `--right`, `--top`, `--bottom`, `--centre`, `__drop-zone-label` | The zone a dragged tab is over. |
| `dotab-tab-bar`, `--measured`, `__scroll`, `__scroll--start`, `__scroll--end`, `__list`, `__count` | The row of a window's heading that holds its strip: when the tabs do not fit, a button at each end that scrolls the strip, and a button that lists every tab of the window with their count; then the "+", outside the scrolling part. The tab in front is kept wholly in view whenever the strip's width changes, and when its own does (it is given a longer name) unless the strip has been scrolled away from it since, and a strip that scrolls is no Tab stop of its own (`tabindex="-1"`), its roving tab being the one. `--measured` stands on the row for a moment, never painted, while the strip of a narrow heading measures its room. In a narrow window a row under 240 pixels draws no scroll buttons: the list, a swipe and the wheel reach the other tabs. |
| `dotab-tab-strip`, `--names-alone`, `--no-copy`, `__tab`, `__tab--active`, `__tab--linked`, `__tab--dotted`, `__tab--drop-target`, `__select`, `__glyph`, `__room`, `__plain`, `__title`, `__title--name`, `__copy`, `__copy--done`, `__copy-mark`, `__close`, `__close-mark` | A tab strip and a tab on it. A tab gives up room only until its name shows the lesser of the whole name and `--dotab-tab-name-floor`, a short name never being padded, and then the strip scrolls; the tab in front keeps its own width (its name up to 28 characters' width, never wider than the strip). In a narrow heading (a collapsed desk's, or a narrow window's) the strip carries `--names-alone` while its tabs would not fit with their glyphs, whichever of them is in front, and draws none (so a press on a tab never drops or brings back a glyph, at the price of the glyphs going a little before the tabs that are drawn would need it): the names alone, scrolling if even those do not fit; the list of its tabs keeps the glyphs and the tooltip the kind. In a wider heading a strip always draws them. `__title` is the name as it is seen, cut with an ellipsis; `__room` around it holds the name's most and least width by unseen copies of the text (`data-text`), in the weight of the tab in front and, in the empty `__plain` before the title, in that of a tab behind, the wider of which counts; markup written by hand needs all three, and a program that sets another greatest width for a name sets `max-width` on `__room` (on `__title` it does nothing: the name always fills its room); `__title--name` marks a tab named after what it shows. Past 28 characters' width a name is cut in any strip, and every tab has its whole name as its tooltip (`tabFullName`: a tab named after what it shows says its kind first, once, so a name that already begins with it, "사업: 초격차26-1", is not given it again). The tab in front has a tinted ground, a weightier label and a line along its top, its label and its close mark in the main ink (the faint ink of a close mark behind falls under 4.5:1 on that ground); its title keeps the width of the weightier label, so in a strip with room no tab moves as another comes to the front (in a full strip the tab coming to the front takes its own width and the one leaving gives it up, so the tabs after them move). A tab in a link group carries `__tab--linked` and `data-link-slot` (0 to 7, its palette entry): its ground is the group's (`--dotab-link-N-soft`) and a line in the group's colour (`--dotab-link-N`) runs along its top, where the tab in front of no group has the accent's; in front the ground is deeper and the line 3 pixels instead of 2, with the weight and the ink of every tab in front. Its tooltip ends with the group's name ("Notes (Link group: Amber)"); for a screen reader the group is the tab's description (`aria-describedby`), so that the tab's name, which names its body too, stays its own. In forced colours, which drop the grounds, a linked tab's line is dashed, in the system's ink, and the one of the tab in front solid, in its highlight; a linked tab in front has both. Where the settings ask for the dot (`linkGroups.sign`) a linked tab carries `__tab--dotted` in place of `__tab--linked`: the ground and the line of any tab, and a `dotab-link-badge` after its name, which takes its room as the glyph does; its tooltip, its description and `data-link-slot` are the same, so `data-link-slot` alone marks a linked tab under either sign. Where the program gives its tabs an address (`tabAddress`) each tab has a button before its close mark that copies its own, `__copy`, ticked for a moment afterwards (`--done`); on a tab behind it copies without bringing the tab forward. The strip of a narrow heading has them only while all its tabs fit with them and their glyphs, else none (`--no-copy`). The gaps are meant from ink to ink, the same with a mouse and under a finger: about 4 pixels from the name's last letter to the copy mark (a letter has a little room of its own), 6 from there to the close mark, and 6 to the tab's edge, as from its other edge to the glyph. So each of the two is some 15 pixels wide to press, as high as the strip: under the 24 every other control here has, by decision. Under a finger the border between them stands close to the close mark, and a tap counts where the finger was, not for the mark a browser takes to be meant: up to 8 pixels right of the copy mark's middle it copies, from 10 it closes the tab. A tab without a copy button has a close mark of 24 pixels. A program that wants none on the tabs behind hides them: `.dotab-tab-strip__tab:not(.dotab-tab-strip__tab--active) .dotab-tab-strip__copy { display: none; }`. A tab's element carries `data-tab-id`. |
| `dotab-tab-body`, `--focused`, `__pane` | A tab's body, mounted whether shown or not (`hidden` when not). It carries `data-tab-id`. The body in front of the focused window carries `--focused`: the one printed. |
| `dotab-tab-loading`, `dotab-tab-unknown`, `dotab-tab-failed`, `__title`, `__detail`, `__retry` | What a tab shows while its surface arrives, for a type nobody registered, and after a failure. |
| `dotab-launcher`, `--inline`, `__toggle`, `__menu`, `__menu--entries`, `__menu--nested`, `__category`, `__category-title`, `__list`, `__children`, `__entry`, `__glyph`, `__label`, `__text`, `__detail`, `__key`, `__empty` | The "+" and its menu, which opens inside the viewport, towards the side that has room, and scrolls when it is taller than the room. Each heading's entries are a `group` named by the heading, and the lists between the menu and its entries carry `role="none"`. An entry carries `data-tab-type`, and at its end the key that chooses it (`__key`, a `kbd`, and `aria-keyshortcuts`), not drawn under a finger. A launcher of a program's own entries (`launcher` of the desk) is `__menu--entries`: each entry carries `data-entry-id`, its label and its muted second line (`__detail`) in `__text`, cut with an ellipsis, and an empty list shows `__empty`, a disabled entry. |
| `dotab-note`, `__address` | The note beside a control that copied a tab's address, where no button in view says so; and the one that shows the address, selected, where it could not be copied. |
| `dotab-menu`, `--roomy`, `__item`, `__item--separated`, `__glyph`, `__label` | A menu of the desk (the list of a window's tabs, a tab's, a window's): drawn over the page inside the viewport, its element carrying `data-menu` (`tabs`, `tab`, `window`, `link`) and each entry `data-menu-item`. On a desk with narrow headings it is `--roomy`: under a finger its entries are 40 pixels high. In a menu of choices the one in force is ticked and set at the house weight. |
| `dotab-select`, `__native`, `__button`, `__shown`, `__said`, `__list`, `__group`, `__option` | A dropdown of dotab's own over a native select (`ownSelect`, `ownSelects`, `OwnSelect`). `dotab-select` holds the two in one cell: the select (`__native`), unseen, which gives the place and the size, and the button (`__button`) over it, which shows the choice (`__shown`). The open list (`__list`) stands in the page's top layer: each `__option` carries `data-value`, `aria-selected`, and `data-active` where the keyboard or the pointer is; a `__group` is an `optgroup`'s label. `__said` holds the browser's words for a choice that is missing. A sheet that gives a select a share of its room as width gives `dotab-select` that width too. |
| `dotab-link-badge`, `--0`, `--1`, `--2`, `--3`, `--4`, `--5`, `--6`, `--7`, `--none` | A link group's colour as a round mark, by its palette entry: beside the group's name in the link control and its menu, where `--none`, an empty ring, is no group. Forced colours leave it its colour, inside a ring. A tab holds none, since it wears the colour itself (`dotab-tab-strip__tab--linked`), unless the settings ask for the dot. |
| `dotab-link-control`, `--heading`, `--compact`, `--dot`, `__current`, `__dot`, `__pen`, `__rename`, `__button`, `__mark` | The control a surface joins, leaves, makes and renames groups with; `--heading`, compact, its label for a screen reader alone, when the window's heading draws it. In a narrow heading it is `--compact`: one button, 32 pixels wide whether the tab is linked or not, that shows the group's mark, or a link (`__mark`) where there is none, is named by the group ("Link group: Amber") and opens a menu of the same choices. There is no field for the group's name there: a group is renamed where the control is whole, by its pen (`__pen`), which puts the field (`__rename`) in the select's place until Enter or a press elsewhere, which keep the name, or Escape, which does not. `--dot`: one dot in the group's colour, a ring for none, that opens the groups and the pen as a menu. Under a finger it is reached 4 pixels above and below what is drawn, and `--dotab-link-dot-reach` to each side: 3 pixels, half the gap of a heading, unless a program with more room around it says how far (8 makes 40 pixels). |
| `dotab-outside` | Around a part of dotab in an element of the program's own (`outside`), without a box of its own. |
| `dotab-common` | The link control drawn once in an element of the program's own (`outside.link`), for the tab in front of the window with the focus: whole (`--heading`) and as a dot (`--dot`), of which the sheet shows the first. A program shows the dot where its bar has no room, by hiding `.dotab-link-control--heading` and giving `.dotab-link-control--dot` a `display`. |
| `dotab-link-panel`, `__current` | The menu a dot opens, a `dotab-menu` with a pen beside the group in force; while the pen's field is open, a `group`. It closes as another tab comes in front. |
| `dotab-surface` | The element a surface drawn without React is given. |

The glyphs on a tab and in the launcher are two letters in the monospaced font, dense information
rather than a decorative icon set. A type gives its own (`icon: 'NT'`) or gets the initials of its
title; a type whose tabs are named by what they show, so that the name already says what kind of
tab it is, may ask for none (`icon: null`), and its tabs and its launcher entry are drawn without a
glyph.

## The file viewer's classes

Its sheet, `dotab/styles/viewer.css`, is no part of `styles.css`; it needs the tokens alone. The shell writes
every one of these itself.

| Class | What it is |
|---|---|
| `dotab-viewer`, `--one` | The element handed to `mountViewer`: it fills its parent, which must have a height. `--one` while one page is shown at a time. |
| `dotab-viewer__bar`, `__button`, `__number`, `__count`, `__zoom`, `__time`, `__level` | The bar and its parts. A button says what it does in `data-act` (`previous`, `next`, `out`, `in`, `one`, `print`, `play`, `sound`, `full`); one that can do nothing now is dimmed by `aria-disabled` and keeps the focus. A viewer of at most 400 pixels leaves out what the menu, the number and the fingers do as well. |
| `dotab-viewer__room`, `__room--media` | The one box that scrolls; black, and not scrolling, round a video. |
| `dotab-viewer__page`, `__page--failed`, `__text` | A page, white in both themes, with the layer of its text; one that could not be drawn. Each page carries `--dotab-viewer-scale`, the scale in force, for what a program lays over it. |
| `dotab-viewer__group`, `__said`, `__sheet`, `__sheet--elements`, `__away`, `__more`, `__failed` | The viewer's own: they may change in any version, and no program should name them. |
