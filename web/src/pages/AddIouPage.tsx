import { useDocumentTitle, useToast } from "@freeappstore/sdk/ui";
import { FormButtons, type IouDraft, IouForm, sameAmount } from "../components/IouForm";
import { DEFAULT_REMIND_AT } from "../types/iou";
import { TabPage } from "../components/TabHeader";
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

const FORM_ID = "add-iou-form";

export function AddIouPage({
  navigate,
  draft,
  setDraft,
}: {
  navigate: Navigate;
  draft: IouDraft;
  setDraft: (update: (d: IouDraft) => IouDraft) => void;
}) {
  useDocumentTitle("Add IOU — PayBack");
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

  // Back returns to the person this IOU was started from (their page's Add IOU button), otherwise Home.
  // Unlike Cancel, it keeps what was typed, like leaving for any other screen.
  const fromId = new URLSearchParams(window.location.search).get("personId");
  const from = fromId && state.status === "ready" ? state.people.find((p) => p.id === fromId) : undefined;
  const back = from ? { href: ROUTES.person(from.id), to: from.name, onNavigate: navigate } : { href: ROUTES.home, to: "Home", onNavigate: navigate };
  const ready = state.status === "ready";

  return (
    <TabPage
      title="Add IOU"
      back={back}
      footer={
        ready && (
          <FormButtons formId={FORM_ID} submitLabel="Save IOU">
            <NavButton
              href={ROUTES.home}
              onNavigate={(href) => {
                setDraft(() => emptyDraft());
                navigate(href);
              }}
            >
              Cancel
            </NavButton>
          </FormButtons>
        )
      }
    >
      {state.status !== "ready" ? (
        <IousPending state={state} onRetry={retry} />
      ) : (
        <IouForm draft={draft} setDraft={setDraft} people={state.people} onSave={save} formId={FORM_ID} />
      )}
    </TabPage>
  );
}
