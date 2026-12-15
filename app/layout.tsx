import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { THEME_COOKIE, parseTheme } from "@/lib/preferences";

const inter = Inter({ subsets: ["latin"] });

export const viewport: Viewport = {
  themeColor: "#0a0b0d",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  title: "Workout Buddy",
  description: "Plan, train, track and analyse endurance and strength training",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Workout Buddy",
  },
  icons: {
    icon: "/icons/icon.svg",
    apple: "/icons/icon.svg",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Theme comes from a cookie (set in Settings) so the first paint is already correct.
  const theme = parseTheme(cookies().get(THEME_COOKIE)?.value);
  return (
    <html lang="en" className={theme}>
      <head>
        {/* iOS PWA: hide browser chrome when launched from home screen */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Workout Buddy" />
        <link rel="apple-touch-icon" href="/icons/icon.svg" />
        {/* Service worker registration with build-id cache busting */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', function() {
                  var buildId = document.body.dataset.buildId || 'dev';
                  navigator.serviceWorker.register('/sw.js?v=' + buildId)
                    .then(function(reg) {
                      // Listen for the SW telling us a new version is active
                      navigator.serviceWorker.addEventListener('message', function(event) {
                        if (event.data && event.data.type === 'APP_UPDATED') {
                          // Show a subtle update toast
                          var toast = document.createElement('div');
                          toast.textContent = '✓ App updated';
                          toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1e2125;color:#d1fae5;padding:10px 20px;border-radius:999px;font-size:13px;font-weight:600;z-index:9999;box-shadow:0 4px 12px rgba(0,0,0,.4);border:1px solid #065f46;';
                          document.body.appendChild(toast);
                          setTimeout(function() { toast.remove(); }, 3500);
                        }
                      });
                    });
                });
              }
            `,
          }}
        />
      </head>
      <body className={inter.className} data-build-id={process.env.NEXT_PUBLIC_BUILD_ID ?? "dev"}>{children}</body>
    </html>
  );
}
