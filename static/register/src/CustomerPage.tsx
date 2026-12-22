import { useState } from 'react';
import { formatMoney, formatRate, type Contract, type Customer, type CustomerPromise } from '../../../src/engine';
import type { RegisterData, Result } from '../../../src/shared/api';
import { Banner, Button, call, type Failure } from '../../shared';
import { OwedFromApproved } from './AppliedDeals';
import { ContractForm } from './ContractForm';
import { CustomerForm } from './CustomerForm';
import { STATUS_LABELS, count, countPromises, formatDate, priceText, promiseLines, promiseTitle, signedText } from './format';
import { BackLink, ConfirmRemove, PageTitle, type PageProps } from './parts';
import { PromiseForm } from './PromiseForm';

type Editing =
  | { what: 'customer' }
  | { what: 'contract'; contractId: string | null }
  | { what: 'promise'; contractId: string; promiseId: string | null };

interface Removal {
  id: string;
  busy: boolean;
  failure: Failure | null;
}

interface Props extends PageProps {
  customer: Customer;
  onBack: () => void;
  onRead: (contractId: string) => void;
}

export function CustomerPage({ customer, onBack, onRead, ...page }: Props) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const { data, onData, onReload } = page;
  const canChange = data.permissions.canAdminister;

  const startEditing = (next: Editing) => { setEditing(next); setRemoval(null); setSaved(null); };
  const askRemove = (id: string) => { setRemoval({ id, busy: false, failure: null }); setSaved(null); };
  const stopEditing = (message: string | null) => { setEditing(null); setSaved(message); };

  async function remove(request: () => Promise<Result<RegisterData>>, done: () => void) {
    setRemoval((now) => now && { ...now, busy: true, failure: null });
    const result = await request();
    if (!result.ok) return setRemoval((now) => now && { ...now, busy: false, failure: result });
    done();
    setRemoval(null);
    onData(result.data);
  }
  const reloadRemoval = async () => {
    const ok = await onReload();
    if (ok) setRemoval(null);
    return ok;
  };
  const removalProps = (now: Removal) => ({ busy: now.busy, failure: now.failure, onReload: reloadRemoval, onCancel: () => setRemoval(null) });

  if (editing?.what === 'customer') {
    return <CustomerForm {...page} customer={customer} onSaved={() => stopEditing('Customer saved')} onCancel={() => stopEditing(null)} />;
  }
  if (editing) {
    const contract = customer.contracts.find((c) => c.id === editing.contractId) ?? null;
    if (editing.what === 'contract' && (contract || editing.contractId === null)) {
      return <ContractForm {...page} customer={customer} contract={contract} onDone={() => stopEditing(null)} />;
    }
    if (editing.what === 'promise' && contract) {
      const promise = contract.promises.find((p) => p.id === editing.promiseId) ?? null;
      if (promise || editing.promiseId === null) {
        return (
          <PromiseForm {...page} customer={customer} contract={contract} promise={promise}
            onDone={(wasSaved) => stopEditing(wasSaved ? 'Promise saved' : null)} />
        );
      }
    }
    return (
      <Banner tone="information" title="This is no longer in the register" action={<Button onClick={() => stopEditing(null)}>Back to {customer.name}</Button>}>
        Someone removed it since you opened it.
      </Banner>
    );
  }

  return (
    <>
      <BackLink onClick={onBack}>Customers</BackLink>
      <PageTitle
        actions={canChange && (
          <>
            <Button onClick={() => startEditing({ what: 'customer' })}>Edit</Button>
            <Button look="subtle" onClick={() => askRemove(customer.id)}>Remove</Button>
          </>
        )}
      >
        {customer.name}
      </PageTitle>
      <p className="facts">
        <span>{customer.segment}</span><span>{customer.region}</span><span>{STATUS_LABELS[customer.status]}</span>
        <span>Owner {customer.ownerName || 'not set'}</span><span>{customer.currency}</span>
        {customer.isDemo && <span className="de-badge de-tone-neutral">Demo data</span>}
      </p>
      {saved && <Banner tone="success" title={saved} />}
      {removal?.id === customer.id && (
        <ConfirmRemove title={`Remove ${customer.name}?`} {...removalProps(removal)}
          onConfirm={() => void remove(() => call('removeCustomer', { id: customer.id, version: customer.version }), onBack)}>
          This also removes {count(customer.contracts.length, 'contract')} and {count(countPromises(customer), 'promise')}. Open deals will be worked out again without them.
        </ConfirmRemove>
      )}

      <div className="page-title">
        <h2>Contracts</h2>
        {canChange && <Button onClick={() => startEditing({ what: 'contract', contractId: null })}>Add contract</Button>}
      </div>
      {customer.contracts.length === 0 && <p className="de-subtle">No contracts yet. A promise belongs to a contract, so add the contract first.</p>}
      {customer.contracts.map((contract) => (
        <article className="de-card" key={contract.id}>
          <div className="page-title">
            <h3>{contract.product}, {count(contract.seats, 'seat')}, {priceText(contract)}</h3>
            {canChange && (
              <div className="de-actions">
                <Button onClick={() => onRead(contract.id)}>Read contract text</Button>
                <Button onClick={() => startEditing({ what: 'contract', contractId: contract.id })} aria-label={`Edit the ${contract.product} contract`}>Edit</Button>
                <Button look="subtle" onClick={() => askRemove(contract.id)} aria-label={`Remove the ${contract.product} contract`}>Remove</Button>
              </div>
            )}
          </div>
          <p className="de-subtle">{contractFacts(contract, data.today, data.baseCurrency)}</p>
          {removal?.id === contract.id && (
            <ConfirmRemove title="Remove this contract?" {...removalProps(removal)}
              onConfirm={() => void remove(() => call('removeContract', { id: contract.id, version: contract.version }), () => setSaved('Contract removed'))}>
              This also removes {count(contract.promises.length, 'promise')}. Open deals will be worked out again without {contract.promises.length === 1 ? 'it' : 'them'}.
            </ConfirmRemove>
          )}
          <div className="page-title">
            <h4>Promises</h4>
            {canChange && <Button onClick={() => startEditing({ what: 'promise', contractId: contract.id, promiseId: null })}>Add promise</Button>}
          </div>
          {contract.promises.length === 0 && <p className="de-subtle">No promises in this contract.</p>}
          {contract.promises.map((promise) => (
            <PromiseCard key={promise.id} promise={promise} baseCurrency={data.baseCurrency} canChange={canChange}
              onEdit={() => startEditing({ what: 'promise', contractId: contract.id, promiseId: promise.id })} onRemove={() => askRemove(promise.id)}>
              {removal?.id === promise.id && (
                <ConfirmRemove title="Remove this promise?" {...removalProps(removal)}
                  onConfirm={() => void remove(() => call('removePromise', { id: promise.id, version: promise.version }), () => setSaved('Promise removed'))}>
                  Open deals will be worked out again without it.
                </ConfirmRemove>
              )}
            </PromiseCard>
          ))}
        </article>
      ))}
      <OwedFromApproved data={data} customer={customer} />
    </>
  );
}

