import { useContext } from 'react';

import { OwnSelect, useDotab } from 'dotab';

import { DemoSettings } from '../settings.ts';

/**
 * A type the launcher does not offer: it opens from the top bar. It also shows the program's own
 * chrome reading the desk through `useDotab`, and draws the demo with another settings file.
 */
export default function AboutTab() {
  const { session } = useDotab();
  const { name, choose } = useContext(DemoSettings);
  return (
    <div className="dotab-page">
      <section className="dotab-panel">
        <h2 className="dotab-panel__title">About this desk</h2>
        <p className="dotab-panel__hint">
          Windows split and resize, tabs move between them, and the whole arrangement comes back
          after a reload.
        </p>
        <table className="dotab-table">
          <tbody>
            <tr><th>Open tabs</th><td data-testid="about-tabs">{session.tabs.length}</td></tr>
            <tr><th>Link groups</th><td data-testid="about-groups">{session.linkGroups.length}</td></tr>
            <tr><th>Focused tab</th><td className="dotab-table__mono">{session.focusedTabId ?? 'none'}</td></tr>
          </tbody>
        </table>
      </section>
      <section className="dotab-panel">
        <h2 className="dotab-panel__title">Settings</h2>
        <p className="dotab-panel__hint">
          The theme's colour, the link groups' names and colours, and whether a tab shows its group
          by its own colour or by a dot, as a program's dotab.config.json gives them.
        </p>
        <label className="dotab-field dotab-field--inline">
          <span className="dotab-field__label">File</span>
          <OwnSelect value={name} onChange={(event) => choose(event.target.value)} data-testid="about-settings">
            <option value="">none: dotab's own look</option>
            <option value="plum">plum.json: violet, dots, three groups</option>
            <option value="dots">dots.json: dotab's own look, with dots</option>
            <option value="harbour">harbour.json: blue, four groups</option>
          </OwnSelect>
        </label>
      </section>
    </div>
  );
}
