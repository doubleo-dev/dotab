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
