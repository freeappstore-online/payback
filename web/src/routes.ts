/** Every route in the app. Home, People, Settled and Settings are the bottom tabs. */
export const ROUTES = {
  home: "/",
  people: "/people",
  settled: "/settled",
  settings: "/settings",
  addIou: "/add",
  person: (id: string) => `/person/${encodeURIComponent(id)}`,
  loan: (id: string) => `/loan/${encodeURIComponent(id)}`,
} as const;

export type Navigate = (href: string) => void;

/** What the current URL resolves to. */
export type Route =
  | { page: "home" }
  | { page: "people" }
  | { page: "settled" }
  | { page: "settings" }
  | { page: "addIou" }
  /** `id` is a person's id; older links used their name, which still resolves. */
  | { page: "person"; id: string }
  | { page: "loan"; id: string }
  | { page: "notFound" };

/** Decode a path segment. A malformed link like "%E0%A4" is kept as typed instead of crashing. */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function matchRoute(path: string): Route {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === ROUTES.home) return { page: "home" };
  if (clean === ROUTES.people) return { page: "people" };
  if (clean === ROUTES.settled) return { page: "settled" };
  if (clean === ROUTES.settings) return { page: "settings" };
  // "/add/interest" was a placeholder page; interest is now part of the Add form, so old links land there.
  if (clean === ROUTES.addIou || clean === "/add/interest") return { page: "addIou" };
  const person = clean.match(/^\/person\/([^/]+)$/);
  if (person) return { page: "person", id: decodeSegment(person[1]) };
  const loan = clean.match(/^\/loan\/([^/]+)$/);
  if (loan) return { page: "loan", id: decodeSegment(loan[1]) };
  return { page: "notFound" };
}
