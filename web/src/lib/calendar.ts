import { formatMoney } from "./balances";
import { type DueItem, dueAt } from "./reminders";

/**
 * Calendar files (.ics, RFC 5545) for an IOU's due dates. Built entirely on the
 * device: nothing is sent anywhere and no sign-in is needed. Apple Calendar opens
 * the file directly; Google Calendar imports it (Settings › Import & export),
 * or takes one event at a time through googleCalendarUrl.
 */

/** How long each calendar event lasts. */
export const EVENT_MINUTES = 30;

const CRLF = "\r\n";

/** Escape text for an .ics TEXT value: backslash, semicolon, comma and newlines. */
export function escapeText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/**
 * Fold a content line to at most 75 bytes per line (RFC 5545 §3.1). Each
 * continuation starts with a space. Never splits a character, so names in any
 * script survive.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // The first line may use 75 bytes; continuations lose one to the leading space.
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

/** "20261126T081500Z": a UTC timestamp for DTSTAMP. */
export function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** The event title, from the user's side. */
export function eventTitle(item: DueItem): string {
  const money = formatMoney(item.cents / 100);
  const which = item.kind === "payment" ? ` (payment ${item.number} of ${item.of})` : "";
  if (item.kind === "reminder") {
    return item.direction === "owesMe" ? `Reminder: ${item.personName} owes you ${money}` : `Reminder: you owe ${item.personName} ${money}`;
  }
  return item.direction === "owesMe" ? `${item.personName} pays you ${money}${which}` : `Pay ${item.personName} ${money}${which}`;
}

/** When an item's event starts and ends: its date at the IOU's reminder time, on this device's clock, for EVENT_MINUTES. */
export function eventTimes(item: DueItem): { start: Date; end: Date } {
  const start = dueAt(item.date, item.time);
  return { start, end: new Date(start.getTime() + EVENT_MINUTES * 60_000) };
}

const eventDetails = (item: DueItem) => `${item.label}\nFrom PayBack. Mark it paid in the app when it's done.`;

/**
 * A calendar with one 30-minute event per due date, at the IOU's reminder time,
 * each with an alert when it starts (Apple Calendar keeps it; Google Calendar
 * ignores alerts in imported files). Times are written in UTC, worked out from
 * this device's time zone, so they land at the right local time anywhere.
 * UIDs are stable, so importing the file again updates events instead of
 * duplicating them in calendars that support it.
 */
export function buildIcs(items: DueItem[], now: Date = new Date()): string {
  const stamp = utcStamp(now);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FreeAppStore//PayBack//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const item of items) {
    const title = eventTitle(item);
    const uidPart = item.kind === "payment" ? `payment-${item.number}` : "reminder";
    const { start, end } = eventTimes(item);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.iouId}-${uidPart}@payback.freeappstore.online`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${utcStamp(start)}`,
      `DTEND:${utcStamp(end)}`,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${escapeText(eventDetails(item))}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(title)}`,
      "TRIGGER;RELATED=START:PT0M",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join(CRLF) + CRLF;
}

/** "payback-car-loan.ics": a safe file name from the IOU's label. */
export function icsFilename(label: string): string {
  const slug = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `payback-${slug || "iou"}.ics`;
}

/** Save the text as a file through the browser's download. Throws if the browser refuses. */
export function downloadFile(filename: string, text: string, type = "text/calendar;charset=utf-8"): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    // Give the browser a moment to start the download before the URL goes away.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

/**
 * A Google Calendar "create event" link for one item, with the title, time
 * and details filled in. Opens Google Calendar; nothing is sent until the user saves.
 */
export function googleCalendarUrl(item: DueItem): string {
  const { start, end } = eventTimes(item);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: eventTitle(item),
    dates: `${utcStamp(start)}/${utcStamp(end)}`,
    details: eventDetails(item),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** The item a single-event link should use: the next one not yet overdue, or else the earliest. */
export function nextDue(items: DueItem[], now: Date): DueItem | undefined {
  const sorted = [...items].sort((a, b) => dueAt(a.date, a.time).getTime() - dueAt(b.date, b.time).getTime());
  return sorted.find((i) => dueAt(i.date, i.time).getTime() >= now.getTime()) ?? sorted[0];
}

// ---- Handing the file to the device ---------------------------------------------

/** iPhone, iPod or iPad, including iPads that report themselves as a Mac. */
export function isIOS(nav: Navigator = navigator): boolean {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
}

/** Running as an app added to the Home Screen, not in a browser tab. */
export function isStandalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

export type CalendarHandoff = "opened" | "shared" | "downloaded" | "cancelled";

/** iOS's own calendar sheet ("Add All") opens for a text/calendar page in the same tab. */
function openAsDataUrl(ics: string): void {
  window.location.assign(`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`);
}

/** The share sheet, with the .ics as a file. Undefined when this browser can't share files. */
async function shareFile(filename: string, ics: string): Promise<CalendarHandoff | undefined> {
  const file = new File([ics], filename, { type: "text/calendar" });
  if (!navigator.canShare?.({ files: [file] })) return undefined;
  try {
    await navigator.share({ files: [file], title: "PayBack dates" });
    return "shared";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    return undefined;
  }
}

/**
 * Get a calendar file into the user's calendar the best way this device allows.
 * Must be called straight from a tap or click (sharing needs one).
 * - Desktop and Android: a normal download.
 * - iOS in Safari: open the file in the same tab, which shows iOS's "Add All"
 *   calendar sheet (or saves it to Files › Downloads); the share sheet, then a
 *   download, if Safari won't navigate.
 * - iOS from the Home Screen: the share sheet first, since downloads and data
 *   URLs often do nothing there; the data URL if sharing isn't available.
 * Throws if every route fails.
 */
export async function addToCalendar(filename: string, ics: string): Promise<CalendarHandoff> {
  if (!isIOS()) {
    downloadFile(filename, ics);
    return "downloaded";
  }
  if (isStandalone()) {
    const shared = await shareFile(filename, ics);
    if (shared) return shared;
    openAsDataUrl(ics);
    return "opened";
  }
  try {
    openAsDataUrl(ics);
    return "opened";
  } catch {
    const shared = await shareFile(filename, ics);
    if (shared) return shared;
    downloadFile(filename, ics);
    return "downloaded";
  }
}
