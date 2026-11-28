import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { cleanName } from "../lib/people";
import type { Person, PersonProfile } from "../types/iou";

/** Unsaved profile values. App keeps these so they survive a trip to another screen. */
export type ProfileDraft = Required<PersonProfile>;

export const draftFromPerson = (p: Person): ProfileDraft => ({
  name: p.name,
  nickname: p.nickname ?? "",
  phone: p.phone ?? "",
  email: p.email ?? "",
  note: p.note ?? "",
});

type Field = "name" | "phone" | "email";
export type ProfileErrors = Partial<Record<Field, string>>;

function validate(d: ProfileDraft): ProfileErrors {
  const errors: ProfileErrors = {};
  if (!cleanName(d.name)) errors.name = "Enter a name.";
  const phone = d.phone.trim();
  if (phone && !/^\+?[\d\s().-]+$/.test(phone)) errors.phone = "Use digits, spaces and + ( ) - only, like +1 555 0100.";
  else if (phone && phone.replace(/\D/g, "").length < 3) errors.phone = "Enter at least 3 digits.";
  const email = d.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter an email like sam@example.com.";
  return errors;
}

const inputClass =
  "min-h-11 w-full min-w-0 max-w-full rounded-sm border border-line-strong bg-paper px-3 py-2 text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent aria-[invalid=true]:border-danger";

/**
 * Edit a person's name, nickname, phone, email and note. `onSave` runs only
 * after the checks pass. It may return an error to show on a field (like a name
 * clash), which also moves focus there.
 */
export function PersonForm({
  draft,
  setDraft,
  onSave,
  children,
}: {
  draft: ProfileDraft;
  setDraft: (update: (d: ProfileDraft) => ProfileDraft) => void;
  onSave: (profile: PersonProfile) => Promise<ProfileErrors | void>;
  children?: ReactNode;
}) {
  const [errors, setErrors] = useState<ProfileErrors>({});
  const refs = { name: useRef<HTMLInputElement>(null), phone: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null) };
  const saving = useRef(false);

  const set = (key: keyof ProfileDraft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const showErrors = (found: ProfileErrors) => {
    setErrors(found);
    const first = (["name", "phone", "email"] as const).find((k) => found[k]);
    if (first) refs[first].current?.focus();
    return !!first;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current || showErrors(validate(draft))) return;
    saving.current = true;
    try {
      const problems = await onSave(draft);
      if (problems) showErrors(problems);
    } finally {
      saving.current = false;
    }
  };

  const field = (key: keyof ProfileDraft, label: ReactNode, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const error = key in refs ? errors[key as Field] : undefined;
    return (
      <div>
        <label htmlFor={`profile-${key}`} className="mb-1 block font-semibold text-ink">
          {label}
        </label>
        <input
          ref={key in refs ? refs[key as Field] : undefined}
          id={`profile-${key}`}
          value={draft[key]}
          onChange={(e) => set(key, e.target.value)}
          className={inputClass}
          {...(error ? { "aria-invalid": true, "aria-describedby": `profile-${key}-error` } : {})}
          {...props}
        />
        {error && (
          <p id={`profile-${key}-error`} className="mt-1 text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    );
  };

  const optional = (label: string) => (
    <>
      {label} <span className="font-normal text-muted">(optional)</span>
    </>
  );

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
      {field("name", "Name", { autoComplete: "off" })}
      {field("nickname", optional("Nickname"), { autoComplete: "off" })}
      {field("phone", optional("Phone"), { type: "tel", autoComplete: "off" })}
      {field("email", optional("Email"), { type: "email", autoComplete: "off" })}
      <div>
        <label htmlFor="profile-note" className="mb-1 block font-semibold text-ink">
          {optional("Note")}
        </label>
        <textarea
          id="profile-note"
          rows={3}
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
          Save profile
        </button>
        {children}
      </div>
    </form>
  );
}
