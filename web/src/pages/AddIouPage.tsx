import { type FormEvent, useRef, useState } from "react";
import { PageHeader, useDocumentTitle, useToast } from "@freeappstore/sdk/ui";
import { Actions, NavButton } from "../components/ui";
import { formatMoney, personKey, todayIso } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { addIou, storageProblem } from "../storage/ious";
import type { IouDirection } from "../types/iou";

/** Unsaved form values. App keeps this so it survives a trip to the Interest page. */
export interface IouDraft {
  person: string;
  amount: string;
  note: string;
  date: string;
  direction: IouDirection;
}

export const emptyDraft = (): IouDraft => ({ person: "", amount: "", note: "", date: todayIso(), direction: "owesMe" });

/**
 * Links can preset the form: /add?direction=owesMe|iOwe (Home buttons) and
 * /add?person=Name (Person page). Returns the draft with those applied.
 */
export function applyPreset(draft: IouDraft, url: string): IouDraft {
  const params = new URLSearchParams(url.split("?")[1] ?? "");
  let next = draft;
  const person = params.get("person")?.trim();
  // A different person means a different IOU: start fresh rather than mixing in someone else's half-typed values.
  if (person && personKey(person) !== personKey(draft.person)) next = { ...emptyDraft(), person };
  const direction = params.get("direction");
  if ((direction === "owesMe" || direction === "iOwe") && direction !== next.direction) next = { ...next, direction };
  return next;
}

type Errors = Partial<Record<"person" | "amount" | "date", string>>;

function validate(d: IouDraft): Errors {
  const errors: Errors = {};
  if (!d.person.trim()) errors.person = "Enter the person's name.";
  const amount = Number(d.amount.replace(",", "."));
  if (!d.amount.trim() || !Number.isFinite(amount)) errors.amount = "Enter an amount, like 12.50.";
  else if (amount <= 0) errors.amount = "The amount must be more than 0.";
  if (!d.date) errors.date = "Pick a date.";
  return errors;
}

const inputClass =
  "min-h-11 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-[invalid=true]:border-danger";

export function AddIouPage({
  navigate,
  draft,
  setDraft,
}: {
  navigate: Navigate;
  draft: IouDraft;
  setDraft: (update: (d: IouDraft) => IouDraft) => void;
}) {
  useDocumentTitle("Add an IOU — PayBack");
  const toast = useToast();
  const [errors, setErrors] = useState<Errors>({});
  const refs = { person: useRef<HTMLInputElement>(null), amount: useRef<HTMLInputElement>(null), date: useRef<HTMLInputElement>(null) };

  const set = <K extends keyof IouDraft>(key: K, value: IouDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Blocks a second Enter or click from saving the same IOU twice.
  const saving = useRef(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    const found = validate(draft);
    setErrors(found);
    const firstInvalid = (["person", "amount", "date"] as const).find((k) => found[k]);
    if (firstInvalid) {
      refs[firstInvalid].current?.focus();
      return;
    }
    const amount = Math.round(Number(draft.amount.replace(",", ".")) * 100) / 100;
    const person = draft.person.trim();
    saving.current = true;
    const saved = await addIou({ person, amount, note: draft.note.trim(), date: draft.date, direction: draft.direction, paid: false });
    saving.current = false;
    if (!saved.ok) {
      // The form keeps what was typed so the user can try again.
      toast.show(`Couldn't save this IOU. ${storageProblem(saved.reason)}`, { variant: "error" });
      return;
    }
    toast.show(
      draft.direction === "owesMe" ? `Saved: ${person} owes you ${formatMoney(amount)}` : `Saved: you owe ${person} ${formatMoney(amount)}`,
      { variant: "success" },
    );
    setDraft(() => emptyDraft());
    navigate(ROUTES.home);
  };

  const errorProps = (key: keyof Errors) =>
    errors[key] ? { "aria-invalid": true as const, "aria-describedby": `${key}-error` } : {};
  const errorText = (key: keyof Errors) =>
    errors[key] && (
      <p id={`${key}-error`} className="mt-1 text-sm font-semibold text-danger">
        {errors[key]}
      </p>
    );

  return (
    <>
      <PageHeader title="Add an IOU" description="Record money between you and someone else." />
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
          <legend className="mb-2 font-semibold text-ink">Who owes whom?</legend>
          {(
            [
              ["owesMe", "They owe me"],
              ["iOwe", "I owe them"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-ink">
              <input
                type="radio"
                name="direction"
                value={value}
                checked={draft.direction === value}
                onChange={() => set("direction", value)}
                className="size-5 accent-accent"
              />
              {label}
            </label>
          ))}
        </fieldset>

        <div>
          <label htmlFor="person" className="mb-1 block font-semibold text-ink">
            Person's name
          </label>
          <input
            ref={refs.person}
            id="person"
            autoComplete="off"
            value={draft.person}
            onChange={(e) => set("person", e.target.value)}
            className={inputClass}
            {...errorProps("person")}
          />
          {errorText("person")}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="amount" className="mb-1 block font-semibold text-ink">
              Amount
            </label>
            <input
              ref={refs.amount}
              id="amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={draft.amount}
              onChange={(e) => set("amount", e.target.value)}
              className={inputClass}
              {...errorProps("amount")}
            />
            {errorText("amount")}
          </div>
          <div>
            <label htmlFor="date" className="mb-1 block font-semibold text-ink">
              Date
            </label>
            <input
              ref={refs.date}
              id="date"
              type="date"
              value={draft.date}
              onChange={(e) => set("date", e.target.value)}
              className={inputClass}
              {...errorProps("date")}
            />
            {errorText("date")}
          </div>
        </div>

        <div>
          <label htmlFor="note" className="mb-1 block font-semibold text-ink">
            What it was for <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id="note"
            autoComplete="off"
            placeholder="e.g. Concert tickets"
            value={draft.note}
            onChange={(e) => set("note", e.target.value)}
            className={inputClass}
          />
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center rounded-sm border border-primary bg-primary px-4 py-2 font-semibold text-on-primary hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Save IOU
          </button>
          <NavButton
            href={ROUTES.home}
            onNavigate={(href) => {
              setDraft(() => emptyDraft());
              navigate(href);
            }}
          >
            Cancel
          </NavButton>
        </div>
      </form>
      <Actions>
        <NavButton variant="link" href={ROUTES.interest} onNavigate={navigate}>
          Add interest &amp; repayments (coming soon)
        </NavButton>
      </Actions>
    </>
  );
}
