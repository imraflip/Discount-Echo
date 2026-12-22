import { useState } from 'react';
import { PRODUCTS, hasErrors, validateContract, type Contract, type ContractTerms, type Customer, type Product } from '../../../src/engine';
import { Button, Field, Icon, Select, call, type Failure } from '../../shared';
import { moneyText, rateText, readMoney, readRate, readWhole } from './inputs';
import { PageTitle, SaveFailure, useShownErrors, type PageProps } from './parts';

interface PeriodText {
  key: number;
  months: string;
  price: string;
}

interface ContractText {
  product: Product;
  seats: string;
  termMonths: string;
  signedOn: string;
  freeMonths: string;
  paymentDays: string;
  currency: string;
  rate: string;
  periods: PeriodText[];
}

function toText(contract: Contract | null, customer: Customer, baseCurrency: string): ContractText {
  if (!contract) {
    return {
      product: 'Core', seats: '', termMonths: '12', signedOn: '', freeMonths: '0', paymentDays: '30',
      currency: customer.currency, rate: customer.currency === baseCurrency ? '1.000000' : '',
      periods: [{ key: 0, months: '12', price: '' }],
    };
  }
  return {
    product: contract.product,
    seats: String(contract.seats),
    termMonths: String(contract.termMonths),
    signedOn: contract.signedOn,
    freeMonths: String(contract.freeMonths),
    paymentDays: String(contract.paymentDays),
    currency: contract.currency,
    rate: rateText(contract.ratePpm),
    periods: contract.periods.map((p, key) => ({ key, months: String(p.months), price: moneyText(p.priceCents) })),
  };
}

const toTerms = (text: ContractText): ContractTerms => ({
  product: text.product,
  seats: readWhole(text.seats),
  termMonths: readWhole(text.termMonths),
  signedOn: text.signedOn,
  freeMonths: readWhole(text.freeMonths),
  paymentDays: readWhole(text.paymentDays),
  currency: text.currency,
  ratePpm: readRate(text.rate),
  periods: text.periods.map((p) => ({ months: readWhole(p.months), priceCents: readMoney(p.price) })),
});

interface Props extends PageProps {
  customer: Customer;
  /** Null for a new contract. */
  contract: Contract | null;
  onDone: () => void;
}

export function ContractForm({ customer, contract, data, onData, onReload, onDone }: Props) {
  const [text, setText] = useState(() => toText(contract, customer, data.baseCurrency));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const terms = toTerms(text);
  const shown = useShownErrors({ ...validateContract(terms, data.today, data.baseCurrency), ...failure?.fields });

  function change(next: Partial<ContractText>, ...fields: string[]) {
    setText((now) => ({ ...now, ...next }));
    setFailure(null);
    fields.forEach(shown.touch);
  }
  // With one price period, its months are simply the term.
  function changeTerm(termMonths: string) {
    const [only, ...others] = text.periods;
    change(only && others.length === 0 ? { termMonths, periods: [{ ...only, months: termMonths }] } : { termMonths }, 'termMonths');
  }
  const changePeriod = (key: number, next: Partial<PeriodText>) =>
    change({ periods: text.periods.map((p) => (p.key === key ? { ...p, ...next } : p)) }, 'periods');

  async function save() {
    shown.showAll();
    if (hasErrors(validateContract(terms, data.today, data.baseCurrency))) return;
    setBusy(true);
    const result = await call('saveContract', { id: contract?.id ?? null, version: contract?.version ?? null, customerId: customer.id, contract: terms });
    setBusy(false);
    if (!result.ok) return setFailure(result);
    onData(result.data);
    onDone();
  }

  const periodsError = shown.of('periods');
  return (
    <form className="form" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <PageTitle>{contract ? `Edit contract for ${customer.name}` : `Add contract for ${customer.name}`}</PageTitle>
      {failure && <SaveFailure failure={failure} onReload={onReload} onReloaded={() => setFailure(null)} />}
      <div className="row">
        <Select label="Product" value={text.product} options={PRODUCTS} onChange={(v) => change({ product: v as Product })} />
        <Field label="Seats" inputMode="numeric" value={text.seats} error={shown.of('seats')} onChange={(seats) => change({ seats }, 'seats')} />
        <Field label="Term in months" inputMode="numeric" value={text.termMonths} error={shown.of('termMonths')} onChange={changeTerm} />
      </div>
      <fieldset className="group" aria-describedby={periodsError ? 'periods-error' : undefined}>
        <legend>Price periods</legend>
        <p className="de-hint">The price per seat per year. Add a period when the price changes during the term.</p>
        {text.periods.map((period, index) => (
          <div className="row period" key={period.key}>
            <Field label={`Period ${index + 1} months`} inputMode="numeric" value={period.months} onChange={(months) => changePeriod(period.key, { months })} />
            <Field label={`Period ${index + 1} price per seat`} inputMode="decimal" value={period.price} onChange={(price) => changePeriod(period.key, { price })} />
            {text.periods.length > 1 && (
              <Button look="subtle" aria-label={`Remove period ${index + 1}`} onClick={() => change({ periods: text.periods.filter((p) => p.key !== period.key) }, 'periods')}>Remove</Button>
            )}
          </div>
        ))}
        {periodsError && <span className="de-field-error" id="periods-error"><Icon name="owed" size={12} /> {periodsError}</span>}
        <div>
          <Button onClick={() => change({ periods: [...text.periods, { key: Math.max(...text.periods.map((p) => p.key)) + 1, months: '', price: '' }] })}>Add period</Button>
        </div>
      </fieldset>
      <div className="row">
        <Field label="Signed on" type="date" max={data.today} value={text.signedOn} error={shown.of('signedOn')} onChange={(signedOn) => change({ signedOn }, 'signedOn')} />
        <Field label="Free months" inputMode="numeric" value={text.freeMonths} error={shown.of('freeMonths')} onChange={(freeMonths) => change({ freeMonths }, 'freeMonths')} />
        <Field label="Payment days" inputMode="numeric" value={text.paymentDays} error={shown.of('paymentDays')} onChange={(paymentDays) => change({ paymentDays }, 'paymentDays')} />
      </div>
      <div className="row">
        <Field label="Currency" maxLength={3} value={text.currency} error={shown.of('currency')} onChange={(v) => { const currency = v.toUpperCase(); change(currency === data.baseCurrency ? { currency, rate: '1.000000' } : { currency }, 'currency'); }} />
        <Field label={`Rate, ${data.baseCurrency} per ${text.currency || 'unit'}`} inputMode="decimal" value={text.rate} error={shown.of('ratePpm')} onChange={(rate) => change({ rate }, 'ratePpm')} />
      </div>
      <div className="de-actions">
        <Button type="submit" look="primary" busy={busy}>Save</Button>
        <Button look="subtle" disabled={busy} onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
