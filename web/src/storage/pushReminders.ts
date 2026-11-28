import { PushNotConfiguredError, PushNotSignedInError, PushNotSupportedError, PushPermissionDeniedError, type PushSupportReason } from "@freeappstore/sdk";
import { fas } from "../fas";
import { isIOS } from "../lib/calendar";
import { PUSH_PREFIX, plannedReminders, reminderChanges } from "../lib/push";
import { DATA_CHANGED, loadData } from "./ious";

/**
 * Phone reminders (fas.push), kept in step with the IOUs saved on this device.
 *
 * Where the data lives: the IOUs stay on this device. FreeAppStore stores, under
 * the signed-in account, only an opaque id and a time for each upcoming due
 * date (at most 20), so it can send a push then. "Turn off reminders" deletes them.
 */

/** "on" once the user turned reminders on with this device. A per-device convenience only. */
const FLAG = "payback:reminders";
/** Set just before sign-in redirects away, so the screen can say what to do next on return. */
const INTENT = "payback:reminders-intent";
/** Fired on window whenever the reminder status may have changed. */
export const REMINDERS_CHANGED = "payback:reminders-changed";

const read = (store: () => Storage, key: string) => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};
const write = (store: () => Storage, key: string, value: string | null) => {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    // Storage blocked: the setting just won't be remembered.
  }
};
const changed = () => window.dispatchEvent(new Event(REMINDERS_CHANGED));

export type ReminderStatus =
  | { kind: "unsupported"; reason: Exclude<PushSupportReason, "ok"> }
  | { kind: "denied" }
  | { kind: "signed-out" }
  | { kind: "off" }
  | { kind: "on" };

/** Where reminders stand on this device, for this user. */
export function reminderStatus(): ReminderStatus {
  const support = fas.push.isSupported();
  if (!support.supported) return { kind: "unsupported", reason: support.reason === "ok" ? "browser-unsupported" : support.reason };
  if (fas.push.permission() === "denied") return { kind: "denied" };
  if (!fas.auth.user) return { kind: "signed-out" };
  return read(() => localStorage, FLAG) === "on" && fas.push.permission() === "granted" ? { kind: "on" } : { kind: "off" };
}

/** The user tapped "Turn on reminders" and went to sign in; true until reminders are on. */
export const signInPending = () => read(() => sessionStorage, INTENT) === "1";
export const markSignInPending = () => write(() => sessionStorage, INTENT, "1");

/** A sentence for each way turning reminders on can fail. */
export function reminderProblem(error: unknown): string {
  if (error instanceof PushPermissionDeniedError) return deniedMessage;
  if (error instanceof PushNotSupportedError) return unsupportedMessage(error.reason);
  if (error instanceof PushNotConfiguredError) return "Reminders aren't available on FreeAppStore right now. Please try again later.";
  if (error instanceof PushNotSignedInError) return "Sign in first, then tap Turn on reminders.";
  return "Couldn't turn on reminders. Check your connection and try again.";
}

export const deniedMessage =
  "Notifications are blocked for PayBack. Allow them in your browser's site settings (on iPhone: Settings → Notifications → PayBack), then tap Turn on reminders again.";

export function unsupportedMessage(reason: Exclude<PushSupportReason, "ok">): string {
  if (reason === "requires-home-screen") return "Add PayBack to your Home Screen (Share → Add to Home Screen), open it from there, then tap Turn on reminders.";
  // On an iPhone opened from the Home Screen, this means iOS is older than 16.4, the first with web push.
  if (isIOS()) return "Reminders need iOS 16.4 or later. Update your iPhone in Settings → General → Software Update, then try again.";
  return "This browser can't show reminders. Try Chrome, Edge, Firefox or Safari.";
}

/**
 * Turn reminders on for this device. Must be called straight from a tap: the
 * permission prompt is the first thing it does. Throws the SDK's push errors.
 */
export async function turnOnReminders(): Promise<void> {
  await fas.push.subscribe();
  write(() => localStorage, FLAG, "on");
  write(() => sessionStorage, INTENT, null);
  changed();
  await syncReminders();
}

/**
 * Turn reminders off: cancel every PayBack reminder, then stop push on this
 * device. Shows as off only once that has worked, so a failure can be retried.
 */
export async function turnOffReminders(): Promise<void> {
  const scheduled = await fas.push.list();
  for (const r of scheduled) if (r.reminderId.startsWith(PUSH_PREFIX)) await fas.push.cancel(r.reminderId);
  await fas.push.unsubscribe();
  write(() => localStorage, FLAG, null);
  changed();
}

/** Whether the last sync failed, so Settings can say reminders may be out of date. */
let lastSyncFailed = false;
export const syncFailed = () => lastSyncFailed;

let running: Promise<void> = Promise.resolve();

/**
 * Bring the scheduled reminders in line with the saved IOUs: the soonest 20
 * future due dates. Does nothing unless reminders are on. One sync at a time.
 */
export function syncReminders(): Promise<void> {
  running = running.then(async () => {
    if (reminderStatus().kind !== "on") return;
    try {
      const data = await loadData();
      if (!data.ok) throw new Error(data.reason);
      const planned = plannedReminders(data.value.ious, data.value.people, new Date());
      const { cancel, schedule } = reminderChanges(await fas.push.list(), planned);
      for (const id of cancel) await fas.push.cancel(id);
      for (const r of schedule) await fas.push.schedule(r.id, { at: r.at });
      lastSyncFailed = false;
    } catch {
      lastSyncFailed = true;
    }
    changed();
  });
  return running;
}

/**
 * Keep reminders in step from now on: after every saved change (add, edit,
 * paid, delete, import, clear), when the app is opened or comes back to the
 * front (topping up past the 20 already sent), and after signing in.
 * Returns a function that stops listening.
 */
export function startReminderSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Several quick changes (like marking payments in a row) make one sync.
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncReminders(), 800);
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") soon();
  };
  window.addEventListener(DATA_CHANGED, soon);
  document.addEventListener("visibilitychange", onVisible);
  const stopAuth = fas.auth.onChange(() => {
    changed();
    soon();
  });
  soon();
  return () => {
    clearTimeout(timer);
    window.removeEventListener(DATA_CHANGED, soon);
    document.removeEventListener("visibilitychange", onVisible);
    stopAuth();
  };
}
