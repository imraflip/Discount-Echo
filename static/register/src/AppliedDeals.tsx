import { useState } from 'react';
import { formatMoney, type Customer } from '../../../src/engine';
import type { PanelApply, RegisterApply, RegisterData } from '../../../src/shared/api';
import { Button, call, FailureBanner, Icon, type Failure } from '../../shared';
import { count } from './format';
import type { PageProps } from './parts';

const longDate = (iso: string): string => new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

function owedText(apply: PanelApply): string {
  const paid = apply.owed.filter((item) => item.amountCents > 0n).length;
  return paid > 0 ? `${formatMoney(apply.totalCents, apply.baseCurrency)} owed to ${paid} ${paid === 1 ? 'customer' : 'customers'}` : 'No money owed';
}

function Changes({ apply }: { apply: PanelApply }) {
  return (
    <ul>
      {apply.changes.map((change) => {
        const owed = apply.owed.find((item) => item.customerName === change.customerName);
        return (
          <li key={`${change.customerName} ${change.what} ${change.before}`}>
            {change.customerName}: {change.what.toLowerCase()} {change.before} to {change.after}
            {change.promises > 1 && ` (${change.promises} promises)`}
            {owed && `. ${owed.amountCents > 0n ? `${formatMoney(owed.amountCents, apply.baseCurrency)}, ` : ''}${owed.reasons.join(', ')}`}
          </li>
        );
      })}
      <li>{apply.addsCustomer ? `Adds customer ${apply.customerName} with a contract` : `Adds a contract to ${apply.customerName}`}: {apply.contract}</li>
    </ul>
  );
}

function Deal({ item, canChange, onData, onReload }: { item: RegisterApply; canChange: boolean } & Pick<PageProps, 'onData' | 'onReload'>) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const { apply, issueId, issueKey } = item;
  const { state } = apply;
  const action = state === 'waiting' || state === 'applying' ? 'apply' : 'undo';
  const label = action === 'apply' ? 'Apply to register' : 'Undo apply';
  const blocked = action === 'apply' ? apply.applyRefusal : apply.undoRefusal;

  async function run() {
    setBusy(true);
    setFailure(null);
    const result = action === 'apply'
      ? await call('applyRegisterDeal', { issueId, fingerprint: item.fingerprint })
      : await call('undoRegisterApply', { issueId });
    setBusy(false);
    if (!result.ok) return setFailure(result);
    setAsking(false);
    onData(result.data);
  }

  return (
    <article className="de-card" aria-label={`${issueKey} ${item.summary}`}>
      <h3>{issueKey} {item.summary}</h3>
      {state === 'applied' && (
        <p><span className="de-badge de-tone-success"><Icon name="tick" size={12} /> Applied</span> Applied by {apply.appliedBy} on {longDate(apply.appliedAt!)}</p>
      )}
      {(state === 'applying' || state === 'undoing') && (
        <p>{state === 'applying' ? 'Applying this deal' : 'Undoing this apply'} stopped before it was finished. Choose {label} to finish it.</p>
      )}
      <p>{owedText(apply)}</p>
      {state === 'waiting' ? (
        <>
          <p>Applying will change:</p>
          <Changes apply={apply} />
        </>
      ) : (
        <details>
          <summary>What changed in the register</summary>
          <Changes apply={apply} />
        </details>
      )}
      {failure && (
        <FailureBanner failure={failure}
          action={(failure.code === 'CONFLICT' || failure.code === 'STALE') && <Button onClick={() => { setFailure(null); setAsking(false); void onReload(); }}>Reload</Button>} />
      )}
      {canChange && (asking ? (
        <div role="group" aria-label={action === 'apply' ? 'Confirm apply' : 'Confirm undo'}>
          <p>
            {action === 'apply'
              ? 'Apply this deal? Later deals will be checked against the new prices, and other open acknowledgements go out of date.'
              : `Undo this apply? Every price and term goes back to what it was${apply.addsCustomer ? `, and ${apply.customerName} leaves the register` : ', and the added contract is removed'}.`}
          </p>
          <div className="de-actions">
            <Button look="primary" busy={busy} onClick={run}>{label}</Button>
            <Button look="subtle" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="de-actions">
            <Button look={action === 'apply' && !blocked ? 'primary' : 'default'} disabled={blocked !== null} onClick={() => setAsking(true)}>{label}</Button>
          </div>
          {blocked && <p className="de-subtle">{blocked}</p>}
        </>
      ))}
    </article>
  );
}

/** Shown above the customer list, and only when there is an approved deal to talk about. */
export function AppliedDeals({ data, onData, onReload }: PageProps) {
  const waiting = data.applies.filter((item) => item.apply.state === 'waiting');
  const applied = data.applies.filter((item) => item.apply.state !== 'waiting');
  const list = (title: string, items: RegisterApply[]) => items.length > 0 && (
    <section aria-label={title}>
      <h2>{title}</h2>
      {items.map((item, index) => (
        <Deal
          key={`${item.issueId} ${item.apply.state}`}
          item={item}
          // Only the latest apply can be undone, so older ones have no button.
          canChange={data.permissions.canAdminister && (item.apply.state === 'waiting' || index === 0)}
          onData={onData}
          onReload={onReload}
        />
      ))}
    </section>
  );
  return (
    <>
      {list(`Approved deals waiting to apply (${waiting.length})`, waiting)}
      {list('Applied deals', applied)}
    </>
  );
}

/** What this customer was owed by each deal applied since. */
export function OwedFromApproved({ data, customer }: { data: RegisterData; customer: Customer }) {
  const rows = data.applies.flatMap((item) => {
    const owed = item.apply.state === 'waiting' ? undefined : item.apply.owed.find((o) => o.customerId === customer.id);
    return owed ? [{ item, owed }] : [];
  });
  if (rows.length === 0) return null;
  const matched = customer.contracts.flatMap((c) => c.promises).flatMap((p) => (p.matched ? [{ ...p.matched, termKey: p.termKey }] : []));
  return (
    <section aria-label="Owed from approved deals">
      <h2>Owed from approved deals</h2>
      {rows.map(({ item, owed }) => (
        <div key={item.issueId} className="de-card">
          <p>
            <strong>{item.issueKey}</strong> {owed.amountCents > 0n && formatMoney(owed.amountCents, item.apply.baseCurrency)}{' '}
            {owed.reasons.join(', ')}, {longDate(item.apply.appliedAt!)}
          </p>
          {matched.filter((m) => m.issueKey === item.issueKey).map((m, index) => (
            <p key={index} className="de-subtle">
              Promise: Matched to {m.priceCents !== null ? formatMoney(m.priceCents, item.apply.baseCurrency) : count(m.termValue!, m.termKey === 'payment_days' ? 'payment day' : 'free month')} by {m.issueKey} on {longDate(m.on)}
            </p>
          ))}
        </div>
      ))}
    </section>
  );
}
