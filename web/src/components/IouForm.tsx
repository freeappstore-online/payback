import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { formatMoney } from "../lib/balances";
import { cleanName, findByName, personLabel, sortPeople } from "../lib/people";
import { addMonths, amountProblem, checkPlan, isIsoDate, isTime, PLAN_LIMITS, planSummary, previewMissing, previewPrompt } from "../lib/repayments";
import type { IouFields } from "../storage/ious";
import { ChevronDownIcon } from "./icons";
import { DEFAULT_REMIND_AT, type Iou, type IouDirection, NOTE_MAX, type Person } from "../types/iou";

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
  /** ISO date for "Remind me on", or "" for none. Only used without a plan. */
  remindOn: string;
  /** Local "HH:MM" for the reminder or every payment date; "" means 9:00 AM. */
  remindAt: string;
  /** The "How will they pay back?" choice. */
  repay: RepayMode;
  /** "They'll pay back", as typed. Only used with "A different amount". */
  repayAmount: string;
  /** The longer note, as typed. */
  details: string;
  /** Annual interest rate in %, as typed. */
  rate: string;
  /** Number of monthly payments, as typed. */
  months: string;
  /** ISO date of the first payment. */
  firstPayment: string;
}

/** How the money comes back: the same amount, a different amount, or monthly with interest. */
export type RepayMode = "same" | "different" | "plan";

/** Repayment fields for a new IOU: "Same amount", nothing else filled in. */
export const sameAmount = { repay: "same", repayAmount: "", rate: "", months: "", firstPayment: "" } as const;

/** A saved IOU as form values, for editing. */
export const draftFromIou = (iou: Iou): IouDraft => ({
  personId: iou.personId,
  newPerson: "",
  amount: iou.amount.toFixed(2),
  note: iou.note,
  date: iou.date,
  direction: iou.direction,
  remindOn: iou.remindOn ?? "",
  remindAt: iou.remindAt ?? DEFAULT_REMIND_AT,
  details: iou.details ?? "",
  // A plan opens as "By instalments", a different repayment amount as "A different amount".
  ...(iou.interest
    ? { ...sameAmount, repay: "plan", rate: String(iou.interest.annualRate), months: String(iou.interest.months), firstPayment: iou.interest.firstPaymentDate }
    : iou.repayAmount !== undefined
      ? { ...sameAmount, repay: "different", repayAmount: iou.repayAmount.toFixed(2) }
      : sameAmount),
});

const parseAmount = (amount: string) => Number(amount.replace(",", "."));

type Field = "person" | "newPerson" | "amount" | "date" | "details" | "repayAmount" | "remindOn" | "remindAt" | "rate" | "months" | "firstPayment";
const FIELD_ORDER = ["person", "newPerson", "amount", "date", "details", "repayAmount", "rate", "months", "firstPayment", "remindOn", "remindAt"] as const;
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
  const amountError = amountProblem(d.amount, "amount");
  if (amountError) errors.amount = amountError;
  if (!d.date) errors.date = "Pick a date.";
  else if (!isIsoDate(d.date)) errors.date = "Enter a real date, like 2026-11-25.";
  if (d.details.length > NOTE_MAX) errors.details = `Keep the note to ${NOTE_MAX} characters or fewer.`;
  if (d.repay === "different") {
    const backError = amountProblem(d.repayAmount, "repay");
    if (backError) errors.repayAmount = backError;
  }
  if (d.repay !== "plan" && d.remindOn && !isIsoDate(d.remindOn)) errors.remindOn = "Enter a real date, like 2026-12-01, or leave it blank.";
  // Only while the Time box is showing: with a plan, or once a reminder date is set.
  if ((d.repay === "plan" || d.remindOn) && d.remindAt && !isTime(d.remindAt)) errors.remindAt = "Enter a time like 9:00 AM, or leave it blank for 9:00 AM.";
  if (d.repay === "plan") {
    const checked = checkPlan(d);
    Object.assign(errors, checked.errors);
    // Rounding can't make a payment out of less than a cent.
    if (checked.plan && !errors.amount && Math.round(amount * 100) < checked.plan.months) {
      errors.months = "That would be less than 1 cent a month. Use fewer months.";
    }
  }
  return errors;
}

const money = (text: string) => {
  const n = parseAmount(text);
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
};

