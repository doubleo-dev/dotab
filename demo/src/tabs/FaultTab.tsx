import { useState } from 'react';

/**
 * A tab that can be made to throw. The failure stays inside the tab: it shows a panel with a
 * retry, and every other window and tab goes on working.
 */
export default function FaultTab() {
  const [broken, setBroken] = useState(false);
  if (broken) throw new Error('The demo broke this tab on purpose.');
  return (
    <div className="dotab-page">
      <section className="dotab-panel">
        <h2 className="dotab-panel__title">Fault</h2>
        <p className="dotab-panel__hint">A surface that throws costs its own tab and nothing else.</p>
        <button type="button" className="dotab-button dotab-button--danger" onClick={() => setBroken(true)} data-testid="fault-break">
          Break this tab
        </button>
      </section>
    </div>
  );
}
