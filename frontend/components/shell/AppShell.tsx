'use client';

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Header } from "./Header";
import { ResourceDrawer } from "./ResourceDrawer";
import { Sidebar } from "./Sidebar";
import { Toast } from "./Toast";

export function AppShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const pathname = usePathname();

  // Close the mobile navigation after any route change.
  useEffect(() => { setNavOpen(false); }, [pathname]);

  return (
    <div className="wb-app">
      <a className="wb-skip" href="#wb-main">Skip to content</a>
      <Header navOpen={navOpen} onToggleNav={() => setNavOpen((open) => !open)} />
      <div className="wb-body">
        <Sidebar open={navOpen} />
        {navOpen ? <div className="wb-nav-backdrop" onClick={() => setNavOpen(false)} /> : null}
        <main id="wb-main" className="wb-main" tabIndex={-1}>
          <div className="wb-view">{children}</div>
        </main>
      </div>
      <ResourceDrawer />
      <Toast />
    </div>
  );
}
