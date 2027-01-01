import { useEffect, useState } from 'react';

import { BottomBar, BottomBarGroup, BottomBarItem, useDotab, type BottomBarItemProps, type BottomBarState } from 'dotab';

/**
 * `?bar=none` draws the demo without its bottom bar, as a program that has none, and `?bar=still` holds the
 * figures. The word is kept for as long as the browser's tab lives, past a reload and an address that
 * gives way to the desk's own.
 */
const BAR_KEY = 'dotab.demo.bar';
function askedBar(): string | null {
  const asked = new URLSearchParams(window.location.search).get('bar');
  try {
    if (asked !== null) sessionStorage.setItem(BAR_KEY, asked);
    return asked ?? sessionStorage.getItem(BAR_KEY);
  } catch {
    return asked;
  }
}
const ASKED = askedBar();
/** Whether the demo hands its frame a bottom bar at all. */
export const SHOWS_BAR = ASKED !== 'none';

/** Invented figures, as a program would read them from its machines. */
interface Figures {
  readonly sent: readonly (number | null)[];
  readonly received: readonly (number | null)[];
  readonly signal: number | null;
  readonly load: number;
  readonly memory: number;
  readonly free: number;
}

/** A group as a check gives it; an item with `press` tells the page of each press (`demo-press`). */
interface CheckedGroup {
  readonly name: string;
  readonly priority?: number;
  readonly items: readonly (Omit<BottomBarItemProps, 'onClick'> & { readonly press?: boolean })[];
}

const wave = (second: number, period: number, from: number, to: number): number =>
  from + (to - from) * (0.5 - 0.5 * Math.cos((2 * Math.PI * second) / period));

function figuresAt(second: number): Figures {
  return {
    // The third line is not connected.
    sent: [wave(second, 11, 0.2, 128), wave(second, 7, 3, 42), null],
    received: [wave(second, 13, 90, 950), wave(second, 17, 5, 120), null],
    signal: Math.round(wave(second, 23, -78, -41)),
    load: Math.round(wave(second, 29, 8, 100)),
    memory: Math.round(wave(second, 61, 38, 64)),
    free: wave(second, 97, 212, 388),
  };
}

const loadState = (load: number): BottomBarState => (load >= 95 ? 'danger' : load >= 80 ? 'warn' : 'ok');

/** The demo's bottom bar: figures that change every second, a line that is not there, and two that can be pressed. */
export function FiguresBar() {
  const { actions } = useDotab();
  const [second, setSecond] = useState(0);
  const [given, setGiven] = useState<Partial<Figures>>({});

  const [groups, setGroups] = useState<readonly CheckedGroup[] | null>(null);

  useEffect(() => {
    // For the demo's checks: figures, or whole groups, of the check's own in place of the invented ones.
    Object.assign(window, { demoFigures: setGiven, demoGroups: setGroups });
    if (ASKED === 'still') return;
    const timer = window.setInterval(() => setSecond((count) => count + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (groups !== null) {
    return (
      <BottomBar label="Live figures">
        {groups.map((group) => (
          <BottomBarGroup key={group.name} label={group.name} priority={group.priority}>
            {group.items.map(({ press, ...item }) => (
              <BottomBarItem key={item.label} {...item} onClick={press ? () => window.dispatchEvent(new CustomEvent('demo-press', { detail: item.label })) : undefined} />
            ))}
          </BottomBarGroup>
        ))}
      </BottomBar>
    );
  }
  const now = { ...figuresAt(second), ...given };
  return (
    <BottomBar label="Live figures">
      {now.sent.map((sent, at) => (
        <BottomBarGroup key={at} label={`Line ${at + 1}`} priority={at === 0 ? 2 : 1}>
          <BottomBarItem label="Sent" value={sent?.toFixed(1)} unit="MB/s" reserve="000.0" title={`What line ${at + 1} sends each second`} />
          <BottomBarItem label="Received" value={now.received[at]?.toFixed(1)} unit="MB/s" reserve="000.0" title={`What line ${at + 1} receives each second`} />
        </BottomBarGroup>
      ))}
      <BottomBarGroup label="Network">
        <BottomBarItem label="Signal" value={now.signal} unit="dBm" reserve="-00" state={now.signal === null || now.signal < -75 ? 'warn' : 'ok'} onClick={() => actions.openTab({ typeId: 'tasks' })} title="Opens the tasks" />
      </BottomBarGroup>
      <BottomBarGroup label="This PC" priority={3}>
        <BottomBarItem label="Load" value={now.load} unit="%" reserve="000" state={loadState(now.load)} onClick={() => actions.openTab({ typeId: 'about' })} title="Opens what this desk is" />
        <BottomBarItem label="Memory" value={now.memory} unit="%" reserve="000" />
      </BottomBarGroup>
      <BottomBarGroup label="Disk">
        <BottomBarItem label="Free" value={now.free.toFixed(0)} unit="GB" reserve="000" state="ok" title="The room left on the disk" />
      </BottomBarGroup>
    </BottomBar>
  );
}
