import type { Metadata } from "next";
import "./globals.css";
import { WorkbenchProvider } from "../state/WorkbenchContext";

export const metadata: Metadata = {
  title: "Cloud Intelligence Workbench",
  description: "Read-only cloud infrastructure analysis and optimisation workbench.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><WorkbenchProvider>{children}</WorkbenchProvider></body>
    </html>
  );
}
