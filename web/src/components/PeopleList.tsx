import { Badge, ListRow } from "@freeappstore/sdk/ui";
import { formatSigned, type PersonBalance } from "../lib/balances";
import type { PersonDue } from "../lib/reminders";
import { ROUTES, type Navigate } from "../routes";
import { Initials, balanceTone } from "./person";

/** People as tappable rows, each opening their Person page. Used by the People and Settled tabs. */
function personLine(p: PersonBalance) {
  if (p.openCount === 0) return "Settled up";
  // Open IOUs that cancel out (they owe $10, you owe $10) aren't settled, just even.
  const who = p.balance > 0 ? "Owes you" : p.balance < 0 ? "You owe" : "Even";
  return `${who} · ${p.openCount} open`;
}

/** "Overdue" (red) or "Due soon" (amber edge, dark text for contrast), from the person's reminder and payment dates. */
export function DueBadge({ due }: { due?: PersonDue }) {
  if (due?.state === "overdue") return <Badge variant="danger">Overdue</Badge>;
  if (due?.state === "soon")
    return (
      <Badge variant="warning" className="text-ink!">
        Due soon
      </Badge>
    );
  return null;
}

export function PersonRows({ people, due, navigate }: { people: PersonBalance[]; due: Map<string, PersonDue>; navigate: Navigate }) {
  return (
    <ul className="flex flex-col gap-2">
      {people.map((p) => (
        // flex-wrap lets the balance drop below the name on a narrow phone at large text, instead of scrolling
        // sideways; the 7rem basis on the name makes it wrap rather than squeezing the name to a letter.
        <li
          key={p.id}
          className="rounded-lg border border-line bg-card shadow-sm [&>button]:flex-wrap [&>button]:rounded-lg [&>button]:border-b-0 [&>button]:px-3 [&>button]:py-3 [&>button>.flex-1]:basis-28"
        >
          <ListRow
            icon={<Initials name={p.name} balance={p.balance} />}
            title={p.name}
            subtitle={personLine(p)}
            trailing={
              <span className="flex flex-col items-end gap-1">
                <span className={`font-bold ${balanceTone(p.balance)}`}>{formatSigned(p.balance)}</span>
                <DueBadge due={due.get(p.id)} />
              </span>
            }
            onClick={() => navigate(ROUTES.person(p.id))}
          />
        </li>
      ))}
    </ul>
  );
}

