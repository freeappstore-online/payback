/** Every route in the app. Only Home and Settings appear in the nav. */
export const ROUTES = {
  home: "/",
  settings: "/settings",
  addIou: "/add",
  interest: "/add/interest",
  person: (id: string) => `/person/${encodeURIComponent(id)}`,
  loan: (id: string) => `/loan/${encodeURIComponent(id)}`,
} as const;

export type Navigate = (href: string) => void;

/** What the current URL resolves to. */
export type Route =
  | { page: "home" }
  | { page: "settings" }
  | { page: "addIou" }
  | { page: "interest" }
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
  if (clean === ROUTES.settings) return { page: "settings" };
  if (clean === ROUTES.addIou) return { page: "addIou" };
  if (clean === ROUTES.interest) return { page: "interest" };
  const person = clean.match(/^\/person\/([^/]+)$/);
  if (person) return { page: "person", id: decodeSegment(person[1]) };
  const loan = clean.match(/^\/loan\/([^/]+)$/);
  if (loan) return { page: "loan", id: decodeSegment(loan[1]) };
  return { page: "notFound" };
}
