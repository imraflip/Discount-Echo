import { useId } from 'react';
import { PRODUCTS, REGIONS, SEGMENTS, TERM_TYPES } from '../../../src/engine';
import { Checkbox, Field, Select } from '../../shared';
import { REMEDY_LABELS, ROUNDING_LABELS, TERM_KEY_LABELS, TERM_TYPE_LABELS } from './format';
import { Group, Radio } from './parts';
import type { PromiseText } from './promiseText';

interface Props {
  text: PromiseText;
  /** The fields named are the validation names of what changed. */
  onChange: (next: Partial<PromiseText>, ...fields: string[]) => void;
  errorOf: (field: string) => string | undefined;
}

const optionsOf = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

function Choices<T extends string>({ label, options, chosen, error, onChange }: { label: string; options: readonly T[]; chosen: T[]; error?: string; onChange: (chosen: T[]) => void }) {
  return (
    <Group label={label} error={error}>
      {options.map((option) => (
        <Checkbox
          key={option}
          label={option}
          checked={chosen.includes(option)}
          onChange={(on) => onChange(options.filter((o) => (o === option ? on : chosen.includes(o))))}
        />
      ))}
    </Group>
  );
}

/** Every field of a promise. Used to write one by hand and to correct a suggested one. */
export function PromiseFields({ text, onChange, errorOf }: Props) {
  const name = useId();
  const bestPrice = text.kind === 'best_price';
  return (
    <>
      <Group label="Kind">
        <Radio name={`${name}-kind`} label="Best price" checked={bestPrice} onChange={() => onChange({ kind: 'best_price' })} />
        <Radio name={`${name}-kind`} label="Terms match" checked={!bestPrice} onChange={() => onChange({ kind: 'terms_match' })} />
      </Group>
      {!bestPrice && (
        <Select label="Term to match" value={text.termKey} options={optionsOf(TERM_KEY_LABELS)} error={errorOf('termKey')} onChange={(v) => onChange({ termKey: v as PromiseText['termKey'] }, 'termKey')} />
      )}
      <Choices label="Segments" options={SEGMENTS} chosen={text.segments} error={errorOf('segments')} onChange={(segments) => onChange({ segments }, 'segments')} />
      <Choices label="Regions" options={REGIONS} chosen={text.regions} error={errorOf('regions')} onChange={(regions) => onChange({ regions }, 'regions')} />
      <Choices label="Products" options={PRODUCTS} chosen={text.products} error={errorOf('products')} onChange={(products) => onChange({ products }, 'products')} />
      <div className="row">
        <Field label="Least seats" placeholder="Any" inputMode="numeric" value={text.minSeats} error={errorOf('minSeats')} onChange={(minSeats) => onChange({ minSeats }, 'minSeats')} />
        <Field label="Most seats" placeholder="Any" inputMode="numeric" value={text.maxSeats} error={errorOf('maxSeats')} onChange={(maxSeats) => onChange({ maxSeats }, 'maxSeats')} />
        <Select label="Deal term" value={text.termType} options={TERM_TYPES.map((value) => ({ value, label: TERM_TYPE_LABELS[value] }))} onChange={(v) => onChange({ termType: v as PromiseText['termType'] })} />
      </div>
      <div className="row">
        <Field label="Window in months" hint="0 means the whole term" inputMode="numeric" value={text.windowMonths} error={errorOf('windowMonths')} onChange={(windowMonths) => onChange({ windowMonths }, 'windowMonths')} />
        {bestPrice && <Field label="Tolerance" inputMode="decimal" value={text.tolerance} error={errorOf('toleranceBp')} onChange={(tolerance) => onChange({ tolerance }, 'toleranceBp')} />}
      </div>
      <Checkbox label="Only while the customer is active" checked={text.activeOnly} onChange={(activeOnly) => onChange({ activeOnly })} />
      {bestPrice && (
        <>
          <Group label="Remedy">
            {(['forward', 'rebate'] as const).map((remedy) => (
              <Radio key={remedy} name={`${name}-remedy`} label={REMEDY_LABELS[remedy]} checked={text.remedy === remedy} onChange={() => onChange({ remedy })} />
            ))}
          </Group>
          <div className="row">
            {text.remedy === 'rebate' && <Field label="Months of rebate" inputMode="numeric" value={text.rebateMonths} error={errorOf('rebateMonths')} onChange={(rebateMonths) => onChange({ rebateMonths }, 'rebateMonths')} />}
            <Field label="Cap" placeholder="None" inputMode="decimal" value={text.cap} error={errorOf('capCents')} onChange={(cap) => onChange({ cap }, 'capCents')} />
            <Select label="Rounding" value={text.rounding} options={optionsOf(ROUNDING_LABELS)} onChange={(v) => onChange({ rounding: v as PromiseText['rounding'] })} />
          </div>
          <Checkbox label="Stacks with the customer's other promises" checked={text.stacks} onChange={(stacks) => onChange({ stacks })} />
        </>
      )}
    </>
  );
}
