import { activeHref, type ShellNavContext } from "@freeappstore/sdk/ui";

/**
 * The tabs in the Shell's top bar, through its renderNav prop: the Shell still owns
 * the bar (and the settings icon on the right); this only draws the tabs in it.
 *
 * The Shell's own top-bar nav always shows each tab as icon + word, and it has no
 * icon-only option, so on phones that crowded the bar. Here a phone gets icons only,
 * grouped on the left, each a 44px square; the current one sits on a soft accent tile
 * with the icon in the accent colour, the others muted. From 1024px up there's room,
 * so the word shows beside the icon. The word is always the link's name (aria-label,
 * and title for hover and long-press), so screen readers still say "Home".
 *
 * Same landmark and behaviour as the Shell's NavBar: <nav aria-label="Main">,
 * aria-current="page", the Shell's current-route matching (activeHref), and client
 * navigation on a plain left click (modified clicks open a new tab as usual).
 * Fixed px sizes like the Shell's own top-bar controls, so the bar keeps its height
 * at every text size and never wraps at 320px.
 */
export function AppNav({ items, currentPath, onNavigate }: ShellNavContext) {
  const current = activeHref(items, currentPath);
  return (
    <nav aria-label="Main" className="flex min-w-0 items-center">
      <ul className="m-0 flex list-none items-center gap-[8px] p-0">
        {items.map((item) => (
          <li key={item.href}>
            <a
              href={item.href}
              aria-label={item.label}
              title={item.label}
              aria-current={item.href === current ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onNavigate(item.href);
              }}
              className="flex size-[44px] items-center justify-center gap-[6px] rounded-[12px] text-muted no-underline hover:bg-line hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent lg:w-auto lg:px-[12px] lg:text-[14px] lg:leading-[20px] lg:font-semibold"
            >
              {item.icon}
              <span aria-hidden="true" className="hidden whitespace-nowrap lg:inline">
                {item.label}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
