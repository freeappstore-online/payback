import type React from "react";
import type { ReactNode } from "react";
import { Spinner } from "@freeappstore/sdk/ui";
import type { IousState } from "../storage/useIous";

type Variant = "primary" | "secondary" | "danger" | "link";

const LOOK: Record<Variant, string> = {
  primary: "min-h-11 rounded-sm border px-4 py-2 bg-primary text-on-primary hover:bg-primary-hover border-primary",
  secondary: "min-h-11 rounded-sm border px-4 py-2 bg-paper text-accent-deep hover:bg-accent-soft border-line-strong",
  danger: "min-h-11 rounded-sm border px-4 py-2 bg-paper text-danger hover:bg-danger-soft border-line-strong",
  link: "min-h-6 rounded-sm text-accent-deep underline underline-offset-2",
};

/** Classes shared by link-buttons and real buttons so they look the same. */
export const buttonClass = (variant: Variant, extra = "") =>
  `inline-flex cursor-pointer items-center justify-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${LOOK[variant]} ${extra}`;

/** A real <button> for actions on the current screen (not navigation). */
export function ActionButton({
  variant = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

/** Link styled as a button (or inline link) that moves to another screen. */
export function NavButton({
  href,
  onNavigate,
  variant = "secondary",
  className = "",
  children,
}: {
  href: string;
  onNavigate: (href: string) => void;
  variant?: Variant;
  /** Extra layout classes, e.g. "w-full". */
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        // Let modified clicks (new tab etc.) behave like normal links.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(href);
      }}
      className={buttonClass(variant, className)}
    >
      {children}
    </a>
  );
}

/** What a screen shows until its saved IOUs are ready: a spinner, or the error with a retry. */
export function IousPending({ state, onRetry }: { state: Exclude<IousState, { status: "ready" }>; onRetry: () => void }) {
  if (state.status === "loading") {
    return (
      <div role="status" className="flex items-center justify-center gap-3 p-8 text-muted">
        <Spinner size={20} />
        Loading your IOUs…
      </div>
    );
  }
  return (
    <div role="alert" className="rounded-lg border border-danger bg-danger-soft p-4 text-danger">
      <p className="font-semibold">Couldn't load your IOUs. {state.message}</p>
      <ActionButton className="mt-3" onClick={onRetry}>
        Try again
      </ActionButton>
    </div>
  );
}

/**
 * "← Back" at the top of a detail page. The visible text stays short; the
 * accessible name says where it goes. 44px tall so it's easy to tap.
 */
export function BackLink({ href, to, onNavigate }: { href: string; to: string; onNavigate: (href: string) => void }) {
  return (
    <div className="mb-2">
      <a
        href={href}
        aria-label={`Back to ${to}`}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onNavigate(href);
        }}
        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-sm px-2 font-semibold text-accent-deep underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span aria-hidden="true">←</span> Back
      </a>
    </div>
  );
}

/** Row of navigation buttons under a page's content. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap gap-3">{children}</div>;
}

/**
 * Hidden on screen, still read by screen readers and focusable by Shell.
 * Uses clip-path rather than Tailwind's sr-only, whose overflow:hidden makes
 * `fas screencheck` report clipped content.
 */
export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none absolute -m-px size-px whitespace-nowrap [clip-path:inset(50%)]">{children}</div>;
}
