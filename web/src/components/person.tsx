/** Green when the user is owed, red when the user owes, muted when settled. */
export const balanceTone = (amount: number) => (amount > 0 ? "text-success" : amount < 0 ? "text-danger" : "text-muted");

/** "Sam Lee" → "SL", "alex" → "A". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

/** Initials circle tinted to match the balance: green if they owe the user, red if the user owes them. */
export function Initials({ name, balance, size = "md" }: { name: string; balance: number; size?: "md" | "lg" }) {
  const tint =
    balance > 0 ? "bg-success-soft text-success" : balance < 0 ? "bg-danger-soft text-danger" : "bg-paper-deep text-muted";
  const dims = size === "lg" ? "size-14 text-lg" : "size-10 text-sm";
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full font-body font-bold ${dims} ${tint}`}>
      {initials(name)}
    </span>
  );
}
