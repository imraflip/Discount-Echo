import { useState } from 'react';
import { REGIONS, SEGMENTS, STATUSES, hasErrors, validateCustomer, type Customer, type CustomerDetails } from '../../../src/engine';
import { Button, Field, Select, call, type Failure } from '../../shared';
import { STATUS_LABELS } from './format';
import { PageTitle, SaveFailure, useShownErrors, type PageProps } from './parts';

interface Props extends PageProps {
  /** Null for a new customer. */
  customer: Customer | null;
  onSaved: (id: string) => void;
  onCancel: () => void;
}

export function CustomerForm({ customer, data, onData, onReload, onSaved, onCancel }: Props) {
  const [details, setDetails] = useState<CustomerDetails>(() =>
    customer
      ? { name: customer.name, segment: customer.segment, region: customer.region, status: customer.status, ownerName: customer.ownerName, currency: customer.currency }
      : { name: '', segment: 'Enterprise', region: 'NA', status: 'active', ownerName: '', currency: data.baseCurrency },
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const errors = { ...validateCustomer(details), ...failure?.fields };
  const shown = useShownErrors(errors);

  function set<K extends keyof CustomerDetails>(key: K, value: CustomerDetails[K]) {
    setDetails((now) => ({ ...now, [key]: value }));
    setFailure(null);
    shown.touch(key);
  }

  async function save() {
    shown.showAll();
    if (hasErrors(validateCustomer(details))) return;
    setBusy(true);
    const result = await call('saveCustomer', { id: customer?.id ?? null, version: customer?.version ?? null, customer: details });
    setBusy(false);
    if (!result.ok) return setFailure(result);
    onData(result.data);
    onSaved(result.data.savedId);
  }

  return (
    <form className="form" noValidate onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <PageTitle>{customer ? 'Edit customer' : 'Add customer'}</PageTitle>
      {failure && <SaveFailure failure={failure} onReload={onReload} onReloaded={() => setFailure(null)} />}
      <Field label="Name" value={details.name} error={shown.of('name')} onChange={(v) => set('name', v)} />
      <div className="row">
        <Select label="Segment" value={details.segment} options={SEGMENTS} onChange={(v) => set('segment', v as CustomerDetails['segment'])} />
        <Select label="Region" value={details.region} options={REGIONS} onChange={(v) => set('region', v as CustomerDetails['region'])} />
        <Select label="Status" value={details.status} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} onChange={(v) => set('status', v as CustomerDetails['status'])} />
      </div>
      <div className="row">
        <Field label="Account owner" value={details.ownerName} error={shown.of('ownerName')} onChange={(v) => set('ownerName', v)} />
        <Field label="Currency" value={details.currency} maxLength={3} error={shown.of('currency')} onChange={(v) => set('currency', v.toUpperCase())} />
      </div>
      <div className="de-actions">
        <Button type="submit" look="primary" busy={busy}>Save</Button>
        <Button look="subtle" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
