import { touchFromAddress } from './touch.ts';
// The same desk in a page that is not a React program: the top bar is markup, the tabs' surfaces
// are drawn with the DOM, and the theme is two plain functions.
import { STACK_MEDIA_QUERY, applyTheme, floatWindow, mountDesk, type MountDeskOptions, readStoredTheme, toggleTheme, type DotabSettingsFile, type PlainTabType, type SurfaceContext, type TabHandle, type TabRefreshResult } from 'dotab/vanilla';
import { ko } from 'dotab/locales';
import 'dotab/styles.css';
import 'dotab/styles/base.css';

import dots from '../settings/dots.json';
import harbour from '../settings/harbour.json';
import plum from '../settings/plum.json';
import './demo.css';

touchFromAddress();

const THEME = { storageKey: 'dotab.demo.theme' };
applyTheme(readStoredTheme(THEME));

interface CounterState {
  readonly kind: 'counter';
  readonly count: number;
}
type PlainState = CounterState | null;

/** What the page counts for its own checks: how often a surface was mounted, told of a change, and unmounted. */
const calls = { mounted: 0, updated: 0, unmounted: 0 };

/** Each open counter's own handle, as its surface was last told of it. */
const tabs: Record<string, TabHandle<PlainState>> = {};

/** The tabs asked to refresh, in turn, how often the page was told of a press, and what each tab answers when the checks say so. */
const refreshes: { asked: string[]; pressed: number; answer: Record<string, TabRefreshResult | 'never'>; takes: number } = { asked: [], pressed: 0, answer: {}, takes: 0 };

const countOf = (context: SurfaceContext<PlainState>): number => context.tab.tab.state?.count ?? 0;

const counter: PlainTabType<PlainState> = {
  id: 'counter',
  title: 'Counter',
  icon: 'CN',
  category: 'plain',
  multiInstance: true,
  initialState: () => ({ kind: 'counter', count: 0 }),
  mount(element, context) {
    calls.mounted += 1;
    element.innerHTML = `
      <div class="dotab-page">
        <section class="dotab-panel">
          <h2 class="dotab-panel__title">Counter <span class="dotab-badge" data-role="shown"></span></h2>
          <p class="dotab-panel__hint">A surface drawn with the DOM. Its count is the tab's state, so a reload keeps it.</p>
          <p class="demo-pulse" data-role="count"></p>
          <button type="button" class="dotab-button dotab-button--primary" data-role="add">Add one</button>
        </section>
      </div>`;
    const count = element.querySelector<HTMLElement>('[data-role="count"]')!;
    const shown = element.querySelector<HTMLElement>('[data-role="shown"]')!;
    let latest = context;
    element.querySelector('[data-role="add"]')!.addEventListener('click', () => {
      latest.tab.setState({ kind: 'counter', count: countOf(latest) + 1 });
    });
    return {
      update(next) {
        calls.updated += 1;
        latest = next;
        tabs[next.tab.tab.id] = next.tab;
        count.textContent = String(countOf(next));
        shown.textContent = next.visible ? 'shown' : 'hidden';
      },
      unmount() {
        calls.unmounted += 1;
      },
    };
  },
};

const about: PlainTabType<PlainState> = {
  id: 'about',
  title: 'About',
  icon: 'AB',
  category: 'plain',
  mount(element) {
    element.innerHTML = `
      <div class="dotab-page">
        <div class="dotab-banner dotab-banner--info">This page has no React of its own: the desk is mounted into an element.</div>
      </div>`;
  },
};

// `?settings=plum`, `harbour` or `dots`: the object parsed from a settings file, handed over as it is;
// `?locale=ko` gives the desk its Korean words, and its groups their Korean names, though the page
// says it is English.
const search = new URLSearchParams(window.location.search);
const asked = search.get('settings');

document.getElementById('link-place')!.classList.toggle('demo-dot', search.get('outside') === 'dot');

const options: MountDeskOptions<PlainState> = {
  types: [counter, about],
  categories: [{ id: 'plain', title: 'Plain' }],
  storageKey: 'dotab.demo.plain.v1',
  // `?narrow=divide`: the desk divides on a narrow screen too, downwards on one taller than wide.
  // `?narrow=headings`: narrow headings alone.
  ...(['divide', 'headings'].includes(new URLSearchParams(window.location.search).get('narrow') ?? '') ? { narrowHeadings: true } : {}),
  ...(new URLSearchParams(window.location.search).get('narrow') === 'divide' ? { collapseQuery: null, stackQuery: STACK_MEDIA_QUERY } : {}),
  // `?outside=link`: the link control stands once, in the bar; `?outside=dot`: as a dot there.
  // The bar's last button refreshes the tabs in view.
  outside: { link: search.has('outside') ? document.getElementById('link-place') : null, refresh: document.getElementById('refresh') },
  // `?address=on`: a counter has an address, which says its count as it is when it is asked for; the page
  // about it has none. `?address=throws`: the program's own function fails.
  ...(search.has('address') ? {
    tabAddress: (tab) => {
      if (search.get('address') === 'throws') throw new Error('The demo gives no address on purpose.');
      return tab.typeId === 'counter' ? `${window.location.origin}/counter/${tab.id}?count=${tab.state?.count ?? 0}` : null;
    },
  } : {}),
  settings: (asked === 'plum' ? plum : asked === 'dots' ? dots : asked === 'harbour' ? harbour : undefined) as DotabSettingsFile | undefined,
  locale: search.get('locale') ?? undefined,
  labels: search.get('locale') === 'ko' ? ko : undefined,
  // How a tab is refreshed by that button; `?refresh=none`: a page that says of no tab how
  // it is refreshed, and so has no button.
  onRefresh: () => {
    refreshes.pressed += 1;
    if (refreshes.answer['page'] === 'failed') throw new Error('the demo page was told to fail');
  },
  refreshTab: search.get('refresh') === 'none' ? undefined : async (tab) => {
    refreshes.asked.push(tab.id);
    await new Promise((done) => setTimeout(done, refreshes.takes));
    const answer = refreshes.answer[tab.id];
    if (answer === 'failed') throw new Error('the demo was told to fail');
    return answer === 'never' ? new Promise(() => {}) : answer;
  },
  // A counter links with others from its window's heading; a new group starts from its count.
  linkControl: (tab) => (tab.typeId === 'counter' ? { scope: null, shared: () => ({ count: tab.state?.count ?? 0 }) } : null),
};
const desk = mountDesk<PlainState>(document.getElementById('desk')!, options);

const openCount = document.getElementById('open-count')!;
const showCount = () => {
  openCount.textContent = `${desk.getSession().tabs.length} tabs`;
};
showCount();
desk.subscribe(showCount);

document.getElementById('open-counter')!.addEventListener('click', () => desk.actions.openTab({ typeId: 'counter' }));
document.getElementById('theme')!.addEventListener('click', () => toggleTheme(THEME));

// For the page's checks: the desk, what its surfaces were told, and the counters' own handles.
Object.assign(window, { plainDemo: { floatWindow, desk, calls, tabs, refreshes, mountAgain: (outside = options.outside) => mountDesk<PlainState>(document.getElementById('desk')!, { ...options, outside }) } });
