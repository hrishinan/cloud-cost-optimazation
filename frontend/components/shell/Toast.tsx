'use client';

import { useWorkbench } from "../../state/WorkbenchContext";
import { Icon } from "../icons";

export function Toast() {
  const { toast } = useWorkbench();
  return (
    <div aria-live="polite" role="status">
      {toast ? (
        <div className="wb-toast">
          <Icon name="check-circle" />
          <span>{toast}</span>
        </div>
      ) : null}
    </div>
  );
}
