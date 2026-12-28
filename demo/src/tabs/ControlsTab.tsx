import { OwnSelect } from 'dotab/react';
import { useState } from 'react';

/**
 * Every control of the house look on one surface: what a program's own pages are built from so
 * that they match the desk around them.
 */
export default function ControlsTab() {
  const [dialog, setDialog] = useState(false);
  return (
    <div className="dotab-page">
      <header>
        <h1 className="dotab-page-header__title">Controls</h1>
        <p className="dotab-page-header__subtitle">Panels, forms, buttons, tables, badges, banners, progress and a dialog.</p>
      </header>

      <section className="dotab-panel">
        <h2 className="dotab-panel__title">Buttons and badges</h2>
        <div className="demo-row">
          <button type="button" className="dotab-button">Default</button>
          <button type="button" className="dotab-button dotab-button--primary">Primary</button>
          <button type="button" className="dotab-button dotab-button--danger">Danger</button>
          <button type="button" className="dotab-button dotab-button--destructive">Delete for good</button>
          <button type="button" className="dotab-button" disabled>Disabled</button>
          <button type="button" className="dotab-button dotab-button--small">Small</button>
          <button type="button" className="dotab-button dotab-button--small dotab-button--active">Active</button>
        </div>
        <div className="demo-row">
          <span className="dotab-badge">plain</span>
          <span className="dotab-badge dotab-badge--ok">ok</span>
          <span className="dotab-badge dotab-badge--info">info</span>
          <span className="dotab-badge dotab-badge--warn">warn</span>
          <span className="dotab-badge dotab-badge--danger">danger</span>
          <span className="dotab-badge dotab-badge--muted">muted</span>
        </div>
      </section>

      <section className="dotab-panel">
        <h2 className="dotab-panel__title">A form</h2>
        <div className="dotab-form-grid">
          <label className="dotab-field">
            <span className="dotab-field__label">Name</span>
            <input defaultValue="Aisle 4" />
          </label>
          <label className="dotab-field">
            <span className="dotab-field__label">Kind</span>
            <OwnSelect defaultValue="count">
              <option value="count">Count</option>
              <option value="move">Move</option>
            </OwnSelect>
          </label>
          <label className="dotab-field">
            <span className="dotab-field__label">Code</span>
            <input className="dotab-table__mono" defaultValue="AI-0004" />
          </label>
          <label className="dotab-field">
            <span className="dotab-field__label">Locked</span>
            <input defaultValue="cannot change" disabled />
          </label>
          <button type="button" className="dotab-button dotab-button--primary">Save</button>
        </div>
      </section>

      <section className="dotab-panel">
        <h2 className="dotab-panel__title">A table</h2>
        <table className="dotab-table">
          <thead>
            <tr><th>Item</th><th>Code</th><th>State</th></tr>
          </thead>
          <tbody>
            <tr><td>Pallet wrap</td><td className="dotab-table__mono">PW-0042</td><td><span className="dotab-badge dotab-badge--ok">in stock</span></td></tr>
            <tr><td>Labels, thermal</td><td className="dotab-table__mono">LB-0007</td><td><span className="dotab-badge dotab-badge--warn">low</span></td></tr>
            <tr><td>Strapping</td><td className="dotab-table__mono">ST-0113</td><td><span className="dotab-badge dotab-badge--danger">out</span></td></tr>
          </tbody>
        </table>
      </section>

      <section className="dotab-panel dotab-panel--muted">
        <h2 className="dotab-panel__title">Banners and progress</h2>
        <div className="demo-stack">
          <div className="dotab-banner dotab-banner--ok">Saved.</div>
          <div className="dotab-banner dotab-banner--info">A count is under way in aisle 4.</div>
          <div className="dotab-banner dotab-banner--warn">Two labels could not be printed.</div>
          <div className="dotab-banner dotab-banner--danger">The scanner is not answering.</div>
          <div className="dotab-progress"><div className="dotab-progress__fill" style={{ width: '62%' }} /></div>
        </div>
        <p className="dotab-panel__hint">A dialog asks one thing and waits.</p>
        <button type="button" className="dotab-button" onClick={() => setDialog(true)} data-testid="controls-dialog-open">Open a dialog</button>
      </section>

      {dialog && (
        <div className="dotab-dialog__backdrop" role="presentation">
          <div className="dotab-dialog" role="dialog" aria-modal="true" aria-labelledby="demo-dialog-title">
            <h2 id="demo-dialog-title" className="dotab-dialog__title">Close the count?</h2>
            <p className="dotab-dialog__body">Aisle 4 has three shelves left uncounted.</p>
            <div className="dotab-dialog__actions">
              <button type="button" className="dotab-button dotab-button--primary" autoFocus onClick={() => setDialog(false)}>Keep counting</button>
              <button type="button" className="dotab-button" onClick={() => setDialog(false)}>Close it</button>
            </div>
            <p className="dotab-dialog__hint">Nothing is lost either way.</p>
          </div>
        </div>
      )}
    </div>
  );
}
