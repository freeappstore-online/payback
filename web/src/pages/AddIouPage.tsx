import { PageHeader, useDocumentTitle, useToast } from "@freeappstore/sdk/ui";
import { type IouDraft, IouForm, sameAmount } from "../components/IouForm";
import { DEFAULT_REMIND_AT } from "../types/iou";
import { IousPending, NavButton } from "../components/ui";
import { formatMoney, todayIso } from "../lib/balances";
import { ROUTES, type Navigate } from "../routes";
import { addIou, type IouFields, storageProblem } from "../storage/ious";
import { useIous } from "../storage/useIous";

export const emptyDraft = (): IouDraft => ({
  personId: "",
  newPerson: "",
  amount: "",
  note: "",
  date: todayIso(),
  direction: "owesMe",
  remindOn: "",
  remindAt: DEFAULT_REMIND_AT,
  details: "",
  ...sameAmount,
});

/**
 * Links can preset the form: /add?direction=owesMe|iOwe (Home buttons) and
 * /add?personId=<id> (Person page). Returns the draft with those applied.
 */
export function applyPreset(draft: IouDraft, url: string): IouDraft {
  const params = new URLSearchParams(url.split("?")[1] ?? "");
  let next = draft;
  const personId = params.get("personId");
  // A different person means a different IOU: start fresh rather than mixing in someone else's half-typed values.
  if (personId && personId !== draft.personId) next = { ...emptyDraft(), personId };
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
  const { state, reload, retry } = useIous();

  const save = async (fields: IouFields) => {
    const saved = await addIou(fields);
    if (!saved.ok) {
      // The form keeps what was typed so the user can try again.
      toast.show(`Couldn't save this IOU. ${storageProblem(saved.reason)}`, { variant: "error" });
      return;
    }
    if (!saved.value) {
      toast.show("That person is no longer on this device. Choose someone else.", { variant: "error" });
      setDraft((d) => ({ ...d, personId: "" }));
      await reload();
      return;
    }
    const { person } = saved.value;
    // What's owed: a different repayment amount if one was given.
    const amount = fields.repayAmount ?? fields.amount;
    const plan = fields.interest ? ` over ${fields.interest.months} ${fields.interest.months === 1 ? "month" : "months"}` : "";
    toast.show(
      fields.direction === "owesMe"
        ? `Saved: ${person.name} owes you ${formatMoney(amount)}${plan}`
        : `Saved: you owe ${person.name} ${formatMoney(amount)}${plan}`,
      { variant: "success" },
    );
    setDraft(() => emptyDraft());
    navigate(ROUTES.home);
  };

  return (
    <>
      <PageHeader title="Add an IOU" description="Record money between you and someone else." />
      {state.status !== "ready" ? (
        <IousPending state={state} onRetry={retry} />
      ) : (
        <IouForm draft={draft} setDraft={setDraft} people={state.people} onSave={save} submitLabel="Save IOU">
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
      )}
    </>
  );
}
