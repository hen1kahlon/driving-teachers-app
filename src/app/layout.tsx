import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SupportNotice } from "@/components/SupportNotice";

export const metadata: Metadata = {
  title: "אפליקציה למורי נהיגה",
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
