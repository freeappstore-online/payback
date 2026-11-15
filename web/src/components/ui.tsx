import type { ReactNode } from "react";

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
  variant?: "primary" | "secondary" | "link";
  /** Extra layout classes, e.g. "w-full". */
  className?: string;
  children: ReactNode;
}) {
  const look = {
    primary: "min-h-11 rounded-sm border px-4 py-2 bg-primary text-on-primary hover:bg-primary-hover border-primary",
    secondary: "min-h-11 rounded-sm border px-4 py-2 bg-paper text-accent-deep hover:bg-accent-soft border-line-strong",
    link: "min-h-6 rounded-sm text-accent-deep underline underline-offset-2",
  }[variant];
  return (
    <a
      href={href}
      onClick={(e) => {
        // Let modified clicks (new tab etc.) behave like normal links.
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(href);
      }}
      className={`inline-flex items-center justify-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${look} ${className}`}
    >
      {children}
    </a>
  );
}

/** Placeholder body for screens that are not built yet. */
export function ComingSoon({ children }: { children: ReactNode }) {
  return (
    <p className="rounded border border-line bg-accent-soft px-4 py-3 text-ink">
      <strong className="text-accent-deep">Coming soon.</strong> {children}
    </p>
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
