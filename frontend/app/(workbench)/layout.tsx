import "./workbench.css";
import type { ReactNode } from "react";
import { AppShell } from "../../components/shell/AppShell";

export default function WorkbenchLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
