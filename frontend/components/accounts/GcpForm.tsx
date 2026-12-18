'use client';

import { useId, useRef, useState } from "react";
import type { IncompleteChecks } from "../../lib/scan";
import type { FormEvent } from "react";
import { useWorkbench } from "../../state/WorkbenchContext";
import { CredentialNotice, FormStatus, GUIDANCE, ScanButton } from "./ScanFormParts";

// A service account key is always required. There is no option to use the server's own identity.
// The key is held only in this component's state, in a password field (which also hides it on
// screen; pasted line breaks are dropped, which keeps the JSON valid). It is cleared in `finally`
// after every attempt, success or failure.
export function GcpForm() {
  const { scanning, runScan } = useWorkbench();
  const projectId = useId();
  const tableId = useId();
  const keyId = useId();
  const keyHintId = useId();

  const [project, setProject] = useState("");
  const [billingTable, setBillingTable] = useState("");
  const [serviceAccountJson, setServiceAccountJson] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [incomplete, setIncomplete] = useState<IncompleteChecks | null>(null);
  const submitting = useRef(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || scanning) return;
    submitting.current = true;
    setError("");
    setWarnings([]);
    setIncomplete(null);
    setDone(false);
    try {
      const result = await runScan({ provider: "GCP", projectId: project, billingTable, serviceAccountJson });
      if (result.ok) {
        setDone(true);
        setWarnings(result.warnings);
        setIncomplete(result.incomplete);
      } else {
        setError(result.message);
      }
    } finally {
      setServiceAccountJson("");
      submitting.current = false;
    }
  }

  return (
    <form className="wb-form" onSubmit={onSubmit} aria-label="Connect a GCP project">
      <div className="wb-field">
        <label htmlFor={projectId}>Project ID</label>
        <input id={projectId} className="wb-input" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={project} onChange={(event) => setProject(event.target.value)} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={tableId}>Billing export table (optional)</label>
        <input id={tableId} className="wb-input" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false}
          placeholder="billing-project.dataset.table" value={billingTable} onChange={(event) => setBillingTable(event.target.value)} disabled={scanning} />
        <span className="wb-hint">Needed for cost data. Without it the resource scan still runs and cost data is reported as unavailable.</span>
      </div>
      <div className="wb-field">
        <label htmlFor={keyId}>Service account JSON key</label>
        <input id={keyId} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-describedby={keyHintId} value={serviceAccountJson} onChange={(event) => setServiceAccountJson(event.target.value)} disabled={scanning} required />
        <span id={keyHintId} className="wb-hint">Required. Paste the complete key file. The field is cleared after every scan.</span>
      </div>

      <CredentialNotice />
      <p className="wb-note">{GUIDANCE}</p>
      <div className="wb-form-actions">
        <ScanButton busy={scanning}>Scan GCP project</ScanButton>
      </div>
      <FormStatus error={error} done={done} warnings={warnings} incomplete={incomplete} />
    </form>
  );
}
