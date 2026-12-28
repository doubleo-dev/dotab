import { useLayoutEffect, useRef, type SelectHTMLAttributes } from 'react';

import { ownSelect, type OwnedSelect } from '../select.ts';

/**
 * A `<select>` drawn and opened by dotab's own dropdown (`ownSelect`): given what a select is given,
 * its options as its children. Rendered on a server it is the native select until the page runs.
 */
export function OwnSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const ref = useRef<HTMLSelectElement | null>(null);
  const handle = useRef<OwnedSelect | null>(null);
  useLayoutEffect(() => {
    const taken = ownSelect(ref.current!);
    handle.current = taken;
    return () => {
      handle.current = null;
      taken.release();
    };
  }, []);
  // React chooses an option without a word to the select.
  useLayoutEffect(() => handle.current?.sync());
  return (
    <span className="dotab-select">
      <select ref={ref} {...props} />
    </span>
  );
}
