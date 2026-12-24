// #==========# VENTANA MODAL NATIVA: FONDO INERTE Y FOCO DEL TECLADO #==========#
import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import "./modal.css";
// Varias ventanas pueden desmontarse juntas al confirmar o cambiar de módulo.
let openModals = 0;
let originalOverflow = "";
export function Modal({
  label,
  children,
  onClose,
  busy = false,
  wide = false,
  className = "",
}: {
  label: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null | undefined>(undefined);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (opener.current === undefined)
      opener.current = document.activeElement as HTMLElement | null;
    if (openModals === 0) originalOverflow = document.body.style.overflow;
    openModals += 1;
    if (!element.open) element.showModal();
    document.body.style.overflow = "hidden";
    element.querySelector<HTMLElement>("input, select, textarea")?.focus();
    return () => {
      element.close();
      openModals -= 1;
      if (openModals === 0) document.body.style.overflow = originalOverflow;
      if (opener.current?.isConnected)
        opener.current.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className={`administration app-modal${wide ? " app-modal-wide" : ""} ${className}`}
      aria-label={label}
      aria-modal="true"
      aria-busy={busy}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
    >
      <div className="app-modal-closebar">
        <button type="button" disabled={busy} onClick={onClose}>
          <strong>Cerrar ventana</strong>
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}
