import { useCallback, useEffect, useState } from "react";
import { type NavItem, Shell } from "@freeappstore/sdk/ui";
import { fas } from "./fas";
import { startReminderSync } from "./storage/pushReminders";
import { matchRoute, ROUTES } from "./routes";
import { HomePage } from "./pages/HomePage";
import { PeoplePage, PeopleSearchButton } from "./pages/PeoplePage";
import { SettledPage } from "./pages/SettledPage";
import { HomeIcon, PeopleIcon, SettledIcon } from "./components/icons";
import type { IouDraft } from "./components/IouForm";
import type { ProfileDraft } from "./components/PersonForm";
import { useRouteDraft } from "./lib/useRouteDraft";
import { AddIouPage, applyPreset, emptyDraft } from "./pages/AddIouPage";
import { PersonPage } from "./pages/PersonPage";
import { LoanPage } from "./pages/LoanPage";
import { SettingsPage } from "./pages/SettingsPage";
import { NotFoundPage } from "./pages/NotFoundPage";

// One shared SDK instance (see fas.ts); re-exported for existing imports.
export { fas };

// The bottom tabs. With an icon each and no more than four, the Shell keeps
// them all in the bar (no menu button). Settings isn't a tab: the Shell's
// settings icon in the top right (always shown) opens it. Add an IOU, Person
// and Loan are detail routes reached from buttons inside the screens.
const NAV: NavItem[] = [
  { label: "Home", href: ROUTES.home, title: "PayBack", icon: <HomeIcon /> },
  { label: "People", href: ROUTES.people, title: "People — PayBack", icon: <PeopleIcon /> },
  { label: "Settled", href: ROUTES.settled, title: "Settled — PayBack", icon: <SettledIcon /> },
];

const currentUrl = () => window.location.pathname + window.location.search;

export default function App() {
  const [url, setUrl] = useState(currentUrl);
  // App-owned so a half-filled Add form survives a visit to Profile and back.
  // Link presets (?direction=, ?personId=) are applied here, before the form first renders.
  const [draft, setDraftState] = useState<IouDraft>(() => applyPreset(emptyDraft(), currentUrl()));
  const setDraft = useCallback((update: (d: IouDraft) => IouDraft) => setDraftState(update), []);
  // The Loan page's Edit form and the Person page's Edit profile form, one record at a time.
  // App-owned for the same reason.
  const loanEditFor = useRouteDraft<IouDraft>();
  const profileEditFor = useRouteDraft<ProfileDraft>();
  // The People tab puts a search button in the top bar while there's someone to search.
  const [peopleSearchable, setPeopleSearchable] = useState(false);

  // Phone reminders follow every saved change, app open and sign-in (only once turned on).
  useEffect(() => startReminderSync(), []);

  // Keep the screen in step with the browser's back and forward buttons.
  useEffect(() => {
    const sync = () => {
      setUrl(currentUrl());
      setDraftState((d) => applyPreset(d, currentUrl()));
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  // Client-side navigation. Shell scrolls to the top and focuses the new PageHeader.
  const navigate = (href: string) => {
    window.history.pushState(null, "", href);
    setUrl(currentUrl());
    setDraftState((d) => applyPreset(d, currentUrl()));
  };

  const route = matchRoute(url.split("?")[0]);

  return (
    <Shell
      app={fas}
      appName="PayBack"
      nav={NAV}
      // A bottom tab bar on phones and tablets (below 1024px); the top bar from 1024px up.
      navPlacement="bottom"
      onNavigate={navigate}
      // Top-bar buttons beside the settings icon: search on the People tab.
      headerActions={route.page === "people" && peopleSearchable ? <PeopleSearchButton /> : undefined}
      // PayBack's own Settings (reminders, backups) at /settings, built on the SDK's ProfilePage,
      // which already has theme and text size, so the top bar doesn't repeat them.
      profileHref={ROUTES.settings}
      headerAppearance={false}
      // Accounts are only for phone reminders; Settings gets the SDK's Account section.
      signIn
      // No "PayBack · payback.freeappstore.online" strip at the bottom of the installed app.
      statusBar={false}
    >
      {/* Pages read best in a narrow column; the Welcome screen (data-wide) needs room for text and hero side by side. */}
      <div className="mx-auto w-full max-w-3xl p-4 has-[[data-wide]]:max-w-6xl lg:p-8">
        {route.page === "home" && <HomePage key={url} navigate={navigate} />}
        {route.page === "people" && <PeoplePage key={url} navigate={navigate} onSearchable={setPeopleSearchable} />}
        {route.page === "settled" && <SettledPage key={url} navigate={navigate} />}
        {route.page === "addIou" && <AddIouPage key={url} navigate={navigate} draft={draft} setDraft={setDraft} />}
        {route.page === "person" && <PersonPage key={url} id={route.id} navigate={navigate} edit={profileEditFor(route.id)} />}
        {route.page === "loan" && <LoanPage key={route.id} id={route.id} navigate={navigate} edit={loanEditFor(route.id)} />}
        {route.page === "settings" && <SettingsPage />}
        {route.page === "notFound" && <NotFoundPage navigate={navigate} />}
      </div>
    </Shell>
  );
}
