/**
 * The push handler, built to /push-sw.js and loaded by the SDK's generated
 * service worker (see vite.config.ts). Pushes carry no payload, so this text is
 * all a notification ever says: no names or amounts, as it can show on a lock
 * screen. Tapping it opens PayBack's Home, where Due soon lists what's due.
 */
import { registerFasPushHandler } from "@freeappstore/sdk/push-sw";

registerFasPushHandler({
  title: "PayBack",
  body: "You have a payment due.",
  icon: "/pwa-192x192.png",
  tag: "payback-due",
  onClick: () => "/",
});
