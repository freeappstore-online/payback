import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { type NavItem, Shell } from "@freeappstore/sdk/ui";
import { fas } from "./fas";
import { startReminderSync } from "./storage/pushReminders";
import { matchRoute, ROUTES } from "./routes";
import { HomePage } from "./pages/HomePage";
import { PeoplePage, PeopleSearchButton } from "./pages/PeoplePage";
import { SettledPage } from "./pages/SettledPage";
import { HomeIcon, PeopleIcon, PlusIcon, SettledIcon } from "./components/icons";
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

// The tabs, in the Shell's top bar (its default navPlacement, "top"): with an icon
// each and no more than four, the Shell keeps them all in the bar on phones too,
// as compact icon-over-word buttons (no menu button), the current one highlighted.
// Settings isn't a tab: the Shell's settings icon in the top right opens it. Add IOU
// is the + beside it (headerActions); Person and Loan are reached from the screens.
const NAV: NavItem[] = [
  { label: "Home", href: ROUTES.home, title: "PayBack", icon: <HomeIcon /> },
  { label: "People", href: ROUTES.people, title: "People — PayBack", icon: <PeopleIcon /> },
  { label: "Settled", href: ROUTES.settled, title: "Settled — PayBack", icon: <SettledIcon /> },
];

/**
 * Add IOU, in the top bar beside the settings icon: a + in the accent colour, 44px.
 * Fixed px like the Shell's own icons, so the top bar stays the same height at every text size.
 */
function AddIouButton({ navigate }: { navigate: (href: string) => void }) {
  return (
    <a
      href={ROUTES.addIou}
      aria-label="Add IOU"
      title="Add IOU"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        navigate(ROUTES.addIou);
      }}
      className="flex size-[44px] shrink-0 items-center justify-center rounded-full text-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span className="flex size-[32px] items-center justify-center rounded-full bg-accent text-paper">
        <PlusIcon />
      </span>
    </a>
  );
}

const currentUrl = () => window.location.pathname + window.location.search;

/**
 * Every screen but Settings is a fixed column (TabPage): a title row, content that scrolls on its own,
 * and on forms a footer. Settings is the SDK's ProfilePage, with its own heading, so the page area scrolls it.
 */
const SCROLLS_ITSELF = new Set(["settings"]);

/**
 * The page area's height: exactly the space between the Shell's top bar (and
 * offline banner, when shown) and its fixed bottom tab bar, or the bottom of the
 * window from 1024px up, where the tabs are in the top bar. Measured, so safe
 * areas, landscape and text size are all accounted for. The document itself never
 * scrolls (index.css); this area does, for the longer screens (forms, Settings).
 *
 * Measuring starts when the area itself appears, not when App does: Shell shows its
 * own "Loading..." screen first (while it checks for a sign-in), and the area only
 * exists after that. Starting at App's mount left the area unmeasured, and a tab
 * squeezed to a thin strip, whenever that check outlasted the first frame.
 */
