import { useDotab } from 'dotab';

/**
 * A type the launcher does not offer: it opens from the top bar. It also shows the program's own
 * chrome reading the desk through `useDotab`.
 */
export default function AboutTab() {
  const { session } = useDotab();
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
    </div>
  );
}
