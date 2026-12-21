import { PageHeader } from "@freeappstore/sdk/ui";
import { VisuallyHidden } from "./ui";

/**
 * The title row at the top of Home, People and Settled, in page content (the
 * Shell's top bar has no title slot). It stays pinned under the Shell's 49px
 * top bar while the page scrolls.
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
        className="sticky top-[49px] z-20 -mx-4 -mt-4 mb-[12px] flex h-[52px] items-center gap-2 border-b border-line bg-paper px-4 lg:-mx-8 lg:-mt-8 lg:px-8 [@media(max-height:700px)]:mb-[8px] [@media(max-height:480px)]:h-[40px]"
      >
        {logo && <img src="/icon.svg" alt="" className="size-7 shrink-0 [@media(max-height:480px)]:size-6" />}
        {/* The heading font (h1 to h3 get it from index.css; this row isn't a heading). */}
        <span className="font-(family-name:--font-display) whitespace-nowrap text-xl font-bold leading-none text-ink-strong">{title}</span>
      </div>
    </>
  );
}