function usePageArea(url: string) {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const tabBar = document.querySelector("nav[data-fas-bottom-nav]");
      const body = document.body;
      // The Shell's frame reserves room at its bottom for the tab bar (padding, a little more than the bar itself);
      // stop there too, so the frame is never taller than the screen.
      const frame = el.closest("main")?.parentElement;
      const framePad = frame ? parseFloat(getComputedStyle(frame).paddingBottom) : 0;
      let bottom = body.getBoundingClientRect().bottom - parseFloat(getComputedStyle(body).paddingBottom) - framePad;
      if (tabBar && getComputedStyle(tabBar).position === "fixed") bottom = Math.min(bottom, tabBar.getBoundingClientRect().top);
      setHeight(Math.max(0, Math.floor(bottom - el.getBoundingClientRect().top)));
    };
    measure();
    // The offline banner appears above the page area without resizing anything, so also re-measure on connection changes.
    const later = () => requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("online", later);
    window.addEventListener("offline", later);
    // The Shell's frame changes size as it sets up its bottom tab bar (its padding makes room for it) and as the
    // header or offline banner change, so watch those too, and measure again once the first frame is drawn.
    // Border boxes, so a padding change counts: on iPhone the safe-area insets can arrive after launch, growing the
    // frame's bottom padding and the tab bar without changing their content size.
    const observer = new ResizeObserver(measure);
    const watch = (target: Element | null | undefined) => target && observer.observe(target, { box: "border-box" });
    // The body's content box, though: its height is fixed, and it's the top safe area (its padding) that changes.
    observer.observe(document.body);
    const main = el.closest("main");
    const frame = main?.parentElement;
    for (const target of [document.querySelector("header"), main, frame]) watch(target);
    // The tab bar too, and again whenever the Shell adds or swaps it (it moves into the top bar from 1024px).
    let tabBar = document.querySelector("nav[data-fas-bottom-nav]");
    watch(tabBar);
    const mutations = new MutationObserver(() => {
      const now = document.querySelector("nav[data-fas-bottom-nav]");
      if (now !== tabBar) {
        tabBar = now;
        watch(tabBar);
      }
      measure();
    });
    if (frame) mutations.observe(frame, { childList: true });
    // Rotation, and iOS changing the visible area (its toolbar, the keyboard), don't always fire a window resize.
    window.visualViewport?.addEventListener("resize", later);
    window.addEventListener("orientationchange", later);
    const first = requestAnimationFrame(measure);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("online", later);
      window.removeEventListener("offline", later);
      window.visualViewport?.removeEventListener("resize", later);
      window.removeEventListener("orientationchange", later);
      cancelAnimationFrame(first);
      observer.disconnect();
      mutations.disconnect();
    };
  }, [el]);
  // A new screen starts at its top (the area is shared by every screen).
  useLayoutEffect(() => {
    if (el) el.scrollTop = 0;
  }, [el, url]);
  return { ref, height };
}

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
  const area = usePageArea(url);
  const tab = !SCROLLS_ITSELF.has(route.page);

  return (
    <Shell
      app={fas}
      appName="PayBack"
      nav={NAV}
      // The tabs stay in the top bar at every width: navPlacement is left at its default, "top".
      onNavigate={navigate}
      // Top-bar buttons beside the settings icon: search on the People tab, and Add IOU everywhere but on its own screen.
      headerActions={
        <>
          {route.page === "people" && peopleSearchable && <PeopleSearchButton />}
          {route.page !== "addIou" && <AddIouButton navigate={navigate} />}
        </>
      }
      // PayBack's own Settings (reminders, backups) at /settings, built on the SDK's ProfilePage,
      // which already has theme and text size, so the top bar doesn't repeat them.
      profileHref={ROUTES.settings}
      headerAppearance={false}
      // Accounts are only for phone reminders; Settings gets the SDK's Account section.
      signIn
      // No "PayBack · payback.freeappstore.online" strip at the bottom of the installed app.
      statusBar={false}
    >
      {/* The page area: fills the space between the bars and scrolls on its own (the document never does).
          A size container, so the tabs' title row can span its full width. Inline style: the height is measured at run time. */}
      <div
        ref={area.ref}
        data-page-area=""
        className="@container overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]"
        style={area.height === undefined ? undefined : { height: area.height }}
      >
      {/* Pages read best in a narrow column; the Welcome screen (data-wide) needs room for text and hero side by side.
          The tabs fill the area exactly, with their own scrolling list; other screens scroll the area. */}
      <div className={`mx-auto w-full max-w-3xl px-4 pt-4 has-[[data-wide]]:max-w-6xl lg:px-8 lg:pt-8 ${tab ? "h-full" : "pb-4 lg:pb-8"}`}>
        {route.page === "home" && <HomePage key={url} navigate={navigate} />}
        {route.page === "people" && <PeoplePage key={url} navigate={navigate} onSearchable={setPeopleSearchable} />}
        {route.page === "settled" && <SettledPage key={url} navigate={navigate} />}
        {route.page === "addIou" && <AddIouPage key={url} navigate={navigate} draft={draft} setDraft={setDraft} />}
        {route.page === "person" && <PersonPage key={url} id={route.id} navigate={navigate} edit={profileEditFor(route.id)} />}
        {route.page === "loan" && <LoanPage key={route.id} id={route.id} navigate={navigate} edit={loanEditFor(route.id)} />}
        {route.page === "settings" && <SettingsPage />}
        {route.page === "notFound" && <NotFoundPage navigate={navigate} />}
      </div>
      </div>
    </Shell>
  );
}
