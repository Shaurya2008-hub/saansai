import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SaansAI \u2014 Urban Air Quality Assistant",
  description:
    "Real-time National AQI dashboard for Indian cities, powered by CPCB ground stations via OpenAQ v3.",
};

/**
 * Root layout: applies the Inter typeface, global styles, and page metadata
 * to every route in the application.
 *
 * @param children - Page or nested layout content
 * @returns Root HTML document shell
 */
export default function RootLayout({ children }: { children: ReactNode }): ReactNode {
  return (
    <html lang="en">
      <body className={inter.className}>{children}</body>
    </html>
  );
}
