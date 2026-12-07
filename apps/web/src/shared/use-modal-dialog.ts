import { useLayoutEffect, useRef, type SyntheticEvent } from "react";

/**
 * A <dialog> shown as a modal for as long as its component is mounted; when it goes, the focus returns to what opened
 * it. `ref` goes on the <dialog> and `onCancel` on its onCancel: Esc asks to close through onClose, except while `busy`
 * (a save or a delete on its way).
 */
export function useModalDialog(onClose: () => void, busy = false) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const element = ref.current;
    if (element && !element.open) element.showModal?.();
    return () => { element?.close?.(); if (opener?.isConnected) opener.focus(); };
  }, []);
  return { ref, onCancel: (event: SyntheticEvent) => { event.preventDefault(); if (!busy) onClose(); } };
}
