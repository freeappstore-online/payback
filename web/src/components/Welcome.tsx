import type { ReactNode } from "react";
import arrowIcon from "../assets/welcome/arrow.svg";
import checkIcon from "../assets/welcome/check.svg";
import lockIcon from "../assets/welcome/lock.svg";
import { ROUTES, type Navigate } from "../routes";
import { NavButton } from "./ui";

/**
 * Home's first-use screen (Figma "Welcome", mobile 4:26 and web 8:105), shown
 * while there are no IOUs and no people. Text on the left and the hero on the
 * right on wide screens (lg and up); hero first, then text, on phones and tablets. Colours are FAS tokens.
 *
 * The first screen must fit without scrolling. Stacked (below lg), the hero is
 * compact and only shows when the space under the header is tall enough for it
 * and the text (a container query on Home's region, in rem so a larger text size
 * counts too); otherwise the decorative hero is left out. Under 480px tall the
 * text tightens up.
 */
export function Welcome({ navigate }: { navigate: Navigate }) {
  return (
    // data-wide: App widens its page column for this screen (see App.tsx), so the two halves fit side by side.
    <section
      aria-labelledby="welcome-title"
      data-wide=""
      className="grid grid-cols-1 items-center gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-12 xl:grid-cols-[minmax(0,1fr)_minmax(0,32.5rem)] xl:gap-20"
    >
      <div className="flex min-w-0 flex-col items-start gap-3 lg:gap-5 [@media(max-height:480px)]:gap-1.5">
        <p className="text-[0.8125rem] font-bold tracking-[0.04em] text-accent">PRIVATE IOU TRACKER</p>
        <h2 id="welcome-title" className="font-body text-[2rem] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink-strong lg:text-5xl lg:leading-[1.08] xl:text-6xl [@media(max-height:480px)]:text-2xl">
          Lend it. Log it. <span className="block [@media(max-height:480px)]:inline">Get it back.</span>
        </h2>
        <p className="text-[0.9375rem] leading-[1.55] text-muted lg:text-lg [@media(max-height:480px)]:text-sm [@media(max-height:480px)]:leading-snug">
          A quick, private list of money you've lent and borrowed, so small amounts don't slip through the cracks.
          <span className="hidden lg:inline"> No account, nothing leaves your device.</span>
        </p>
        <NavButton
          variant="primary"
          href={ROUTES.addIou}
          onNavigate={navigate}
          className="mt-4 min-h-14! w-full justify-between! gap-3 rounded-[1.125rem]! px-[1.375rem]! text-base lg:mt-0 lg:w-80 lg:text-[1.0625rem] [@media(max-height:480px)]:mt-0 [@media(max-height:480px)]:min-h-11!"
        >
          Add your first IOU
          <img src={arrowIcon} alt="" width={20} height={20} className="shrink-0" />
        </NavButton>
        <p className="flex w-full items-center justify-center gap-2 text-[0.8125rem] text-muted lg:w-auto lg:justify-start lg:text-sm">
          <img src={lockIcon} alt="" width={16} height={16} className="shrink-0" />
          Stays on this device. No account needed.
        </p>
      </div>
      <Hero />
    </section>
  );
}

/** Two example IOUs on a green gradient. Pure decoration, so screen readers skip it. */
function Hero() {
  return (
    <div
      aria-hidden="true"
      className="relative order-first flex min-h-[13.5rem] items-center justify-center overflow-hidden rounded-[2rem] bg-linear-to-r from-primary/55 to-accent-soft px-2 py-6 sm:px-4 max-lg:[@container_tab_(max-height:36rem)]:hidden lg:order-none lg:min-h-[31.25rem] lg:rounded-[2.5rem] lg:py-12"
    >
      <div className="relative w-[94%] max-w-[22.5rem] sm:w-[86%]">
        {/* The faded card peeking out behind the first one. */}
        <div className="absolute -top-[2.75rem] left-[3%] h-[5.75rem] w-[90%] -rotate-6 rounded-[1.375rem] bg-paper/55 lg:-top-[4rem] lg:h-[6.5rem] lg:rounded-[1.5rem]" />
        <ExampleCard
          className="relative bg-card"
          avatar={<span className="text-[0.9375rem] font-extrabold text-accent-deep lg:text-base">SL</span>}
          avatarTone="bg-accent-soft"
          title="Sam owes you"
          detail="Movie tickets"
          amount="$20"
        />
        <ExampleCard
          className="relative mt-7 translate-x-[5%] rotate-3 bg-paper-deep sm:translate-x-[9%] lg:mt-10"
          avatar={<img src={checkIcon} alt="" width={22} height={22} />}
          avatarTone="bg-primary"
          title="Paid back"
          detail="Lunch with Priya"
          amount="$25"
        />
      </div>
    </div>
  );
}

function ExampleCard({
  className,
  avatar,
  avatarTone,
  title,
  detail,
  amount,
}: {
  className: string;
  avatar: ReactNode;
  avatarTone: string;
  title: string;
  detail: string;
  amount: string;
}) {
  return (
    <div className={`flex items-center gap-3 rounded-[1.375rem] p-3.5 shadow-lg sm:p-[1.125rem] lg:gap-3.5 lg:rounded-[1.5rem] lg:p-[1.375rem] ${className}`}>
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-full lg:size-[3.125rem] ${avatarTone}`}>{avatar}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[0.9375rem] font-bold text-ink [overflow-wrap:anywhere] lg:text-[1.0625rem]">{title}</span>
        <span className="text-xs text-muted [overflow-wrap:anywhere] lg:text-[0.8125rem]">{detail}</span>
      </span>
      <span className="shrink-0 text-lg font-extrabold text-success lg:text-[1.375rem]">{amount}</span>
    </div>
  );
}
