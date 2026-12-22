import { useState } from 'react';
import { call, type Failure } from './call';
import { Button, Checkbox, FailureBanner } from './ui';

/** The button, its confirm step and any failure. onDone gets the key of the new demo ticket. */
export function SetUpDemoBook({ onDone, primary = false }: { onDone: (issueKey: string) => void; primary?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [addMe, setAddMe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  async function setUp() {
    setBusy(true);
    setFailure(null);
    const result = await call('setUpDemoBook', { addMeAsApprover: addMe });
    setBusy(false);
    if (result.ok) onDone(result.data.issueKey);
    else setFailure(result);
  }

  if (!asking) {
    return <Button look={primary ? 'primary' : 'default'} onClick={() => setAsking(true)}>Set up the demo book</Button>;
  }
  return (
    <section className="de-card" aria-label="Set up the demo book">
      <h3>Set up the demo book?</h3>
      <p>This adds twelve made-up customers and one demo deal ticket, Renewal: Halden Freight, to this project.</p>
      <Checkbox label="Add me as a finance approver" checked={addMe} onChange={setAddMe} disabled={busy} />
      {failure && <FailureBanner failure={failure} />}
      <div className="de-actions">
        <Button look="primary" busy={busy} onClick={setUp} autoFocus>Set up the demo book</Button>
        <Button look="subtle" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    </section>
  );
}
