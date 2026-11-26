import { formatMoney } from "./balances";
import { addDays } from "./repayments";
import type { DueItem } from "./reminders";

/**
 * Calendar files (.ics, RFC 5545) for an IOU's due dates. Built entirely on the
 * device: nothing is sent anywhere and no sign-in is needed. Apple Calendar opens
 * the file directly; Google Calendar imports it (Settings › Import & export).
 */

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

const compactDate = (iso: string) => iso.replace(/-/g, "");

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

/**
 * A calendar with one all-day event per due date, each with an alert at 9am
 * that day (Apple Calendar shows it; Google Calendar ignores imported alerts).
 * UIDs are stable, so importing the file again updates events instead of
 * duplicating them in calendars that support it.
 */
export function buildIcs(items: DueItem[], now: Date = new Date()): string {
  const stamp = utcStamp(now);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FreeAppStore//PayBack//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const item of items) {
    const title = eventTitle(item);
    const uidPart = item.kind === "payment" ? `payment-${item.number}` : "reminder";
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.iouId}-${uidPart}@payback.freeappstore.online`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compactDate(item.date)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(item.date, 1))}`,
      `SUMMARY:${escapeText(title)}`,
      `DESCRIPTION:${escapeText(`${item.label}\nFrom PayBack. Mark it paid in the app when it's done.`)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(title)}`,
      "TRIGGER;RELATED=START:PT9H",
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
