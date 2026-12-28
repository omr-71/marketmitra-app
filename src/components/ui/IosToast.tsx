import { memo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { IosAlertCircle, IosCheckCircle, IosInfoCircle } from "@/components/navigation/IosIcons";

export type IosToastVariant = "success" | "loading" | "info" | "error";

type ToastState = {
  id: number;
  message: string;
  variant: IosToastVariant;
  visible: boolean;
};

let state: ToastState = {
  id: 0,
  message: "",
  variant: "success",
  visible: false,
};

let hideTimer = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function showIosToast(
  message: string,
  options?: { variant?: IosToastVariant; durationMs?: number },
) {
  if (typeof window === "undefined") return;
  if (hideTimer) {
    window.clearTimeout(hideTimer);
    hideTimer = 0;
  }
  const durationMs = options?.durationMs ?? 2000;
  state = {
    id: state.id + 1,
    message,
    variant: options?.variant ?? "success",
    visible: true,
  };
  emit();

  if (durationMs > 0) {
    hideTimer = window.setTimeout(() => {
      hideTimer = 0;
      state = { ...state, visible: false };
      emit();
    }, durationMs);
  }
}

export function dismissIosToast() {
  if (hideTimer) {
    window.clearTimeout(hideTimer);
    hideTimer = 0;
  }
  if (!state.visible) return;
  state = { ...state, visible: false };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return state;
}

/**
 * Single global portaled iOS toast host centered via a full-width flex viewport so
 * transform animations NEVER shift the pill off horizontal center.
 */
export const IosToastHost = memo(function IosToastHost() {
  const toast = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  if (typeof document === "undefined" || !toast.message) return null;

  return createPortal(
    <div className="mm-toast-viewport" aria-live="polite" role="status">
      <div className={`mm-toast-pill${toast.visible ? " show" : ""}`}>
        {toast.variant === "loading" ? (
          <span className="mm-ios-toast-spinner" aria-hidden="true" />
        ) : toast.variant === "error" ? (
          <IosAlertCircle className="mm-ios-toast-icon" />
        ) : toast.variant === "info" ? (
          <IosInfoCircle className="mm-ios-toast-icon" />
        ) : (
          <IosCheckCircle className="mm-ios-toast-icon" />
        )}
        <span className="mm-ios-toast-label">{toast.message}</span>
      </div>
    </div>,
    document.body,
  );
});
