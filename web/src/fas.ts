import { initApp } from "@freeappstore/sdk";

/** The app's one SDK instance, shared by Shell, Profile, sign-in and push reminders. */
export const fas = initApp({ appId: "payback" });
