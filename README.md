# PayBack

PayBack keeps track of money you lend and borrow. Record who owes whom, set a different repayment amount or split it into instalments with interest, mark payments as they come in, and see at a glance who is overdue. It works without an account, and your data stays on your device.

Live: https://payback.freeappstore.online

## Features

- Navigation: the top bar holds the **Home**, **People** and **Settled** tabs on the left (icons on phones, icon and name on desktop, the current one on a soft accent tile) and the **Settings** gear on the right. There is no bottom tab bar. Screens below a tab (a person, an IOU, Add IOU, editing) show a back button and the screen's title instead.
- Add an IOU: who, how much, the date, what it was for, and an optional longer note.
- How it's paid back: the same amount, a different amount, or by instalments (monthly, with or without interest) with a payment schedule and preview.
- Reminder dates with a time, shown as "Overdue" or "Due soon" badges.
- Home: your net balance (with what you're owed and what you owe), an **Add IOU** button, and **Needs attention**: the people with something overdue or due in the next 7 days, most urgent first. Home never scrolls: it lists as many people as fit, and **See all** opens the rest on the People tab. On first use, Home shows a welcome screen instead.
- People tab: everyone with something still open, sorted by most owed, name or most urgent, with search (always shown with more than 6 people, otherwise from the search button in the top bar).
- Settled tab: everyone with nothing left to pay, most recently settled first.
- Person page: one net balance, "Settle all", and recent paid IOUs.
- Add to calendar (.ics file or Google Calendar).
- Optional phone reminders (push notifications).
- Light and dark themes, text sizes up to Huge, and keyboard and screen reader support.
- Works offline once loaded, and can be installed to the Home Screen.

## How data is stored

- People and IOUs are saved on your device only, in the browser's IndexedDB. A few small preferences (such as the people sort order) are kept in localStorage.
- Nothing is sent to a server, and no account is needed.
- Phone reminders are the one exception, and they're optional. They need a free FreeAppStore sign-in (GitHub or Google). FreeAppStore then stores only an opaque id and a time for each of your next 20 due dates, never names, notes or amounts. The notification just says "You have a payment due". Turning reminders off in Settings deletes them.
- The calendar buttons send event details to your calendar app, or open Google Calendar, only when you tap them.
- Clearing your browser's site data deletes everything, so keep a backup.

## Backup and restore

In **Settings**:

- **Export backup** saves a file with all your people and IOUs.
- **Import backup** shows what's in a file before anything changes, then lets you merge it into your data or replace your data with it. Backups from older versions of PayBack still import.
- **Clear all data** deletes everything on this device.

## Run locally

Needs Node 22 or later and pnpm.

```sh
pnpm install
pnpm dev
```

Then open http://localhost:5173.

## Test

```sh
pnpm typecheck      # TypeScript
pnpm test           # unit tests (Vitest)
pnpm build          # production build
fas check           # FreeAppStore compliance checks
fas screencheck     # fits without scrolling on phone and tablet sizes
```

`fas screencheck` needs Playwright: `pnpm add -D playwright && npx playwright install chromium`.

## Publish changes

Pushing to `main` deploys automatically through GitHub Actions. The new version is live in about two minutes.

```sh
git push upstream main
```

## License

MIT. See [LICENSE](LICENSE).
