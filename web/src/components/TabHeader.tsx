import type { ReactNode } from "react";
import { PageHeader } from "@freeappstore/sdk/ui";
import { VisuallyHidden } from "./ui";

/**
 * The large title under the Shell's top bar on the tabs and Add an IOU, in page
 * content (the Shell's top bar has no title slot). With the top bar's own
 * background (bg-panel), no gap and no shadow, the two read as one iOS-style
 * large-title header; the divider is under this row. (The Shell's 1px line under
 * its bar stays: it has no option to drop it.) It sits at the top of TabPage's
 * column, above the part that scrolls, so it never moves.
 *
 * It spans the whole page area (50cqw: the area is a size container), not just
 * the centred column, so on a wide screen it lines up with the full-width top bar;
 * the padding keeps the title in line with the column's content.
 *
 * The page's one h1 is the SDK's PageHeader, kept for screen readers and for
 * Shell's focus-on-navigate; it's visually hidden so the title shows once, in
 * this row, the same at every screen size. The visible row repeats it, so it's
 * hidden from screen readers. The title grows with the text size, like iOS large titles.
 */
export function TabHeader({ title, logo = false }: { title: string; logo?: boolean }) {
  return (
    <>
      <VisuallyHidden>
        <PageHeader title={title} />
      </VisuallyHidden>
      <div
        aria-hidden="true"
        className="-mt-4 mx-[calc(50%-50cqw)] flex min-h-[56px] shrink-0 items-center gap-[10px] border-b border-line bg-panel px-[calc(50cqw-50%)] py-[6px] text-[1.75rem] lg:-mt-8 [@media(max-height:480px)]:min-h-[44px] [@media(max-height:480px)]:py-[4px] [@media(max-height:480px)]:text-[1.375rem]"
      >
        {logo && <img src="/icon.svg" alt="" className="size-[1.1em] shrink-0" />}
        {/* The heading font (h1 to h3 get it from index.css; this row isn't a heading). */}
        <span className="font-(family-name:--font-display) whitespace-nowrap font-bold leading-tight text-ink-strong">{title}</span>
      </div>
    </>
  );
}

/**
 * A tab's screen (or Add an IOU) as a fixed column filling the page area: the title row, then
 * a region that takes the rest of the height and scrolls only when its content
 * is longer than that. People's sort and search (`toolbar`) lead the region,
 * pinned at its top on screens at least 500px tall; on shorter ones (a phone on
 * its side) they scroll away with the list, which would otherwise get almost no room.
 */
export function TabPage({ title, logo, toolbar, children }: { title: string; logo?: boolean; toolbar?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <TabHeader title={title} logo={logo} />
      <div
        data-tab-scroll=""
        // A size container (named "tab"), so content can adapt to the height actually left under the header (Welcome).
        className="-mx-4 min-h-0 flex-1 overflow-y-auto [container:tab/size] overscroll-contain px-4 pb-4 [-webkit-overflow-scrolling:touch] lg:-mx-8 lg:px-8 lg:pb-8"
      >
        {toolbar && (
          <div className="-mx-4 mb-3 flex flex-col gap-2 border-b border-line bg-paper px-4 py-2 lg:-mx-8 lg:px-8 [@media(min-height:500px)]:sticky [@media(min-height:500px)]:top-0 [@media(min-height:500px)]:z-10">
            {toolbar}
          </div>
        )}
        <div className={toolbar ? "" : "pt-[12px] [@media(max-height:700px)]:pt-[8px]"}>{children}</div>
      </div>
    </div>
  );
}
