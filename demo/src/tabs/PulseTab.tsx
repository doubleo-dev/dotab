import { useEffect, useState } from 'react';

import { useTabVisible } from 'dotab';

/**
 * A tab that counts seconds only while it is the one its window shows. Every open tab stays
 * mounted, so a surface that polls asks `useTabVisible` and rests while nobody looks.
 */
export default function PulseTab() {
  const visible = useTabVisible();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => setSeconds((count) => count + 1), 1000);
    return () => window.clearInterval(timer);
  }, [visible]);

  return (
    <div className="dotab-page">
      <section className="dotab-panel">
        <h2 className="dotab-panel__title">Pulse</h2>
        <p className="dotab-panel__hint">
          Counts while this tab is in front. Put another tab over it and it rests; nothing is lost,
          because a tab behind another stays mounted.
        </p>
        <p className="demo-pulse" data-testid="pulse-seconds">{seconds}</p>
        <div className="dotab-progress" aria-hidden="true">
          <div className="dotab-progress__fill" style={{ width: `${(seconds % 10) * 10 + 10}%` }} />
        </div>
      </section>
    </div>
  );
}
