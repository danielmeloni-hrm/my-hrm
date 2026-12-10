"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Pannello modale che si apre da destra (fino a 520px): <dialog> con
 * showModal(), quindi focus intrappolato, Esc e clic sullo sfondo chiudono.
 * Il contenuto è un container CSS: le varianti @md:/@3xl: si adattano alla
 * larghezza del pannello, non dello schermo.
 */
export default function SheetDialog({
  onClose,
  labelledBy,
  children,
  width = 520,
}: {
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const ritorno = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();

    return () => {
      if (dialog.open) dialog.close();
      ritorno?.focus?.();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="ui-drawer"
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ui-drawer-panel @container overflow-y-auto"
        style={{ width: `min(${width}px, 100vw)` }}
      >
        {children}
      </div>
    </dialog>
  );
}
