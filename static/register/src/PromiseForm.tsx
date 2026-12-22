import { useMemo, useState } from 'react';
import { formatMoney, validatePromise, type Contract, type Customer, type CustomerPromise } from '../../../src/engine';
import type { RegisterData } from '../../../src/shared/api';
import { Button, StateBadge, call, type Failure } from '../../shared';
import { PageTitle, SaveFailure, useShownErrors, type PageProps } from './parts';
import { previewPromise } from './preview';
import { PromiseFields } from './PromiseFields';
import { EMPTY_PROMISE, isValidPromise, promiseToText, textToPromise, type PromiseText } from './promiseText';

interface Props extends PageProps {
  customer: Customer;
  contract: Contract;
  /** Null for a new promise. */
  promise: CustomerPromise | null;
  onDone: (saved: boolean) => void;
}

export function PromiseForm({ customer, contract, promise, data, onData, onReload, onDone }: Props) {
  const [text, setText] = useState<PromiseText>(() => (promise ? promiseToText(promise) : EMPTY_PROMISE));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const terms = textToPromise(text);
  const shown = useShownErrors({ ...validatePromise(terms), ...failure?.fields });

  function change(next: Partial<PromiseText>, ...fields: string[]) {
    setText((now) => ({ ...now, ...next }));
    setFailure(null);
    fields.forEach(shown.touch);
  }

  async function save() {
    shown.showAll();
    if (!isValidPromise(terms)) return;
    setBusy(true);
    const result = await call('savePromise', { id: promise?.id ?? null, version: promise?.version ?? null, contractId: contract.id, promise: terms });
    setBusy(false);
    if (!result.ok) return setFailure(result);
    onData(result.data);
    onDone(true);
  }

  return (
    <form className="form form-wide" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <PageTitle>{promise ? `Edit promise for ${customer.name}` : `Promise for ${customer.name}`}</PageTitle>
      {failure && <SaveFailure failure={failure} onReload={onReload} onReloaded={() => setFailure(null)} />}
      <div className="split">
        <div className="fields">
          <PromiseFields text={text} onChange={change} errorOf={shown.of} />
        </div>
        <Preview data={data} contractId={contract.id} promiseId={promise?.id ?? null} text={text} />
      </div>
      <div className="de-actions">
        <Button type="submit" look="primary" busy={busy}>Save promise</Button>
        <Button look="subtle" disabled={busy} onClick={() => onDone(false)}>Cancel</Button>
      </div>
    </form>
  );
}

function Preview({ data, contractId, promiseId, text }: { data: RegisterData; contractId: string; promiseId: string | null; text: PromiseText }) {
  const hits = useMemo(() => {
    const terms = textToPromise(text);
    return isValidPromise(terms) ? previewPromise(data, contractId, promiseId, terms) : null;
  }, [data, contractId, promiseId, text]);
  const untouched = text === EMPTY_PROMISE;

  return (
    <section className="de-card preview" aria-label="Open deals this would hit" aria-live="polite">
      <h3>Open deals this would hit</h3>
      {hits === null && (
        <p className="de-subtle">{untouched ? 'Fill in the promise to see which open deals it would hit.' : 'Complete the fields to see which open deals it would hit.'}</p>
      )}
      {hits?.length === 0 && (
        <p className="de-subtle">{data.openDeals.length === 0 ? 'There are no open deals in this project yet.' : 'None of the open deals. Nothing would be owed under this promise today.'}</p>
      )}
      {hits && hits.length > 0 && (
        <ul className="plain">
          {hits.map((hit) => (
            <li key={hit.issueKey}>
              <span>{hit.issueKey} {hit.summary}</span>
              <span className="hit">
                <StateBadge state={hit.obligation ? 'obligation' : 'owed'} />
                {hit.obligation ?? <strong className="de-money">{formatMoney(hit.amountCents!, data.baseCurrency)}</strong>}
              </span>
              {!hit.counted && <span className="de-hint">Another promise for this customer sets this amount.</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