/** "+$20.00 extra", "−$10.00 less" or "Same as the amount", once both amounts are valid. */
function difference(d: IouDraft): string | undefined {
  const lent = money(d.amount);
  const back = money(d.repayAmount);
  if (lent === undefined || back === undefined) return undefined;
  const cents = Math.round(back * 100) - Math.round(lent * 100);
  if (cents === 0) return "Same as the amount";
  return cents > 0 ? `+${formatMoney(cents / 100)} extra` : `\u2212${formatMoney(cents / 100)} less`;
}

/** The plan's amounts, or undefined while any value it needs is missing or invalid. */
function preview(d: IouDraft) {
  const amount = parseAmount(d.amount);
  const { plan } = checkPlan(d);
  if (!plan || !d.amount.trim() || !Number.isFinite(amount) || amount <= 0 || Math.round(amount * 100) < plan.months) return undefined;
  return planSummary(Math.round(amount * 100) / 100, plan);
}

const inputClass =
  "min-h-11 w-full min-w-0 max-w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-[invalid=true]:border-danger";

/** One option of a radio group, boxed like the fields: "Who owes whom?" and "How will they pay back?" look the same. */
const choiceClass =
  "flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink max-[359px]:gap-1.5 max-[359px]:px-2 has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";

/**
 * The IOU fields and their checks, shared by Add an IOU and the Loan page's Edit.
 * `onSave` gets checked values only after every check passes. Its Save button is
 * FormButtons, in the screen's fixed footer (outside the form, tied to it by
 * `formId`), so it's always in view. `paidPayments` is how many of the
 * saved plan's payments are already paid, so editing can say what happens to them.
 */
