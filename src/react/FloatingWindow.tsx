import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type { FloatPlace, FloatSize } from '../core/floating.ts';
import { floatWindow, type FloatWindowHandle } from '../floating.ts';
import { useDotabLabels } from './context.tsx';

/** What a `FloatingWindow` is given. */
export interface FloatingWindowProps {
  /** Its name, drawn in its bar. Without one no bar is drawn: what it holds has one of its own, marked `data-float-bar`. */
  readonly title?: ReactNode;
  /** Its name for a screen reader, where `title` is not given. */
  readonly label?: string;
  /** The program's own controls in the bar, before the close mark. */
  readonly controls?: ReactNode;
  /** Asked to close, by the close mark or, when modal, Escape. Without it there is no mark, and Escape does nothing. */
  readonly onClose?: () => void;
  /** The page behind it is out of reach while it is open. */
  readonly modal?: boolean;
  /** Where it stands until it is moved: the middle, or the bottom-right corner. */
  readonly start?: 'centre' | 'corner';
  /** Its size until it is resized; without one it is as large as what it holds. */
  readonly size?: FloatSize | null;
  /** The smallest size it is resized to. */
  readonly min?: FloatSize;
  /** Where a person left it before, as `onPlace` told it; changed to `null` it goes back to where it opened. */
  readonly place?: FloatPlace | null;
  readonly onPlace?: (place: FloatPlace) => void;
  readonly className?: string;
  readonly children?: ReactNode;
}

/** A window that floats over the page for as long as it is rendered (`floatWindow`), drawn at the end of the body. */
export function FloatingWindow({ title, label, controls, onClose, modal = false, start, size, min, place, onPlace, className, children }: FloatingWindowProps) {
  const labels = useDotabLabels();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const handleRef = useRef<FloatWindowHandle | null>(null);
  // What the keyboard was on before anything of the window took it, and the field in it that asked for it (`autoFocus`).
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  const asked = useRef<HTMLElement | null>(null);
  const latest = useRef({ onClose, onPlace });
  useLayoutEffect(() => {
    latest.current = { onClose, onPlace };
  });

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) return;
    // The program decides whether it closes: the browser only asks.
    const onCancel = (event: Event) => {
      if (event.target !== dialog) return;
      event.preventDefault();
      latest.current.onClose?.();
    };
    // Closed all the same: by a form of `method="dialog"`, or a browser that asks only once.
    const onClosed = (event: Event) => {
      if (event.target === dialog && !dialog.open) latest.current.onClose?.();
    };
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('close', onClosed);
    const within = document.activeElement;
    if (within instanceof HTMLElement && within !== dialog && dialog.contains(within)) asked.current = within;
    handleRef.current = floatWindow(dialog, { modal, start, size, min, place, labels, opener, onPlace: (next) => latest.current.onPlace?.(next) });
    // The browser would begin at the close mark, the first control there is.
    if (asked.current?.isConnected) asked.current.focus();
    else if (modal) dialog.querySelector<HTMLElement>('.dotab-float__body :is(input, select, textarea, button, a[href], [tabindex="0"]):not(:disabled)')?.focus();
    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('close', onClosed);
      handleRef.current?.stop();
      handleRef.current = null;
      // Closed before it leaves the page, so that the keyboard goes back to where it was.
      dialog.close();
      const left = document.activeElement;
      if ((left === null || left === document.body || dialog.contains(left)) && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
    // What it opens with; a place and words given later are put by the effects below.
  }, [modal, start]);

  useEffect(() => {
    handleRef.current?.setLabels(labels);
  }, [labels]);

  useEffect(() => {
    if (place !== undefined) handleRef.current?.setPlace(place);
  }, [place === null, place?.x, place?.y, place?.width, place?.height]);

  return createPortal(
    <dialog
      ref={dialogRef}
      // Open from the first, so that a field in it with `autoFocus` can take the keyboard; made modal before it is painted.
      open
      className={className}
      aria-labelledby={title === undefined ? undefined : titleId}
      aria-label={title === undefined ? label : undefined}
      {...(onClose === undefined ? { closedby: 'none' } : {})}
    >
      {title !== undefined && (
        <div className="dotab-float__bar">
          <h2 id={titleId} className="dotab-float__title">{title}</h2>
          <div className="dotab-float__controls">
            {controls}
            {onClose !== undefined && (
              <button type="button" className="dotab-window__control" aria-label={labels.closeWindow} title={labels.closeWindow} onClick={onClose}>
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        </div>
      )}
      <div className="dotab-float__body">{children}</div>
    </dialog>,
    document.body,
  );
}
