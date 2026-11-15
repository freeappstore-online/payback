/** Every route in the app. Only Home and Settings appear in the nav. */
export const ROUTES = {
  home: "/",
  settings: "/settings",
  addIou: "/add",
  interest: "/add/interest",
  person: (name: string) => `/person/${encodeURIComponent(name)}`,
  loan: (id: string) => `/loan/${encodeURIComponent(id)}`,
} as const;

export type Navigate = (href: string) => void;

/** What the current URL resolves to. */
export type Route =
  | { page: "home" }
  | { page: "settings" }
  | { page: "addIou" }
  | { page: "interest" }
  | { page: "person"; name: string }
  | { page: "loan"; id: string }
  | { page: "notFound" };

export function matchRoute(path: string): Route {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === ROUTES.home) return { page: "home" };
  if (clean === ROUTES.settings) return { page: "settings" };
  if (clean === ROUTES.addIou) return { page: "addIou" };
  if (clean === ROUTES.interest) return { page: "interest" };
  const person = clean.match(/^\/person\/([^/]+)$/);
  if (person) return { page: "person", name: decodeURIComponent(person[1]) };
  const loan = clean.match(/^\/loan\/([^/]+)$/);
  if (loan) return { page: "loan", id: decodeURIComponent(loan[1]) };
  return { page: "notFound" };
}
