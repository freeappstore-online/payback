import { useEffect, useRef, useState } from "react";
import { useAuth } from "@freeappstore/sdk/hooks";
import { SignInButton, useToast } from "@freeappstore/sdk/ui";
import { fas } from "../fas";
import {
  deniedMessage,
  markSignInPending,
  REMINDERS_CHANGED,
  reminderProblem,
  reminderStatus,
  signInPending,
  syncFailed,
  syncReminders,
  turnOffReminders,
  turnOnReminders,
  unsupportedMessage,
} from "../storage/pushReminders";
import { ActionButton } from "./ui";

/** The reminder status, kept current as auth or reminders change. */
function useReminderStatus() {
  useAuth(fas); // re-render on sign-in and sign-out
  const [, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    window.addEventListener(REMINDERS_CHANGED, refresh);
    return () => window.removeEventListener(REMINDERS_CHANGED, refresh);
  }, []);
  return reminderStatus();
}

/**
 * Settings' "Turn on reminders", and everything around it: the sign-in it needs,
 * iPhone's Home Screen rule, blocked notifications, the status, and "Turn off
 * reminders". Sign-in is only ever asked for here; the rest of
 * PayBack works without it.
 */
export function RemindersControl() {
  const status = useReminderStatus();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useRef(false);
  const lineRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (asking) lineRef.current?.focus();
  }, [asking]);

  const turnOn = async () => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    try {
      // First thing in the tap: the browser only shows its permission prompt for a tap.
      await turnOnReminders();
      toast.show("Reminders are on. You'll get a notification at each payment's time.", { variant: "success" });
    } catch (error) {
      setProblem(reminderProblem(error));
    } finally {
      busy.current = false;
    }
  };

  const turnOff = async () => {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    try {
      await turnOffReminders();
      toast.show("Reminders are off, and every scheduled reminder was cancelled.", { variant: "success" });
    } catch {
      setProblem("Couldn't reach FreeAppStore, so reminders may still be scheduled. Check your connection and try again.");
    } finally {
      busy.current = false;
    }
  };

  const note = (text: string) => <p className="text-sm text-muted">{text}</p>;
  const problemText = problem && (
    <p role="alert" className="text-sm font-semibold text-danger">
      {problem}
    </p>
  );

  let body;
  if (status.kind === "unsupported" && status.reason === "requires-home-screen") {
    body = (
      <>
        <h3 className="font-semibold text-ink">Add PayBack to your Home Screen</h3>
        {note(unsupportedMessage(status.reason))}
      </>
    );
  } else if (status.kind === "unsupported") {
    body = note(unsupportedMessage(status.reason));
  } else if (status.kind === "denied") {
    body = note(deniedMessage);
  } else if (status.kind === "on") {
    body = (
      <>
        <p className="text-sm text-ink">
          <span aria-hidden="true" className="text-accent-deep">
            ✓{" "}
          </span>
          Reminders are on. You'll get a notification at each payment's time.
        </p>
        {syncFailed() && (
          <p className="text-sm text-danger">
            The last update didn't reach FreeAppStore, so a reminder may be out of date.{" "}
            <button type="button" onClick={() => void syncReminders()} className="cursor-pointer font-semibold underline">
              Try again
            </button>
          </p>
        )}
        <div>
          <ActionButton onClick={() => void turnOff()}>Turn off reminders</ActionButton>
        </div>
      </>
    );
  } else if (status.kind === "signed-out" && (asking || signInPending())) {
    body = (
      <>
        <p ref={lineRef} tabIndex={-1} className="text-sm text-ink focus:outline-none">
          Reminders need a free FreeAppStore sign-in so we can notify you.
        </p>
        {/* Remember why the user is signing in, so the next screen can say what's left to do. */}
        <div className="flex flex-wrap gap-2" onClickCapture={markSignInPending}>
          <SignInButton app={fas} provider="github" label="Sign in with GitHub" />
          <SignInButton app={fas} provider="google" label="Sign in with Google" />
        </div>
      </>
    );
  } else {
    body = (
      <>
        {status.kind === "off" && signInPending() && note("You're signed in. Tap Turn on reminders to finish.")}
        <div>
          <ActionButton variant="primary" onClick={() => (status.kind === "signed-out" ? setAsking(true) : void turnOn())}>
            Turn on reminders
          </ActionButton>
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold text-ink">
        Status: <span className={status.kind === "on" ? "text-accent-deep" : "text-muted"}>{status.kind === "on" ? "On" : "Off"}</span>
      </p>
      {body}
      {problemText}
    </div>
  );
}
