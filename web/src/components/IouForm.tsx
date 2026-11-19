import { type FormEvent, type ReactNode, useRef, useState } from "react";
import type { Iou, IouDirection } from "../types/iou";

/** Unsaved form values. App keeps these so they survive a trip to another screen. */
export interface IouDraft {
  person: string;
  amount: string;
  note: string;
  date: string;
  direction: IouDirection;
}

/** The IOU fields this form edits, checked and cleaned up. */
export type IouFields = Pick<Iou, "person" | "amount" | "note" | "date" | "direction">;

/** A saved IOU as form values, for editing. */
export const draftFromIou = (iou: Iou): IouDraft => ({
  person: iou.person,
  amount: iou.amount.toFixed(2),
  note: iou.note,
  date: iou.date,
  direction: iou.direction,
});

const parseAmount = (amount: string) => Number(amount.replace(",", "."));

type Errors = Partial<Record<"person" | "amount" | "date", string>>;

function validate(d: IouDraft): Errors {
  const errors: Errors = {};
  if (!d.person.trim()) errors.person = "Enter the person's name.";
  const amount = parseAmount(d.amount);
  if (!d.amount.trim() || !Number.isFinite(amount)) errors.amount = "Enter an amount, like 12.50.";
  else if (amount <= 0) errors.amount = "The amount must be more than 0.";
  if (!d.date) errors.date = "Pick a date.";
  return errors;
}

const inputClass =
  "min-h-11 w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-[invalid=true]:border-danger";

/**
 * The IOU fields and their checks, shared by Add an IOU and the Loan page's Edit.
 * `onSave` gets cleaned-up values only after every check passes. `children`
 * goes beside the submit button (e.g. Cancel).
 */
export function IouForm({
  draft,
  setDraft,
  onSave,
  submitLabel,
  children,
}: {
  draft: IouDraft;
  setDraft: (update: (d: IouDraft) => IouDraft) => void;
  onSave: (fields: IouFields) => Promise<unknown>;
  submitLabel: string;
  children?: ReactNode;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const refs = { person: useRef<HTMLInputElement>(null), amount: useRef<HTMLInputElement>(null), date: useRef<HTMLInputElement>(null) };
  // Blocks a second Enter or click from saving twice.
  const saving = useRef(false);

  const set = <K extends keyof IouDraft>(key: K, value: IouDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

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
    saving.current = true;
    try {
      await onSave({
        person: draft.person.trim(),
        amount: Math.round(parseAmount(draft.amount) * 100) / 100,
        note: draft.note.trim(),
        date: draft.date,
        direction: draft.direction,
      });
    } finally {
      saving.current = false;
    }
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
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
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

      {/* grid-cols-1 lets the column shrink below the date box's natural width at large text sizes. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
          {submitLabel}
        </button>
        {children}
      </div>
    </form>
  );
}
