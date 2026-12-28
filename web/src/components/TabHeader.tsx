import type { ReactNode } from "react";
import { PageHeader } from "@freeappstore/sdk/ui";
import { ChevronLeftIcon } from "./icons";
import { VisuallyHidden } from "./ui";

/** Where a sub-screen's back button goes. `to` names it for screen readers ("Back to People"). */
export interface Back {
  href: string;
  to: string;
  onNavigate: (href: string) => void;
}

/**
 * The large title under the Shell's top bar, in page content (the Shell's top bar
 * has no title slot). With the top bar's own background (bg-panel), no gap and no
 * shadow, the two read as one iOS-style large-title header; the divider is under
 * this row. (The Shell's 1px line under its bar stays: it has no option to drop it.)
 * It sits at the top of TabPage's column, above the part that scrolls, so it never
 * moves and nothing scrolls under it.
 *
 * Tabs can show an icon (`icon`) before the title; sub-screens show a back button
 * first. A tab's title stays on one line; a sub-screen's (a person's name, an IOU)
 * may wrap to a second line and ends there with "…", so a long name at a large
 * text size can't push the screen's content out of view (one line on a phone held
 * sideways). The hidden h1 has it in full.
 *
 * It spans the whole page area (50cqw: the area is a size container), not just
 * the centred column, so on a wide screen it lines up with the full-width top bar;
 * the padding keeps the title in line with the column's content.
 *
 * The page's one h1 is the SDK's PageHeader, kept for screen readers and for
 * Shell's focus-on-navigate; it's visually hidden so the title shows once, in
 * this row, the same at every screen size. The visible title repeats it, so it's
 * hidden from screen readers (the back button isn't). The title grows with the text size.
 */
export function TabHeader({ title, icon, back }: { title: string; icon?: ReactNode; back?: Back }) {
  return (
    <>
      <VisuallyHidden>
        <PageHeader title={title} />
      </VisuallyHidden>
      <div className="-mt-4 mx-[calc(50%-50cqw)] flex min-h-[56px] shrink-0 items-center gap-[10px] border-b border-line bg-panel px-[calc(50cqw-50%)] py-[6px] text-[1.75rem] lg:-mt-8 [@media(max-height:480px)]:min-h-[44px] [@media(max-height:480px)]:py-[4px] [@media(max-height:480px)]:text-[1.375rem]">
        {back && (
          <a
            href={back.href}
            aria-label={`Back to ${back.to}`}
            onClick={(e) => {
              // Let modified clicks (new tab etc.) behave like normal links.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              back.onNavigate(back.href);
            }}
            // 44px square; the negative margin lines the arrow up with the content below.
            className="-ml-[10px] -mr-[4px] inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-accent-deep hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ChevronLeftIcon />
          </a>
        )}
        {icon && (
          <span aria-hidden="true" className="flex shrink-0">
            {icon}
          </span>
        )}
        {/* The heading font (h1 to h3 get it from index.css; this row isn't a heading). */}
        <span
          aria-hidden="true"
          className={`min-w-0 font-(family-name:--font-display) font-bold leading-tight text-ink-strong ${back ? "line-clamp-2 break-words [@media(max-height:480px)]:line-clamp-1" : "whitespace-nowrap"}`}
        >
          {title}
        </span>
      </div>
    </>
  );
}

/**
 * Every screen (except the SDK's Settings) as a fixed column filling the page area,
 * which ends at the top of the tab bar: the title row, then a region that takes the
 * rest of the height and scrolls only when its content is longer than that, then an
 * optional `footer` (a form's Save and Cancel) that stays put just above the tab bar.
 * People's sort and search (`toolbar`) lead the region, pinned at its top on screens
 * at least 500px tall; on shorter ones (a phone on its side) they scroll away with
 * the list, which would otherwise get almost no room.
 */
export function TabPage({
  title,
  icon,
  back,
  toolbar,
  footer,
  children,
}: {
  title: string;
  icon?: ReactNode;
  back?: Back;
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabHeader title={title} icon={icon} back={back} />
      <div
        data-tab-scroll=""
        // A size container (named "tab"), so content can adapt to the height actually left under the header (Welcome).
        // The bottom padding lets the last item scroll fully clear of whatever is below it (the footer or the tab bar).
        className="-mx-4 min-h-0 flex-1 overflow-y-auto [container:tab/size] overscroll-contain px-4 pb-6 [-webkit-overflow-scrolling:touch] lg:-mx-8 lg:px-8 lg:pb-8"
      >
        {toolbar && (
          <div className="-mx-4 mb-3 flex flex-col gap-2 border-b border-line bg-paper px-4 py-2 lg:-mx-8 lg:px-8 [@media(min-height:500px)]:sticky [@media(min-height:500px)]:top-0 [@media(min-height:500px)]:z-10">
            {toolbar}
          </div>
        )}
        <div className={toolbar ? "" : "pt-[12px] [@media(max-height:700px)]:pt-[8px]"}>{children}</div>
      </div>
      {footer && (
        // Full width like the title row, with the column's padding inside.
        <div className="mx-[calc(50%-50cqw)] shrink-0 border-t border-line bg-paper px-[calc(50cqw-50%)] py-3 [@media(max-height:480px)]:py-2">
          {footer}
        </div>
      )}
    </div>
  );
}
