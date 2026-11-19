import { PageHeader, useDocumentTitle, useToast } from "@freeappstore/sdk/ui";
import { type IouDraft, type IouFields, IouForm } from "../components/IouForm";
import { Actions, NavButton } from "../components/ui";
import { formatMoney, personKey, todayIso } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { addIou, storageProblem } from "../storage/ious";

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

  const save = async (fields: IouFields) => {
    const saved = await addIou({ ...fields, paid: false });
    if (!saved.ok) {
      // The form keeps what was typed so the user can try again.
      toast.show(`Couldn't save this IOU. ${storageProblem(saved.reason)}`, { variant: "error" });
      return;
    }
    const { person, amount } = fields;
    toast.show(
      fields.direction === "owesMe" ? `Saved: ${person} owes you ${formatMoney(amount)}` : `Saved: you owe ${person} ${formatMoney(amount)}`,
      { variant: "success" },
    );
    setDraft(() => emptyDraft());
    navigate(ROUTES.home);
  };

  return (
    <>
      <PageHeader title="Add an IOU" description="Record money between you and someone else." />
      <IouForm draft={draft} setDraft={setDraft} onSave={save} submitLabel="Save IOU">
        <NavButton
          href={ROUTES.home}
          onNavigate={(href) => {
            setDraft(() => emptyDraft());
            navigate(href);
          }}
        >
          Cancel
        </NavButton>
      </IouForm>
      <Actions>
        <NavButton variant="link" href={ROUTES.interest} onNavigate={navigate}>
          Add interest &amp; repayments (coming soon)
        </NavButton>
      </Actions>
    </>
  );
}
