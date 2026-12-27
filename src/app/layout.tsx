import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { BottomBar } from "@/components/BottomBar";
import { SupportNotice } from "@/components/SupportNotice";

const heebo = localFont({ src: "./fonts/Heebo-wght.ttf", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "אפליקציה למורי נהיגה", template: "%s | מורי נהיגה" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
  description: "ניהול הכנסות והוצאות למורי נהיגה, וחבילה מסודרת לרואה החשבון",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f6e56",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl" className={heebo.className}>
      <body>
        <SupportNotice />
        {children}
        <BottomBar />
      </body>
    </html>
  );
}
