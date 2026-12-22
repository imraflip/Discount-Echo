import { useId } from 'react';
import { PRODUCTS, REGIONS, SEGMENTS, type Customer, type FieldErrors } from '../../../src/engine';
import { Field, Select } from '../../shared';
import type { DealForm } from './form';

export interface FieldsProps {
  form: DealForm;
  errors: FieldErrors;
  disabled: boolean;
  onChange: (change: Partial<DealForm>) => void;
}

/** Everything about the deal that has no slider. */
export function DetailFields({ form, errors, disabled, onChange, customers, baseCurrency }: FieldsProps & { customers: Customer[]; baseCurrency: string }) {
  const listId = useId();
  function chooseCustomer(customerName: string) {
    const known = customers.find((customer) => customer.name === customerName);
    onChange(known ? { customerName, segment: known.segment, region: known.region } : { customerName });
  }
  return (
    <div className="fields">
      <div className="fields-wide">
        <Field label="Customer" hint="Pick one, or type a new name" list={listId} value={form.customerName} error={errors.customerName} disabled={disabled} onChange={chooseCustomer} />
        <datalist id={listId}>
          {customers.map((customer) => <option key={customer.id} value={customer.name} />)}
        </datalist>
      </div>
      <Select label="Segment" value={form.segment} options={SEGMENTS} error={errors.segment} disabled={disabled} onChange={(segment) => onChange({ segment })} />
      <Select label="Region" value={form.region} options={REGIONS} error={errors.region} disabled={disabled} onChange={(region) => onChange({ region })} />
      <Select label="Product" value={form.product} options={PRODUCTS} error={errors.product} disabled={disabled} onChange={(product) => onChange({ product })} />
      <Field label="List price per seat, per year" inputMode="decimal" value={form.listPriceCents} error={errors.listPriceCents} disabled={disabled} onChange={(listPriceCents) => onChange({ listPriceCents })} />
      <Field label="Currency" maxLength={3} value={form.currency} error={errors.currency} disabled={disabled} onChange={(typed) => { const currency = typed.toUpperCase(); onChange(currency === baseCurrency ? { currency, ratePpm: '1.000000' } : { currency }); }} />
      <Field label={`Rate to ${baseCurrency}`} inputMode="decimal" value={form.ratePpm} error={errors.ratePpm} disabled={disabled} onChange={(ratePpm) => onChange({ ratePpm })} />
      <Field label="Payment days" inputMode="numeric" value={form.paymentDays} error={errors.paymentDays} disabled={disabled} onChange={(paymentDays) => onChange({ paymentDays })} />
    </div>
  );
}

export const DETAIL_KEYS = ['customerName', 'segment', 'region', 'product', 'listPriceCents', 'currency', 'ratePpm', 'paymentDays'];
