'use client';

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useWorkbench } from "../state/WorkbenchContext";

// Decision D-UI-2: go to /investigate when at least one scan exists in this session, otherwise to
// /accounts. Sessions live in memory, so a fresh load always lands on /accounts. `replace` keeps
// "/" out of the history, so the Back button does not bounce through it.
export default function Home() {
  const router = useRouter();
  const { connected } = useWorkbench();

  useEffect(() => {
    router.replace(connected ? "/investigate" : "/accounts");
  }, [connected, router]);

  return <p className="redirect-note" role="status">Opening the workbench…</p>;
}
