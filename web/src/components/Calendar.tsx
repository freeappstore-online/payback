import { useToast } from "@freeappstore/sdk/ui";
import { useRef } from "react";
import { addToCalendar, buildIcs, googleCalendarUrl, isIOS } from "../lib/calendar";
import type { DueItem } from "../lib/reminders";
import { ActionButton, buttonClass } from "./ui";

const dates = (n: number) => (n === 1 ? "1 date" : `${n} dates`);

/**
 * "Add to calendar": hands a calendar file of `items` to the device (see
 * addToCalendar) and says what happened. Called straight from the tap, as
 * sharing on iPhone needs.
 */
export function AddToCalendarButton({ items, filename, describedBy }: { items: DueItem[]; filename: string; describedBy?: string }) {
  const toast = useToast();
  // Blocks a second tap while the share sheet is still opening.
  const busy = useRef(false);
  const onClick = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const result = await addToCalendar(filename, buildIcs(items));
      if (result === "downloaded") toast.show(`Calendar file downloaded with ${dates(items.length)}. Open it to add them to your calendar.`, { variant: "success" });
      else if (result === "shared") toast.show(`Shared a calendar file with ${dates(items.length)}.`, { variant: "success" });
      else if (result === "opened") toast.show("Opening your calendar…");
    } catch {
      toast.show("Your browser didn't allow the calendar file. Try again, or use another browser.", { variant: "error" });
    } finally {
      busy.current = false;
    }
  };
  return (
    <ActionButton onClick={() => void onClick()} aria-describedby={describedBy}>
      Add to calendar
    </ActionButton>
  );
}

/** "Add to Google Calendar" for one item, opening Google's create-event page in a new tab. */
export function GoogleCalendarLink({ item }: { item: DueItem }) {
  return (
    <a
      href={googleCalendarUrl(item)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Add to Google Calendar (opens in a new tab)"
      className={buttonClass("secondary", "gap-1.5")}
    >
      Add to Google Calendar <span aria-hidden="true">↗</span>
    </a>
  );
}

/** iPhone only: where the file ends up if Calendar doesn't open by itself. */
export function IosCalendarHelp() {
  if (!isIOS()) return null;
  return <> If it doesn't open Calendar, find the .ics file in the Files app → Downloads, tap it, then Add All.</>;
}
