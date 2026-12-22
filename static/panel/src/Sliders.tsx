import { useId, type KeyboardEvent } from 'react';
import { parsePercent } from '../../../src/engine';
import { Icon } from '../../shared';
import type { FieldsProps } from './DealFields';
import { percentToText } from './form';

interface SliderProps {
  label: string;
  unit: string;
  /** Text in the number field. */
  text: string;
  /** Slider position and limits, in whole steps. */
  position: number;
  min: number;
  max: number;
  error?: string;
  disabled: boolean;
  onText: (text: string) => void;
  onPosition: (position: number) => void;
}

function Slider({ label, unit, text, position, min, max, error, disabled, onText, onPosition }: SliderProps) {
  const id = useId();
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'PageUp' && event.key !== 'PageDown') return;
    event.preventDefault();
    onPosition(clamp(position + (event.key === 'PageUp' ? 10 : -10)));
  }
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={clamp(position)}
        aria-valuetext={`${text} ${unit}`}
        disabled={disabled}
        onKeyDown={onKeyDown}
        onChange={(event) => onPosition(Number(event.target.value))}
      />
      <span className="slider-value">
        <input
          type="text"
          inputMode="decimal"
          className="de-input"
          aria-label={`${label}, exact value`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          value={text}
          disabled={disabled}
          onChange={(event) => onText(event.target.value)}
        />
        <span className="de-subtle">{unit}</span>
      </span>
      {error && (
        <span className="de-field-error slider-error" id={`${id}-error`}>
          <Icon name="owed" size={12} /> {error}
        </span>
      )}
    </div>
  );
}

const wholeOr = (text: string, fallback: number): number => (/^\d{1,9}$/.test(text.trim()) ? Number(text) : fallback);
/** The discount slider moves in half percents, which is 50 basis points. */
const HALF_PERCENT = 50n;

export function Sliders({ form, errors, disabled, onChange }: FieldsProps) {
  const discount = parsePercent(form.discountBp) ?? 0n;
  return (
    <div className="sliders" role="group" aria-label="Deal terms">
      <Slider label="Discount" unit="%" text={form.discountBp} position={Number(discount / HALF_PERCENT)} min={0} max={120} error={errors.discountBp} disabled={disabled}
        onText={(discountBp) => onChange({ discountBp })} onPosition={(steps) => onChange({ discountBp: percentToText(BigInt(steps) * HALF_PERCENT) })} />
      <Slider label="Seats" unit="seats" text={form.seats} position={wholeOr(form.seats, 1)} min={1} max={2000} error={errors.seats} disabled={disabled}
        onText={(seats) => onChange({ seats })} onPosition={(seats) => onChange({ seats: String(seats) })} />
      <Slider label="Term" unit="months" text={form.termMonths} position={Math.round(wholeOr(form.termMonths, 12) / 12)} min={1} max={4} error={errors.termMonths} disabled={disabled}
        onText={(termMonths) => onChange({ termMonths })} onPosition={(years) => onChange({ termMonths: String(years * 12) })} />
      <Slider label="Free months" unit="months" text={form.freeMonths} position={wholeOr(form.freeMonths, 0)} min={0} max={6} error={errors.freeMonths} disabled={disabled}
        onText={(freeMonths) => onChange({ freeMonths })} onPosition={(freeMonths) => onChange({ freeMonths: String(freeMonths) })} />
    </div>
  );
}
