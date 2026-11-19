import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { cleanName, findByName, personLabel, sortPeople } from "../lib/people";
import type { IouFields } from "../storage/ious";
import type { Iou, IouDirection, Person } from "../types/iou";

/** The person picker's "Add a new person" choice. */
export const NEW_PERSON = "new";

/** Unsaved form values. App keeps these so they survive a trip to another screen. */
export interface IouDraft {
  /** A saved person's id, NEW_PERSON, or "" when nobody is chosen yet. */
  personId: string;
  /** The name typed when adding a new person. */
  newPerson: string;
  amount: string;
  note: string;
  date: string;
  direction: IouDirection;
}

/** A saved IOU as form values, for editing. */
export const draftFromIou = (iou: Iou): IouDraft => ({
  personId: iou.personId,
  newPerson: "",
  amount: iou.amount.toFixed(2),
  note: iou.note,
  date: iou.date,
  direction: iou.direction,
});

const parseAmount = (amount: string) => Number(amount.replace(",", "."));

type Field = "person" | "newPerson" | "amount" | "date";
type Errors = Partial<Record<Field, string>>;

/** Typing a new name is shown when there's nobody to pick yet, or "Add a new person" is chosen. */
const addingNew = (d: IouDraft, people: Person[]) => people.length === 0 || d.personId === NEW_PERSON;

function validate(d: IouDraft, people: Person[]): Errors {
  const errors: Errors = {};
  if (addingNew(d, people)) {
    if (!cleanName(d.newPerson)) errors.newPerson = "Enter the person's name.";
  } else if (!people.some((p) => p.id === d.personId)) {
    errors.person = "Choose who this IOU is with.";
  }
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
 * `onSave` gets checked values only after every check passes. `children` goes
 * beside the submit button (e.g. Cancel).
 */
export function IouForm({
  draft,
  setDraft,
  people,
  onSave,
  submitLabel,
  children,
}: {
  draft: IouDraft;
  setDraft: (update: (d: IouDraft) => IouDraft) => void;
  people: Person[];
  onSave: (fields: IouFields) => Promise<unknown>;
  submitLabel: string;
  children?: ReactNode;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const refs = {
    person: useRef<HTMLSelectElement>(null),
    newPerson: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null),
    date: useRef<HTMLInputElement>(null),
  };
  // Blocks a second Enter or click from saving twice.
  const saving = useRef(false);

  const isNew = addingNew(draft, people);
  // Someone already saved under the typed name: the IOU goes to them, not to a duplicate.
  const match = isNew ? findByName(people, draft.newPerson) : undefined;
  const chosen = people.some((p) => p.id === draft.personId) || draft.personId === NEW_PERSON ? draft.personId : "";

  const set = <K extends keyof IouDraft>(key: K, value: IouDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    const field = key === "personId" ? "person" : key;
    if (field in errors) setErrors((e) => ({ ...e, [field]: undefined, ...(key === "personId" ? { newPerson: undefined } : {}) }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    const found = validate(draft, people);
    setErrors(found);
    const firstInvalid = (["person", "newPerson", "amount", "date"] as const).find((k) => found[k]);
    if (firstInvalid) {
      refs[firstInvalid].current?.focus();
      return;
    }
    saving.current = true;
    try {
      await onSave({
        person: !isNew ? { id: draft.personId } : match ? { id: match.id } : { newName: cleanName(draft.newPerson) },
        amount: Math.round(parseAmount(draft.amount) * 100) / 100,
        note: draft.note.trim(),
        date: draft.date,
        direction: draft.direction,
      });
    } finally {
      saving.current = false;
    }
  };

  const described = (key: Field, extra?: string) => {
    const ids = [errors[key] && `${key}-error`, extra].filter(Boolean).join(" ");
    return { ...(errors[key] ? { "aria-invalid": true as const } : {}), ...(ids ? { "aria-describedby": ids } : {}) };
  };
  const errorText = (key: Field) =>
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

      {people.length > 0 && (
        <div>
          <label htmlFor="person" className="mb-1 block font-semibold text-ink">
            Person
          </label>
          <select
            ref={refs.person}
            id="person"
            value={chosen}
            onChange={(e) => set("personId", e.target.value)}
            className={`${inputClass} min-w-0`}
            {...described("person")}
          >
            <option value="" disabled>
              Choose a person…
            </option>
            {sortPeople(people).map((p) => (
              <option key={p.id} value={p.id}>
                {personLabel(p)}
              </option>
            ))}
            <option value={NEW_PERSON}>+ Add a new person</option>
          </select>
          {errorText("person")}
        </div>
      )}

      {isNew && (
        <div>
          <label htmlFor="newPerson" className="mb-1 block font-semibold text-ink">
            {people.length > 0 ? "New person's name" : "Person's name"}
          </label>
          <input
            ref={refs.newPerson}
            id="newPerson"
            autoComplete="off"
            value={draft.newPerson}
            onChange={(e) => set("newPerson", e.target.value)}
            className={inputClass}
            {...described("newPerson", match ? "newPerson-match" : undefined)}
          />
          {errorText("newPerson")}
          {match && (
            <p id="newPerson-match" role="status" className="mt-1 text-sm text-muted">
              {match.name} is already in your people, so this IOU will be added to them.
            </p>
          )}
        </div>
      )}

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
            {...described("amount")}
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
            {...described("date")}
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
