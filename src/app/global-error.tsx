"use client";

import "./globals.css";
import ErrorPage from "./error";

/** Only when the frame around every page fails, so it brings its own html and body. */
export default function GlobalError() {
  return (
    <html lang="he" dir="rtl">
      <body>
        <ErrorPage />
      </body>
    </html>
  );
}
