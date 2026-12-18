import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { WorkbenchProvider } from "../state/WorkbenchContext";

// Self-hosted at build time by next/font. The CSS variables are consumed by --wb-font-sans and
// --wb-font-mono in app/(workbench)/workbench.css. Weights match what the mockup uses.
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CloudIntel Workbench",
  description: "Cloud infrastructure analysis and cost optimisation workbench.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body><WorkbenchProvider>{children}</WorkbenchProvider></body>
    </html>
  );
}
