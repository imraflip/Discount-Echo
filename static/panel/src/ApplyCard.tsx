import { useState } from 'react';
import { formatMoney } from '../../../src/engine';
import type { PanelApply, PanelData } from '../../../src/shared/api';
import { Button, call, FailureBanner, Icon, type Failure } from '../../shared';

interface ApplyProps {
  apply: PanelApply;
  fingerprint: string;
  canAdminister: boolean;
  unsaved: boolean;
  onDone: (data: PanelData) => void;
  onReload: () => void;
}

function Owed({ apply }: { apply: PanelApply }) {
  if (apply.owed.length === 0) return null;
  return (
    <ul className="sum">
      {apply.owed.map((item) => (
        <li key={item.customerId} className="confirm-row">
          <span>{item.customerName}<small>{item.reasons.join(', ')}</small></span>
          {item.amountCents > 0n && <span className="de-money">{formatMoney(item.amountCents, apply.baseCurrency)}</span>}
        </li>
      ))}
    </ul>
  );
}

function Changes({ apply }: { apply: PanelApply }) {
  return (
    <ul className="sum">
      {apply.changes.map((change) => (
        <li key={`${change.customerName} ${change.what} ${change.before}`} className="confirm-row">
          <span>{change.customerName}<small>{change.what}{change.promises > 1 && `, ${change.promises} promises`}</small></span>
          <span className="de-money">{change.before} to {change.after}</span>
        </li>
      ))}
      <li className="confirm-row">
        <span>{apply.customerName}<small>{apply.addsCustomer ? 'New customer with a contract' : 'New contract'}</small></span>
        <span>{apply.contract}</span>
      </li>
    </ul>
  );
}

export function ApplyCard({ apply, fingerprint, canAdminister, unsaved, onDone, onReload }: ApplyProps) {
  const [asking, setAsking] = useState<'apply' | 'undo' | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const { state } = apply;
  const total = formatMoney(apply.totalCents, apply.baseCurrency);
  const paid = apply.owed.filter((item) => item.amountCents > 0n).length;
  const on = apply.appliedAt
    ? new Date(apply.appliedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const applyBlocked = apply.applyRefusal ?? (unsaved && state === 'waiting' ? 'Save terms or put them back first, so the deal you apply is the one on this ticket.' : null);

  async function run(action: 'apply' | 'undo') {
    setBusy(true);
    setFailure(null);
    const result = action === 'apply' ? await call('applyDeal', { fingerprint }) : await call('undoApply', {});
    setBusy(false);
    if (result.ok) {
      setAsking(null);
      onDone(result.data);
    } else {
      setFailure(result);
    }
  }

  function reload() {
    setFailure(null);
    setAsking(null);
    onReload();
  }

  const confirm = asking && (
    <div className="confirm" role="group" aria-label={asking === 'apply' ? 'Confirm apply' : 'Confirm undo'}>
      <h3>{asking === 'apply' ? 'Apply this deal to the register?' : 'Undo this apply?'}</h3>
      <p className="de-subtle">
        {asking === 'apply'
          ? 'Later deals will be checked against the new prices. Other open acknowledgements go out of date.'
          : `Every price and term goes back to what it was${apply.addsCustomer ? `, and ${apply.customerName} leaves the register` : ', and the added contract is removed'}.`}
      </p>
      <div className="de-actions">
        <Button look="primary" busy={busy} onClick={() => run(asking)}>{asking === 'apply' ? 'Apply to register' : 'Undo apply'}</Button>
        <Button look="subtle" disabled={busy} onClick={() => setAsking(null)}>Cancel</Button>
      </div>
    </div>
  );

  return (
    <section className="de-card" aria-label="Register">
      <h3>{state === 'waiting' ? 'Ready to apply to the register' : 'Applied to the register'}</h3>
      {state === 'waiting' ? (
        <p>Applying will change:</p>
      ) : state === 'applied' ? (
        <>
          <div><span className="de-badge de-tone-success"><Icon name="tick" size={12} /> Applied</span></div>
          <p>{apply.appliedBy} applied this deal on {on}. {paid > 0 ? `${total} was owed to ${paid} ${paid === 1 ? 'customer' : 'customers'}.` : 'No money was owed.'}</p>
          <Owed apply={apply} />
        </>
      ) : (
        <p>
          {state === 'applying' ? 'Applying this deal stopped before it was finished.' : 'Undoing this apply stopped before it was finished.'}{' '}
          {canAdminister ? `Choose ${state === 'applying' ? 'Apply to register' : 'Undo apply'} to finish it.` : 'Ask a project admin to finish it.'}
        </p>
      )}
      {state !== 'undoing' && (state === 'waiting' ? <Changes apply={apply} /> : (
        <details>
          <summary>What changed in the register</summary>
          <Changes apply={apply} />
        </details>
      ))}
      {failure && <FailureBanner failure={failure} action={(failure.code === 'CONFLICT' || failure.code === 'STALE') && <Button onClick={reload}>Reload</Button>} />}
      {canAdminister && (confirm || (
        <>
          <div className="de-actions">
            {(state === 'waiting' || state === 'applying') && (
              <Button look={applyBlocked ? 'default' : 'primary'} disabled={applyBlocked !== null} onClick={() => setAsking('apply')}>Apply to register</Button>
            )}
            {state !== 'waiting' && <Button disabled={apply.undoRefusal !== null} onClick={() => setAsking('undo')}>Undo apply</Button>}
          </div>
          {state === 'waiting' && applyBlocked && <p className="de-subtle">{applyBlocked}</p>}
          {state !== 'waiting' && apply.undoRefusal && <p className="de-subtle">{apply.undoRefusal}</p>}
        </>
      ))}
    </section>
  );
}
