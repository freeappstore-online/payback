import type { ReactNode } from "react";
import { PageHeader } from "@freeappstore/sdk/ui";
import { VisuallyHidden } from "./ui";

/**
 * The title row at the top of Home, People and Settled, in page content (the
 * Shell's top bar has no title slot). It sits at the top of TabPage's column,
 * above the part that scrolls, so it never moves.
 *
 * The page's one h1 is the SDK's PageHeader, kept for screen readers and for
 * Shell's focus-on-navigate; it's visually hidden so the title shows once, in
 * this row, the same at every screen size. The visible row repeats it, so it's
 * hidden from screen readers. 52px tall (40px on short screens, like a phone on
 * its side); spacing is in px so it doesn't grow with the text size.
 */
export function TabHeader({ title, logo = false }: { title: string; logo?: boolean }) {
  return (
    <>
      <VisuallyHidden>
        <PageHeader title={title} />
      </VisuallyHidden>
      <div
        aria-hidden="true"
        className="-mx-4 -mt-4 flex h-[52px] shrink-0 items-center gap-2 border-b border-line bg-paper px-4 lg:-mx-8 lg:-mt-8 lg:px-8 [@media(max-height:480px)]:h-[40px]"
      >
        {logo && <img src="/icon.svg" alt="" className="size-7 shrink-0 [@media(max-height:480px)]:size-6" />}
        {/* The heading font (h1 to h3 get it from index.css; this row isn't a heading). */}
        <span className="font-(family-name:--font-display) whitespace-nowrap text-xl font-bold leading-none text-ink-strong">{title}</span>
      </div>
    </>
  );
}


/**
 * A tab's screen as a fixed column filling the page area: the title row, then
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
        className="-mx-4 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 [-webkit-overflow-scrolling:touch] lg:-mx-8 lg:px-8 lg:pb-8"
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
