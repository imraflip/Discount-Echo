import { useState } from 'react';
import { formatMoney, formatPercent, type Evaluation } from '../../../src/engine';
import type { PanelData } from '../../../src/shared/api';
import { Button, call, FailureBanner, Icon, StateBadge, type Failure } from '../../shared';

export function LowestSafePriceCard({ evaluation, currency, canUse, onUse }: { evaluation: Evaluation; currency: string; canUse: boolean; onUse: (discountBp: bigint) => void }) {
  const safe = evaluation.lowestSafePrice;
  if (!safe) {
    return (
      <section className="de-card">
        <h3>Lowest safe price</h3>
        <p>No best-price promise covers this deal, so there is no lowest safe price.</p>
      </section>
    );
  }
  const { discountBp } = safe;
  return (
    <section className="de-card">
      <h3>Lowest safe price</h3>
      <p>
        <span className="de-money">{formatMoney(safe.priceCents, currency)}</span> per seat
        {discountBp !== null && `, a ${formatPercent(discountBp)} discount`}
      </p>
      {safe.met ? (
        <p className="calm"><Icon name="tick" /> This deal is already at or above it.</p>
      ) : discountBp === null ? (
        <p className="de-subtle">Even the list price is below it at these terms. Offer fewer free months or raise the list price.</p>
      ) : (
        <>
          <p className="de-subtle">No best-price promise fires at this price.</p>
          {canUse && <div><Button onClick={() => onUse(discountBp)}>Use lowest safe price</Button></div>}
        </>
      )}
    </section>
  );
}

export function NearMisses({ evaluation }: { evaluation: Evaluation }) {
  const misses = evaluation.nearMisses;
  return (
    <details className="de-card near" open>
      <summary><h3>Near misses ({misses.length})</h3></summary>
      {misses.length === 0 ? (
        <p className="de-subtle">Every promise in the register fires at these terms, or there are no promises yet.</p>
      ) : (
        <ul>
          {misses.map((miss) => (
            <li key={miss.promiseId}>
              <Icon name="dash" />
              <span><strong>{miss.customerName}</strong> <span className="de-subtle">{miss.reason}</span></span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

const REMEDIES = { forward: 'Forward price match', rebate: 'Rebate' };

interface ApprovalProps {
  data: PanelData;
  /** What the saved terms owe, not the terms being tried. */
  saved: Evaluation;
  unsaved: boolean;
  onDone: (data: PanelData) => void;
  onReload: () => void;
}

export function ApprovalCard({ data, saved, unsaved, onDone, onReload }: ApprovalProps) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const { approval, baseCurrency, permissions } = data;
  const total = formatMoney(saved.totalCents, baseCurrency);
  const waiting = approval.state === 'needs_acknowledgement' || approval.state === 'out_of_date';
  const on = approval.acknowledgedAt
    ? new Date(approval.acknowledgedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';
  const blocked = !permissions.isFinanceApprover
    ? 'Only a finance approver can acknowledge this cost.'
    : unsaved
      ? 'Save terms first, so the cost you acknowledge is the one on this ticket.'
      : null;

  async function acknowledge() {
    setBusy(true);
    setFailure(null);
    const result = await call('acknowledge', { fingerprint: data.deal!.fingerprint });
    setBusy(false);
    if (result.ok) {
      setAsking(false);
      onDone(result.data);
    } else {
      setFailure(result);
    }
  }

  return (
    <section className="de-card" aria-label="Approval check">
      <h3>Approval check</h3>
      {approval.state === 'nothing_owed' && (
        <>
          <div><StateBadge state="nothing_owed" /></div>
          <p>This ticket would pass the move to Approved.</p>
        </>
      )}
      {approval.state === 'acknowledged' && (
        <>
          <div><StateBadge state="acknowledged" /></div>
          <p>{approval.acknowledgedBy ?? 'A finance approver'} acknowledged {saved.lines.length > 0 ? total : 'the obligations'} on {on}. The decision note is in the comments.</p>
          <p>This ticket would pass the move to Approved.</p>
        </>
      )}
      {approval.state === 'wrong_rate' && <p>{approval.refusal}</p>}
      {waiting && (
        <>
          <div className="de-actions">
            <StateBadge state={approval.state === 'out_of_date' ? 'out_of_date' : saved.lines.length > 0 ? 'owed' : 'obligation'} />
            <span>{approval.state === 'out_of_date' ? 'Would refuse' : 'Needs acknowledgement, would refuse'}</span>
          </div>
          <p>{approval.refusal}</p>
        </>
      )}
      {unsaved && <p className="de-subtle">This is for the saved terms, not the changes above.</p>}
      {waiting && asking && !blocked && (
        <div className="confirm" role="group" aria-label="Confirm acknowledgement">
          <h3>{saved.lines.length > 0 ? `Acknowledge ${total} owed to ${saved.lines.length} ${saved.lines.length === 1 ? 'customer' : 'customers'}?` : 'Acknowledge these obligations?'}</h3>
          <ul className="sum">
            {saved.lines.map((line) => (
              <li key={line.customerId} className="confirm-row">
                <span>{line.customerName}<small>{[...new Set(line.promises.filter((p) => p.counted).map((p) => REMEDIES[p.remedy]))].join(' and ')}</small></span>
                <span className="de-money">{formatMoney(line.amountCents, baseCurrency)}</span>
              </li>
            ))}
            {saved.obligations.map((item) => (
              <li key={item.promiseId} className="confirm-row">
                <span>{item.customerName}<small>Obligation</small></span>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
          <p className="de-subtle">A decision note will be added to this ticket.</p>
        </div>
      )}
      {failure && (
        <FailureBanner
          failure={failure}
          action={(failure.code === 'CONFLICT' || failure.code === 'STALE') && <Button onClick={() => { setFailure(null); setAsking(false); onReload(); }}>Reload</Button>}
        />
      )}
      {waiting && (
        <div className="de-actions">
          {asking && !blocked ? (
            <>
              <Button look="primary" busy={busy} onClick={acknowledge}>Acknowledge cost</Button>
              <Button look="subtle" disabled={busy} onClick={() => setAsking(false)}>Cancel</Button>
            </>
          ) : (
            <Button look={blocked ? 'default' : 'primary'} disabled={blocked !== null} aria-describedby="acknowledge-reason" onClick={() => setAsking(true)}>Acknowledge cost</Button>
          )}
          {blocked && <span id="acknowledge-reason" className="de-subtle">{blocked}</span>}
        </div>
      )}
    </section>
  );
}
