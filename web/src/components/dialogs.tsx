import type { ComponentProps } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog as SdkConfirmDialog, Modal as SdkModal } from "@freeappstore/sdk/ui";

/**
 * The SDK's Modal and ConfirmDialog, drawn into <body> instead of where they're
 * used. They cover the screen with position: fixed, but the page area scrolls
 * and is a size container (App.tsx), and on iPhone that confined a dialog to the
 * page area: its bottom, with the buttons, sat under the tab bar. From <body>,
 * nothing on the page can contain them. React context (toasts, theme) still flows through the portal.
 */
export function Modal(props: ComponentProps<typeof SdkModal>) {
  return createPortal(<SdkModal {...props} />, document.body);
}

export function ConfirmDialog(props: ComponentProps<typeof SdkConfirmDialog>) {
  return createPortal(<SdkConfirmDialog {...props} />, document.body);
}
