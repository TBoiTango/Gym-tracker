// Last resort when the root layout itself fails: no app styles are guaranteed here.
"use client";
import "./globals.css";
import ErrorScreen from "@/components/shell/ErrorScreen";

export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-gray-950 text-white">
        <ErrorScreen {...props} />
      </body>
    </html>
  );
}
