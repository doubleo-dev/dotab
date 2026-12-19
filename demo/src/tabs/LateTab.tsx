/** A surface loaded on demand: the registry names it by a thunk, and the tab says "Loading…" until it comes. */
export default function LateTab() {
  return (
    <div className="dotab-page">
      <section className="dotab-panel">
        <h2 className="dotab-panel__title">Loaded on demand</h2>
        <p className="dotab-panel__hint" data-testid="late-arrived">
          This surface was not part of the page until its first tab opened.
        </p>
      </section>
    </div>
  );
}