export function IouForm({
  draft,
  setDraft,
  people,
  onSave,
  formId,
  paidPayments = 0,
}: {
  draft: IouDraft;
  setDraft: (update: (d: IouDraft) => IouDraft) => void;
  people: Person[];
  onSave: (fields: IouFields) => Promise<unknown>;
  /** The form's id, for the Save button in the screen's footer (see FormButtons). */
  formId: string;
  paidPayments?: number;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const refs = {
    person: useRef<HTMLSelectElement>(null),
    newPerson: useRef<HTMLInputElement>(null),
    amount: useRef<HTMLInputElement>(null),
    date: useRef<HTMLInputElement>(null),
    details: useRef<HTMLTextAreaElement>(null),
    repayAmount: useRef<HTMLInputElement>(null),
    remindOn: useRef<HTMLInputElement>(null),
    remindAt: useRef<HTMLInputElement>(null),
    rate: useRef<HTMLInputElement>(null),
    months: useRef<HTMLInputElement>(null),
    firstPayment: useRef<HTMLInputElement>(null),
  };
  // Blocks a second Enter or click from saving twice.
  const saving = useRef(false);
  // The note box stays closed until asked for, unless there's already a note.
  const [noteOpen, setNoteOpen] = useState(draft.details !== "");
  const focusNote = useRef(false);
  useEffect(() => {
    if (noteOpen && focusNote.current) refs.details.current?.focus();
    focusNote.current = false;
  });

  const isNew = addingNew(draft, people);
  // Someone already saved under the typed name: the IOU goes to them, not to a duplicate.
  const match = isNew ? findByName(people, draft.newPerson) : undefined;
  const chosen = people.some((p) => p.id === draft.personId) || draft.personId === NEW_PERSON ? draft.personId : "";

  const set = <K extends keyof IouDraft>(key: K, value: IouDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    const field: string = key === "personId" ? "person" : key;
    if (field in errors) setErrors((e) => ({ ...e, [field]: undefined, ...(key === "personId" ? { newPerson: undefined } : {}) }));
  };

  // Amounts are checked as they're typed and when the field is left, not only on Save.
  // While typing, a problem shows once the field was left before or the value is clearly
  // wrong (like 0), so a half-typed amount isn't flagged; leaving it empty is flagged.
  const touched = useRef<Set<"amount" | "repayAmount">>(new Set());
  const checkAmount = (key: "amount" | "repayAmount", value: string, leaving: boolean) => {
    if (leaving) touched.current.add(key);
    const problem = amountProblem(value, key === "amount" ? "amount" : "repay");
    const typedZeroOrLess = value.trim() !== "" && problem !== undefined && Number.isFinite(Number(value.trim().replace(",", ".")));
    const show = problem && (leaving || touched.current.has(key) || typedZeroOrLess) ? problem : undefined;
    setErrors((e) => ({ ...e, [key]: show }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    const found = validate(draft, people);
    setErrors(found);
    const firstInvalid = FIELD_ORDER.find((k) => found[k]);
    if (firstInvalid) {
      if (firstInvalid === "details") setNoteOpen(true);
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
        interest: draft.repay === "plan" ? checkPlan(draft).plan : undefined,
        // A plan's payment dates are its reminders, so a typed reminder is dropped with one.
        remindOn: draft.repay !== "plan" && draft.remindOn ? draft.remindOn : undefined,
        // Kept only with a reminder date or a plan (see withRemindAt).
        remindAt: draft.remindAt || DEFAULT_REMIND_AT,
        repayAmount: draft.repay === "different" ? money(draft.repayAmount) : undefined,
        details: draft.details.trim() || undefined,
      });
    } finally {
      saving.current = false;
    }
  };

  const described = (key: Field, extra?: string) => {
    const ids = [errors[key] && `${key}-error`, extra].filter(Boolean).join(" ");
    return { ...(errors[key] ? { "aria-invalid": true as const } : {}), ...(ids ? { "aria-describedby": ids } : {}) };
  };
  const chooseRepay = (repay: RepayMode) => {
    setDraft((d) => ({
      ...d,
      repay,
      // Suggest a month after the IOU's date, the usual first payment.
      firstPayment: repay === "plan" && !d.firstPayment && isIsoDate(d.date) ? addMonths(d.date, 1) : d.firstPayment,
    }));
    // Errors for fields that are now hidden would only confuse.
    setErrors((e) => ({ ...e, repayAmount: undefined, rate: undefined, months: undefined, firstPayment: undefined, remindOn: undefined, remindAt: undefined }));
  };
  const amounts = draft.repay === "plan" ? preview(draft) : undefined;
  const missing = draft.repay === "plan" ? previewMissing(draft) : [];
  const diff = draft.repay === "different" ? difference(draft) : undefined;
  const they = draft.direction === "owesMe" ? "they" : "you";

  // One time per IOU, for its reminder date or all its payment dates. Blank means 9:00 AM.
  const timeField = (hint: string) => (
    <div>
      <label htmlFor="remindAt" className="mb-1 block font-semibold text-ink">
        Time
      </label>
      <input
        ref={refs.remindAt}
        id="remindAt"
        type="time"
        value={draft.remindAt}
        onChange={(e) => set("remindAt", e.target.value)}
        className={inputClass}
        {...described("remindAt", hint)}
      />
      {errorText("remindAt")}
    </div>
  );

  const errorText = (key: Field) =>
    errors[key] && (
      <p id={`${key}-error`} className="mt-1 text-sm font-semibold text-danger">
        {errors[key]}
      </p>
    );

  return (
    <form id={formId} noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
      <fieldset className="min-w-0">
        <legend className="mb-1 font-semibold text-ink">Who owes whom?</legend>
        {/* Two equal halves; one above the other when large text doesn't leave room. */}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
        {(
          [
            ["owesMe", "They owe me"],
            ["iOwe", "I owe them"],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className={choiceClass}>
            <input
              type="radio"
              name="direction"
              value={value}
              checked={draft.direction === value}
              onChange={() => set("direction", value)}
              className="size-4 shrink-0 accent-accent"
            />
            {label}
          </label>
        ))}
        </div>
      </fieldset>

      {people.length > 0 && (
        <div>
          <label htmlFor="person" className="mb-1 block font-semibold text-ink">
            Person
          </label>
          {/* Safari ignores min-height on its own select box, so that is turned off and the arrow drawn here. */}
          <div className="relative">
            <select
              ref={refs.person}
              id="person"
              value={chosen}
              onChange={(e) => set("personId", e.target.value)}
              className={`${inputClass} cursor-pointer appearance-none pr-10`}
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
            <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted" />
          </div>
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

      {/* minmax(0, …) columns and min-w-0 let the fields shrink below a date box's natural width (iPhone, large text). */}
      <div className="grid grid-cols-1 gap-4 *:min-w-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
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
            onChange={(e) => {
              set("amount", e.target.value);
              checkAmount("amount", e.target.value, false);
            }}
            onBlur={(e) => checkAmount("amount", e.target.value, true)}
            className={inputClass}
            {...described("amount")}
          />
          {errorText("amount")}
        </div>
        <div>
          <label htmlFor="date" className="mb-1 block font-semibold text-ink">
            {draft.direction === "owesMe" ? "Date lent" : "Date borrowed"}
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
        {!noteOpen && (
          <button
            type="button"
            onClick={() => {
              focusNote.current = true;
              setNoteOpen(true);
            }}
            className="mt-1 inline-flex min-h-11 cursor-pointer items-center rounded-sm font-semibold text-accent-deep underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            + Add a note
          </button>
        )}
      </div>

      {noteOpen && (
        <div>
          <label htmlFor="details" className="mb-1 block font-semibold text-ink">
            Note <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea
            ref={refs.details}
            id="details"
            rows={4}
            maxLength={NOTE_MAX}
            value={draft.details}
            onChange={(e) => set("details", e.target.value)}
            className={`${inputClass} resize-y`}
            {...described("details", "details-count")}
          />
          <p id="details-count" className="mt-1 text-right text-sm text-muted">
            {draft.details.length}/{NOTE_MAX}
          </p>
          {errorText("details")}
        </div>
      )}

      {/* A divider rather than a box, so the fields keep full width on a phone at large text sizes. */}
      <fieldset className="border-t border-line pt-4">
        <legend className="float-left mb-2 w-full font-semibold text-ink">How will {they} pay back?</legend>
        {/* Full-width rows on phones, side by side from 640px. */}
        <div className="clear-left grid grid-cols-1 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
          {(
            [
              ["same", "Same amount"],
              ["different", "A different amount"],
              ["plan", "By instalments"],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={choiceClass}>
              <input
                type="radio"
                name="repay"
                value={value}
                checked={draft.repay === value}
                onChange={() => chooseRepay(value)}
                className="size-4 shrink-0 accent-accent"
              />
              {label}
            </label>
          ))}
        </div>

        {draft.repay === "different" && (
          <div className="mt-4">
            <label htmlFor="repayAmount" className="mb-1 block font-semibold text-ink">
              {they === "they" ? "They'll" : "You'll"} pay back
            </label>
            <input
              ref={refs.repayAmount}
              id="repayAmount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={draft.repayAmount}
              onChange={(e) => {
                set("repayAmount", e.target.value);
                checkAmount("repayAmount", e.target.value, false);
              }}
              onBlur={(e) => checkAmount("repayAmount", e.target.value, true)}
              className={inputClass}
              {...described("repayAmount", "repay-diff")}
            />
            {/* Announced politely as the amounts change. */}
            <p id="repay-diff" aria-live="polite" className="mt-1 text-sm font-semibold text-accent-deep">
              {diff}
            </p>
            {errorText("repayAmount")}
          </div>
        )}

        {draft.repay === "plan" && (
          <fieldset aria-label="Interest and repayments" className="mt-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 *:min-w-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <label htmlFor="rate" className="mb-1 block font-semibold text-ink">
                  Annual interest rate (%)
                </label>
                <input
                  ref={refs.rate}
                  id="rate"
                  inputMode="decimal"
                  autoComplete="off"
                  value={draft.rate}
                  onChange={(e) => set("rate", e.target.value)}
                  className={inputClass}
                  {...described("rate", "rate-hint")}
                />
                <p id="rate-hint" className="mt-1 text-sm text-muted">
                  Enter 0 for no interest (up to {PLAN_LIMITS.maxRate}%).
                </p>
                {errorText("rate")}
              </div>
              <div>
                <label htmlFor="months" className="mb-1 block font-semibold text-ink">
                  Number of months
                </label>
                <input
                  ref={refs.months}
                  id="months"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="e.g. 12"
                  value={draft.months}
                  onChange={(e) => set("months", e.target.value)}
                  className={inputClass}
                  {...described("months", "months-hint")}
                />
                <p id="months-hint" className="mt-1 text-sm text-muted">
                  One payment a month, {PLAN_LIMITS.minMonths} to {PLAN_LIMITS.maxMonths}.
                </p>
                {errorText("months")}
              </div>
              <div>
                <label htmlFor="firstPayment" className="mb-1 block font-semibold text-ink">
                  First payment date
                </label>
                <input
                  ref={refs.firstPayment}
                  id="firstPayment"
                  type="date"
                  value={draft.firstPayment}
                  onChange={(e) => set("firstPayment", e.target.value)}
                  className={inputClass}
                  {...described("firstPayment")}
                />
                {errorText("firstPayment")}
              </div>
              {timeField("plan-time-hint")}
            </div>
            <p id="plan-time-hint" className="-mt-2 text-sm text-muted">
              The time applies to every payment date, on this device's clock.
            </p>

            {paidPayments > 0 && (
              <p role="note" className="rounded-sm border border-warning bg-warning-soft p-3 text-sm text-ink">
                {paidPayments === 1 ? "1 payment is" : `${paidPayments} payments are`} already marked paid. Changing the plan
                works out every payment again; paid payments stay paid unless you shorten the plan below them. Choosing another way to
                pay back removes the plan and its payment record.
              </p>
            )}

            <section aria-labelledby="preview-title" className="rounded-sm bg-accent-soft p-3">
              <h3 id="preview-title" className="font-semibold text-ink-strong">
                Preview
              </h3>
              {/* Announced politely as values change, so screen reader users hear the result of what they typed. */}
              <div aria-live="polite">
                {amounts ? (
                  <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <PreviewItem term="Monthly payment">
                      {formatMoney(amounts.monthly)}
                      {/* Only when rounding makes the final payment differ from the rest. */}
                      {amounts.lastPayment !== undefined && (
                        <span className="block text-sm font-normal text-muted">Final payment {formatMoney(amounts.lastPayment)}</span>
                      )}
                    </PreviewItem>
                    {/* Nothing to show at 0%. */}
                    {amounts.totalInterest > 0 && <PreviewItem term="Total interest">{formatMoney(amounts.totalInterest)}</PreviewItem>}
                    <PreviewItem term="Total to repay">{formatMoney(amounts.total)}</PreviewItem>
                  </dl>
                ) : (
                  <p className="mt-1 text-sm text-muted">
                    {missing.length > 0 ? previewPrompt(missing) : "That would be less than 1 cent a month. Use fewer months to see the repayments."}
                  </p>
                )}
              </div>
            </section>
          </fieldset>
        )}
      </fieldset>

      {draft.repay !== "plan" && (
        <div>
          {/* minmax(0, …) columns and min-w-0 let the fields shrink below a date or time box's natural width (iPhone, large text). */}
          <div className="grid grid-cols-1 gap-4 *:min-w-0 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div>
              {/* "Clear" appears only once a date is set, so a date picked by mistake can be undone. */}
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <label htmlFor="remindOn" className="font-semibold text-ink">
                  Remind me on <span className="font-normal text-muted">(optional)</span>
                </label>
                {draft.remindOn && (
                  <button
                    type="button"
                    aria-label="Clear reminder date"
                    onClick={() => {
                      set("remindOn", "");
                      refs.remindOn.current?.focus();
                    }}
                    // -my-3 keeps a 44px tap target without making the label row taller.
                    className="-my-3 inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-sm px-1 text-sm font-semibold text-accent-deep underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Clear
                  </button>
                )}
              </div>
              {/* An empty date box is blank on iPhone and shows a greyed date elsewhere, so it says "No reminder"
                  instead. Focusing it brings back the browser's own date parts, for typing. */}
              <div className="relative">
                <input
                  ref={refs.remindOn}
                  id="remindOn"
                  type="date"
                  value={draft.remindOn}
                  onChange={(e) => set("remindOn", e.target.value)}
                  className={`peer ${inputClass} ${draft.remindOn ? "" : "not-focus:text-transparent not-focus:[&::-webkit-datetime-edit]:opacity-0"}`}
                  {...described("remindOn", draft.remindOn ? "remindOn-hint" : undefined)}
                />
                {!draft.remindOn && (
                  <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted peer-focus:hidden">
                    No reminder
                  </span>
                )}
              </div>
              {errorText("remindOn")}
            </div>
            {/* The time and what the reminder does only matter once there's a date. */}
            {draft.remindOn && timeField("remindOn-hint")}
          </div>
          {draft.remindOn && (
            <p id="remindOn-hint" className="mt-1 text-sm text-muted">
              Shows as Due soon on Home in the week before, at this time.
            </p>
          )}
        </div>
      )}

    </form>
  );
}

/**
 * Save and Cancel for a form, in its screen's fixed footer (TabPage `footer`), so
 * they stay in view above the tab bar however long the form is. Save submits the
 * form by id: it counts as the form's own submit button, so Enter in a field still
 * saves. Equal halves at every width, so the footer stays one row tall; a long
 * label wraps inside its button at large text sizes.
 */
export function FormButtons({ formId, submitLabel, children }: { formId: string; submitLabel: string; children: ReactNode }) {
  return (
    // Labels wrap between words only ("Save / changes"), with less padding on phones so a word fits at large text sizes.
    <div className="grid grid-cols-2 gap-3 *:px-2 *:[overflow-wrap:normal] sm:flex sm:flex-wrap sm:*:px-4">
      <button
        type="submit"
        form={formId}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-sm border border-primary bg-primary px-4 py-2 text-center font-semibold text-on-primary hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {submitLabel}
      </button>
      {children}
    </div>
  );
}

function PreviewItem({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{term}</dt>
      <dd className="text-lg font-bold text-ink-strong [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
