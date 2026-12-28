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
 * A screen's heading. The tabs (Home, People, Settled) are named by the Shell's
 * top-bar tabs, so their h1 (the SDK's PageHeader, which Shell focuses after a
 * navigation) is visually hidden and their content starts right under the top bar.
 *
 * A sub-screen (a person, an IOU, Add / Edit IOU) shows a row with a back button
 * and its PageHeader title. The row sits above the part that scrolls, so it never
 * moves and nothing scrolls under it. A long title (a person's name) wraps to a
 * second line and ends there with "…" (one line on a phone held sideways), so it
 * can't push the content out of view; the h1 still holds it in full. `icon` goes
 * before the title (a person's initials).
 */
export function ScreenHeader({ title, icon, back }: { title: string; icon?: ReactNode; back?: Back }) {
  if (!back) {
    return (
      <VisuallyHidden>
        <PageHeader title={title} />
      </VisuallyHidden>
    );
  }
  return (
    // Spans the whole page area (50cqw: the area is a size container), with the column's padding inside, so its
    // divider runs edge to edge like the top bar's. -mt-4 / lg:-mt-8 cancel the column's top padding.
    <div className="-mt-4 mx-[calc(50%-50cqw)] flex min-h-[56px] shrink-0 items-center gap-[6px] border-b border-line px-[calc(50cqw-50%)] py-[6px] lg:-mt-8 [&_.fas-page-header]:mb-0 [&_.fas-page-header]:min-w-0 [&_.fas-page-header>div]:min-w-0">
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
        className="-ml-[10px] inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-accent-deep hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <ChevronLeftIcon />
      </a>
      <PageHeader
        title={
          <span className="flex min-w-0 items-center gap-[10px]">
            {icon}
            <span className="line-clamp-2 min-w-0 break-words [@media(max-height:480px)]:line-clamp-1">{title}</span>
          </span>
        }
      />
    </div>
  );
}

/**
 * Every screen (except the SDK's Settings) as a fixed column filling the page area,
 * which ends at the bottom of the screen, above the iPhone's home indicator: the
 * heading, then a region that takes the rest of the height and scrolls only when its
 * content is longer than that, then an optional `footer` (a form's Save and Cancel)
 * that stays put at the bottom. People's sort and search (`toolbar`) lead the region,
 * pinned at its top on screens at least 500px tall; on shorter ones (a phone on its
 * side) they scroll away with the list, which would otherwise get almost no room.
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
      <ScreenHeader title={title} icon={icon} back={back} />
      <div
        data-tab-scroll=""
        // A size container (named "tab"), so content can adapt to the height actually left (Welcome).
        // The bottom padding lets the last item scroll fully clear of whatever is below it (the footer, the screen's edge).
        // A tab's content starts right under the top bar: -mt-4 / lg:-mt-8 cancel the column's top padding.
        className={`-mx-4 min-h-0 flex-1 overflow-y-auto [container:tab/size] overscroll-contain px-4 pb-6 [-webkit-overflow-scrolling:touch] lg:-mx-8 lg:px-8 lg:pb-8 ${back ? "" : "-mt-4 lg:-mt-8"}`}
      >
        {toolbar && (
          <div className="-mx-4 mb-3 flex flex-col gap-2 border-b border-line bg-paper px-4 py-2 lg:-mx-8 lg:px-8 [@media(min-height:500px)]:sticky [@media(min-height:500px)]:top-0 [@media(min-height:500px)]:z-10">
            {toolbar}
          </div>
        )}
        <div className={toolbar ? "" : "pt-[12px] lg:pt-[20px] [@media(max-height:700px)]:pt-[8px]"}>{children}</div>
      </div>
      {footer && (
        // Full width like the heading row, with the column's padding inside.
        <div className="mx-[calc(50%-50cqw)] shrink-0 border-t border-line bg-paper px-[calc(50cqw-50%)] py-3 [@media(max-height:480px)]:py-2">
          {footer}
        </div>
      )}
    </div>
  );
}
