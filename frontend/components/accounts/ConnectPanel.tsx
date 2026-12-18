'use client';

import { useState } from "react";
import { PROVIDERS, isAvailable } from "../../lib/providers";
import type { Provider } from "../../lib/types";
import { useWorkbench } from "../../state/WorkbenchContext";
import { Panel } from "../ui/primitives";
import { AwsForm } from "./AwsForm";
import { GcpForm } from "./GcpForm";

// Provider choice (native radio buttons, so arrow keys and Tab work) plus the matching form.
// Only available providers are offered.
export function ConnectPanel() {
  const { scanning } = useWorkbench();
  const [provider, setProvider] = useState<Provider>("AWS");
  const options = PROVIDERS.filter((item) => isAvailable(item.id));

  return (
    <Panel>
      <div className="wb-panel-head">Connect an account</div>
      <div className="wb-panel-body">
        <fieldset className="wb-provider-pick" disabled={scanning}>
          <legend className="wb-sr-only">Cloud provider</legend>
          {options.map((item) => (
            <label key={item.id} className="wb-provider-option">
              <input type="radio" name="provider" value={item.id} checked={provider === item.id} onChange={() => setProvider(item.id)} />
              <span>{item.logo} <small>{item.name}</small></span>
            </label>
          ))}
        </fieldset>
        {provider === "AWS" ? <AwsForm /> : <GcpForm />}
      </div>
    </Panel>
  );
}
