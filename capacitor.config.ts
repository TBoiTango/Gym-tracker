// iPhone app shell (Capacitor). The app is a native wrapper around the live
// website, so web releases reach the app without an App Store update. Native
// code is only the Apple Health bridge (@capgo/capacitor-health).
//
// CAP_SERVER_URL lets a test build point at a preview deployment instead.
import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAP_SERVER_URL ?? "https://theworkout-buddy.vercel.app";

const config: CapacitorConfig = {
  appId: "com.tboitango.workoutbuddy",
  appName: "Workout Buddy",
  webDir: "native-shell",
  backgroundColor: "#030712",
  server: {
    url: serverUrl,
    cleartext: false,
    errorPath: "index.html",
  },
  ios: {
    contentInset: "automatic",
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
