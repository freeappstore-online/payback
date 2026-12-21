import type { ComponentProps, ReactNode } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog as SdkConfirmDialog, Modal as SdkModal } from "@freeappstore/sdk/ui";

/**
 * The SDK's Modal and ConfirmDialog, drawn into <body> instead of where they're
 * used. They cover the screen with position: fixed, but the page area scrolls
 * and is a size container (App.tsx), and on iPhone that confined a dialog to the
 * page area: its bottom, with the buttons, sat under the tab bar. From <body>,
 * nothing on the page can contain them. React context (toasts, theme) still flows through the portal.
 *
 * They're also drawn above toasts. The Shell's toasts (z 1100) sit higher than its dialogs (z 999), so a toast
 * ("Up to date.", "Backup shared") could cover a tall dialog's buttons; a toast's × landed on "Replace my data".
 * This layer (z 1200) puts the whole dialog, scrim included, above them; toasts still announce to screen readers.
 */
const layer = (dialog: ReactNode) => createPortal(<div className="relative z-[1200]">{dialog}</div>, document.body);

export function Modal(props: ComponentProps<typeof SdkModal>) {
  return layer(<SdkModal {...props} />);
}

export function ConfirmDialog(props: ComponentProps<typeof SdkConfirmDialog>) {
  return layer(<SdkConfirmDialog {...props} />);
}
