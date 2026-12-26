import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SupportNotice } from "@/components/SupportNotice";

export const metadata: Metadata = {
  title: { default: "אפליקציה למורי נהיגה", template: "%s | מורי נהיגה" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  description: "ניהול הכנסות והוצאות למורי נהיגה, וחבילה מסודרת לרואה החשבון",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl">
      <body>
        <SupportNotice />
        {children}
      </body>
    </html>
  );
}
