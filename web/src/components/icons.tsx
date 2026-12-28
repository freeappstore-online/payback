/** Tab bar icons: 24px line icons in currentColor, hidden from screen readers (the tab label names the screen). */
const icon = (path: React.ReactNode) => (
  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {path}
  </svg>
);

export const HomeIcon = () => icon(<path d="M3 10.5 12 3l9 7.5M5 9v11h5v-6h4v6h5V9" />);
export const PeopleIcon = () =>
  icon(
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c1.8.7 3 2.4 3.5 5.2" />
    </>,
  );
export const SettledIcon = () =>
  icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.7 2.7L16.5 9.5" />
    </>,
  );
export const SearchIcon = () =>
  icon(
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>,
  );

/** The arrow on a select box drawn by the app; the caller sets its size, place and colour. */
export const ChevronDownIcon = ({ className }: { className: string }) => (
  <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

/** A sub-screen's back button arrow. */
export const ChevronLeftIcon = () => icon(<path d="m15 5-7 7 7 7" />);

/** The top bar's Add IOU button. */
export const PlusIcon = () => icon(<path d="M12 5v14M5 12h14" />);
