import { useCallback, useEffect, useState } from "react";
import { initApp } from "@freeappstore/sdk";
import { type NavItem, Shell } from "@freeappstore/sdk/ui";
import { matchRoute, ROUTES } from "./routes";
import { HomePage } from "./pages/HomePage";
import { AddIouPage, emptyDraft, type IouDraft, presetDirection } from "./pages/AddIouPage";
import { InterestPage } from "./pages/InterestPage";
import { PersonPage } from "./pages/PersonPage";
import { LoanPage } from "./pages/LoanPage";
import { SettingsPage } from "./pages/SettingsPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export const fas = initApp({ appId: "payback" });

// Primary screens only. Add an IOU, Interest, Person and Loan are detail
// routes reached from buttons inside the screens.
const NAV: NavItem[] = [
  { label: "Home", href: ROUTES.home, title: "PayBack" },
  { label: "Settings", href: ROUTES.settings, title: "Settings — PayBack" },
];

// Apply the Home button's direction before the form first renders.
const withPreset = (d: IouDraft, url: string): IouDraft => {
  const direction = presetDirection(url);
  return direction && direction !== d.direction ? { ...d, direction } : d;
};

const currentUrl = () => window.location.pathname + window.location.search;

export default function App() {
  const [url, setUrl] = useState(currentUrl);
  // App-owned so a half-filled Add form survives a visit to the Interest page.
  const [draft, setDraftState] = useState<IouDraft>(() => withPreset(emptyDraft(), currentUrl()));
  const setDraft = useCallback((update: (d: IouDraft) => IouDraft) => setDraftState(update), []);

  // Keep the screen in step with the browser's back and forward buttons.
  useEffect(() => {
    const sync = () => {
      setUrl(currentUrl());
      setDraftState((d) => withPreset(d, currentUrl()));
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  // Client-side navigation. Shell scrolls to the top and focuses the new PageHeader.
  const navigate = (href: string) => {
    window.history.pushState(null, "", href);
    setUrl(currentUrl());
    setDraftState((d) => withPreset(d, currentUrl()));
  };

  const route = matchRoute(url.split("?")[0]);

  return (
    <Shell app={fas} appName="PayBack" nav={NAV} onNavigate={navigate}>
      <div className="mx-auto w-full max-w-3xl p-4 lg:p-8">
        {route.page === "home" && <HomePage key={url} navigate={navigate} />}
        {route.page === "addIou" && <AddIouPage key={url} navigate={navigate} draft={draft} setDraft={setDraft} />}
        {route.page === "interest" && <InterestPage navigate={navigate} />}
        {route.page === "person" && <PersonPage name={route.name} navigate={navigate} />}
        {route.page === "loan" && <LoanPage id={route.id} navigate={navigate} />}
        {route.page === "settings" && <SettingsPage />}
        {route.page === "notFound" && <NotFoundPage navigate={navigate} />}
      </div>
    </Shell>
  );
}
