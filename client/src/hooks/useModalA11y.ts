import { useEffect, useRef } from 'react';

let activeModalLocks = 0;
let prevBodyOverflow = '';

/**
 * Shared accessibility helper for custom overlay modals:
 * - ESC key to close
 * - Body scroll lock (supports stacked modals safely)
 * - Focuses the dialog container on open and restores prior focus on close
 */
export function useModalA11y(open: boolean, onClose: () => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevFocused = document.activeElement as HTMLElement | null;

    if (activeModalLocks === 0) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeModalLocks++;

    // Focus container asynchronously if focus isn't already inside it
    const focusTimer = window.setTimeout(() => {
      const el = containerRef.current;
      if (el && !el.contains(document.activeElement)) {
        el.focus({ preventScroll: true });
      }
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      activeModalLocks = Math.max(0, activeModalLocks - 1);
      if (activeModalLocks === 0) {
        document.body.style.overflow = prevBodyOverflow;
      }
      if (prevFocused && typeof prevFocused.focus === 'function' && document.contains(prevFocused)) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, [open]);

  return containerRef;
}
