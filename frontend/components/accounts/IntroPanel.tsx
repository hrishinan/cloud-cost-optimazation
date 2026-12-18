import { READ_ONLY_WORDING } from "../../lib/copy";
import { Icon } from "../icons";
import { Badge, Panel } from "../ui/primitives";

// Shown on the Accounts page while the session has no scans (decision D-UI-5). It states only what
// the backend does today (see routes.py checks) and makes no claim about permissions.
export function IntroPanel() {
  return (
    <Panel>
      <div className="wb-panel-head">Connect a cloud account</div>
      <div className="wb-panel-body wb-intro">
        <p>
          CloudIntel Workbench reviews one AWS account or one GCP project at a time. A scan loads month-to-date
          spend from the provider&apos;s billing data and runs the resource checks listed below. Savings are not estimated yet.
        </p>
        <div className="wb-intro-grid">
          <div>
            <h2>AWS</h2>
            <p>Needs an access key ID, a secret access key, an optional session token and a region.</p>
            <ul>
              <li>Cost Explorer: month-to-date cost by service and by day.</li>
              <li>In the chosen region: running EC2 instances with low CPU, unattached EBS volumes, unassociated Elastic IPs and RDS instances.</li>
            </ul>
          </div>
          <div>
            <h2>GCP</h2>
            <p>Needs a project ID and a service account JSON key. A billing export table is optional.</p>
            <ul>
              <li>BigQuery billing export: month-to-date cost, only when a table is given.</li>
              <li>Running Compute Engine VMs in the project.</li>
            </ul>
          </div>
        </div>
        <p className="wb-note">
          Results stay in this browser tab and are lost on reload. Credentials are not kept after a scan, so a rescan needs them again.
        </p>
        <Badge tone="amber" title={READ_ONLY_WORDING}>
          <Icon name="shield-check" size={12} />
          {READ_ONLY_WORDING}
        </Badge>
      </div>
    </Panel>
  );
}
