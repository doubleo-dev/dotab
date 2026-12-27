import { useEffect, useLayoutEffect, useState } from 'react';

/** Before paint in a browser; where there is no document (a server render) a plain effect, which never runs there. */
const useCommitEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/**
 * A host for a part of dotab that is drawn in an element of the program's own (`outside`), or `null` while
 * that element is not in the document. React draws into the host, never into the element itself, which stays the
 * program's: emptied or filled anew (an answer of the server swapped in), it loses nothing of React's, and
 * the host is put back into it. Taken out of the document it holds nothing until it is there again.
 */
export function useOutside(element: Element | null | undefined): HTMLElement | null {
  const [host] = useState(() => {
    if (typeof document === 'undefined') return null;
    const made = document.createElement('div');
    made.className = 'dotab-outside';
    return made;
  });
  const [stands, setStands] = useState(() => element?.isConnected === true);
  useCommitEffect(() => {
    if (!element || host === null) {
      setStands(false);
      return;
    }
    const place = () => {
      if (host.parentNode !== element) element.append(host);
      setStands(element.isConnected);
    };
    place();
    const observer = new MutationObserver(place);
    // The element's own children, and whatever above it may take it away.
    observer.observe(element, { childList: true });
    observer.observe(element.ownerDocument, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      host.remove();
    };
  }, [element, host]);
  return stands && element ? host : null;
}