function contractFacts(contract: Contract, today: string, baseCurrency: string): string {
  const facts = [count(contract.termMonths, 'month'), signedText(contract, today), count(contract.freeMonths, 'free month'), count(contract.paymentDays, 'payment day')];
  if (contract.currency !== baseCurrency) facts.push(`${formatRate(contract.ratePpm)} ${baseCurrency} per ${contract.currency}`);
  return facts.join(', ');
}

interface PromiseCardProps {
  promise: CustomerPromise;
  baseCurrency: string;
  canChange: boolean;
  onEdit: () => void;
  onRemove: () => void;
  children: React.ReactNode;
}

function PromiseCard({ promise, baseCurrency, canChange, onEdit, onRemove, children }: PromiseCardProps) {
  const title = promiseTitle(promise);
  return (
    <div className="promise">
      <div className="page-title">
        <strong>{title}</strong>
        {canChange && (
          <div className="de-actions">
            <Button look="subtle" onClick={onEdit} aria-label={`Edit promise: ${title}`}>Edit</Button>
            <Button look="subtle" onClick={onRemove} aria-label={`Remove promise: ${title}`}>Remove</Button>
          </div>
        )}
      </div>
      {promiseLines(promise, baseCurrency).map((line) => <p key={line}>{line}</p>)}
      {promise.matched && (
        <p className="de-subtle">
          Matched to {promise.matched.priceCents !== null ? formatMoney(promise.matched.priceCents, baseCurrency) : count(promise.matched.termValue!, promise.termKey === 'payment_days' ? 'payment day' : 'free month')} by {promise.matched.issueKey} on {formatDate(promise.matched.on)}. That replaces what the contract says.
        </p>
      )}
      {promise.sourceQuote && <blockquote>From the contract: "{promise.sourceQuote}"</blockquote>}
      {children}
    </div>
  );
}
