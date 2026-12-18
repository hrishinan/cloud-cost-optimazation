'use client';

import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useWorkbench } from "../../state/WorkbenchContext";
import { AWS_COST_NOTE, CredentialNotice, FormStatus, GUIDANCE, ScanButton } from "./ScanFormParts";

// Credentials live only in this component's state. The secret access key and the session token are
// cleared in `finally` after every attempt, success or failure. They are passed to `runScan` and are
// never put in context, a ScanSession, a URL, a log or browser storage.
export function AwsForm() {
  const { scanning, runScan } = useWorkbench();
  const keyId = useId();
  const secretId = useId();
  const tokenId = useId();
  const regionId = useId();
  const tokenHintId = useId();

  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [sessionToken, setSessionToken] = useState("");
  const [region, setRegion] = useState("ap-south-1");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const submitting = useRef(false);

  const needsToken = accessKeyId.trim().startsWith("ASIA") && !sessionToken.trim();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || scanning) return;
    submitting.current = true;
    setError("");
    setWarnings([]);
    setDone(false);
    try {
      const result = await runScan({ provider: "AWS", accessKeyId, secretAccessKey, sessionToken, region });
      if (result.ok) {
        setDone(true);
        setWarnings(result.warnings);
      } else {
        setError(result.message);
      }
    } finally {
      setSecretAccessKey("");
      setSessionToken("");
      submitting.current = false;
    }
  }

  return (
    <form className="wb-form" onSubmit={onSubmit} aria-label="Connect an AWS account">
      <div className="wb-field">
        <label htmlFor={keyId}>Access key ID</label>
        <input id={keyId} className="wb-input" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={accessKeyId} onChange={(event) => setAccessKeyId(event.target.value)} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={secretId}>Secret access key</label>
        <input id={secretId} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          value={secretAccessKey} onChange={(event) => setSecretAccessKey(event.target.value)} disabled={scanning} required />
      </div>
      <div className="wb-field">
        <label htmlFor={tokenId}>Session token (optional)</label>
        <input id={tokenId} className="wb-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
          aria-describedby={tokenHintId} value={sessionToken} onChange={(event) => setSessionToken(event.target.value)} disabled={scanning} />
        <span id={tokenHintId} className={needsToken ? "wb-hint wb-hint-warn" : "wb-hint"}>
          {needsToken
            ? "This access key ID starts with ASIA, which means temporary credentials. AWS also needs the matching session token."
            : "Needed only for temporary credentials (access key IDs starting with ASIA)."}
        </span>
      </div>
      <div className="wb-field">
        <label htmlFor={regionId}>Region</label>
        <input id={regionId} className="wb-input" type="text" autoComplete="off" spellCheck={false}
          value={region} onChange={(event) => setRegion(event.target.value)} disabled={scanning} required />
        <span className="wb-hint">Resource checks run in this region. Cost data covers the whole account.</span>
      </div>

      <CredentialNotice />
      <p className="wb-note">{GUIDANCE}</p>
      <div className="wb-form-actions">
        <ScanButton busy={scanning}>Scan AWS account</ScanButton>
        <span className="wb-note">{AWS_COST_NOTE}</span>
      </div>
      <FormStatus error={error} done={done} warnings={warnings} />
    </form>
  );
}
