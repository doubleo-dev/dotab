import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { placeMenu, type MenuPlacement, type PlacementRect } from '../core/placement.ts';

/**
 * Puts `text` on the clipboard, and says whether it is there. A page in a secure context has the
 * Clipboard API; one read over plain HTTP has not, and there, or where the API refuses, a hidden
 * field and the browser's own copy command stand in for it. The keyboard is where it was afterwards.
 */
export async function copyText(text: string): Promise<boolean> {
  // The type says there always is one; over plain HTTP there is none.
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (clipboard?.writeText !== undefined) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // Refused (a permission, a page without the focus): the command may still be let through.
    }
  }
  const held = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.setAttribute('aria-hidden', 'true');
  field.style.cssText = 'position: fixed; top: 0; left: 0; opacity: 0;';
  document.body.append(field);
  let copied = false;
  try {
    field.focus({ preventScroll: true });
    field.setSelectionRange(0, text.length);
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  field.remove();
  if (held instanceof HTMLElement) held.focus({ preventScroll: true });
  return copied;
}

/** What became of the last copy of a tab's address, while the desk still shows it. */
export interface AddressCopy {
  readonly tabId: string;
  readonly address: string;
  readonly copied: boolean;
}

export interface AddressNoteProps {
  readonly message: string;
  /** What the field with the address is called: the message itself is said by the desk's live region. */
  readonly fieldName: string;
  /** The address to copy by hand; `null` for a note that only says that it was copied. */
  readonly address: string | null;
  readonly anchor: PlacementRect;
  /** Asked to close, on Escape (then with the keyboard to be given back) or on leaving it. */
  readonly onClose: (restoreFocus: boolean) => void;
}

/**
 * The note beside a control that copied an address: that it was copied, where the control itself is
 * gone (an entry of a menu); or that it was not, with the address selected for the person to copy.
 */
export function AddressNote({ message, fieldName, address, anchor, onClose }: AddressNoteProps) {
  const noteRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLInputElement | null>(null);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useLayoutEffect(() => {
    const rect = noteRef.current?.getBoundingClientRect();
    if (rect !== undefined) setPlacement(placeMenu(anchor, { width: rect.width, height: rect.height }, { width: window.innerWidth, height: window.innerHeight }));
  }, [anchor]);
  useEffect(() => {
    if (placement === null) return;
    fieldRef.current?.focus({ preventScroll: true });
    fieldRef.current?.select();
  }, [placement === null]);
  useEffect(() => {
    if (address === null) return;
    function onPointerDown(event: PointerEvent) {
      if (!noteRef.current?.contains(event.target as Node)) closeRef.current(false);
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [address === null]);

  return createPortal(
    <div
      ref={noteRef}
      className="dotab-note"
      style={placement === null ? { left: 0, top: 0, visibility: 'hidden' } : { left: placement.left, top: placement.top }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && event.key !== 'Tab') return;
        if (event.key === 'Escape') event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }}
    >
      {/* Said by the desk's own live region; here it is only read. */}
      <span aria-hidden="true">{message}</span>
      {address !== null && <input ref={fieldRef} className="dotab-note__address" type="text" readOnly value={address} aria-label={fieldName} />}
    </div>,
    document.body,
  );
}
