import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import type { Failure } from './call';
import { Icon, type IconName } from './icons';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: 'primary' | 'default' | 'subtle' | 'danger';
  busy?: boolean;
}

export function Button({ look = 'default', busy = false, disabled, className = '', children, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} className={`de-button de-button-${look} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? 'Working...' : children}
    </button>
  );
}

interface Labelled {
  label: string;
  hint?: string;
  error?: string;
}

function Messages({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <>
      {hint && !error && <span className="de-hint" id={`${id}-note`}>{hint}</span>}
      {error && (
        <span className="de-field-error" id={`${id}-note`}>
          <Icon name="owed" size={12} /> {error}
        </span>
      )}
    </>
  );
}

type FieldProps = Labelled & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & { onChange: (value: string) => void };

export function Field({ label, hint, error, onChange, ...rest }: FieldProps) {
  const id = useId();
  return (
    <div className="de-field">
      <label htmlFor={id}>{label}</label>
      <input
        type="text"
        autoComplete="off"
        {...rest}
        id={id}
        className="de-input"
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? `${id}-note` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      <Messages id={id} hint={hint} error={error} />
    </div>
  );
}

export interface Option {
  value: string;
  label: string;
}

interface SelectProps extends Labelled {
  value: string;
  options: readonly (string | Option)[];
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function Select({ label, hint, error, value, options, onChange, disabled }: SelectProps) {
  const id = useId();
  return (
    <div className="de-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="de-input"
        value={value}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint || error ? `${id}-note` : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => {
          const { value: key, label: text } = typeof option === 'string' ? { value: option, label: option } : option;
          return <option key={key} value={key}>{text}</option>;
        })}
      </select>
      <Messages id={id} hint={hint} error={error} />
    </div>
  );
}

export function Checkbox({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label className="de-checkbox">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

export type BadgeState = 'owed' | 'obligation' | 'nothing_owed' | 'near_miss' | 'suggested' | 'acknowledged' | 'out_of_date';

const BADGES: Record<BadgeState, { icon: IconName; word: string; tone: string }> = {
  owed: { icon: 'owed', word: 'Owed', tone: 'danger' },
  obligation: { icon: 'obligation', word: 'Obligation', tone: 'warning' },
  nothing_owed: { icon: 'tick', word: 'Nothing owed', tone: 'success' },
  near_miss: { icon: 'dash', word: 'Near miss', tone: 'neutral' },
  suggested: { icon: 'suggested', word: 'Suggested', tone: 'discovery' },
  acknowledged: { icon: 'person', word: 'Acknowledged', tone: 'success' },
  out_of_date: { icon: 'clock', word: 'Out of date', tone: 'warning' },
};

export function StateBadge({ state }: { state: BadgeState }) {
  const { icon, word, tone } = BADGES[state];
  return (
    <span className={`de-badge de-tone-${tone}`}>
      <Icon name={icon} size={12} /> {word}
    </span>
  );
}

interface BannerProps {
  tone: 'danger' | 'warning' | 'success' | 'information';
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

const BANNER_ICONS: Record<BannerProps['tone'], IconName> = { danger: 'owed', warning: 'clock', success: 'tick', information: 'dash' };

export function Banner({ tone, title, children, action }: BannerProps) {
  return (
    <div className={`de-banner de-tone-${tone}`} role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}>
      <Icon name={BANNER_ICONS[tone]} />
      <div className="de-banner-text">
        <strong>{title}</strong>
        {children && <div>{children}</div>}
        {action && <div className="de-banner-action">{action}</div>}
      </div>
    </div>
  );
}

/** Shows a failed result: what happened, what to do next and the reference code. */
export function FailureBanner({ failure, action }: { failure: Failure; action?: ReactNode }) {
  const changed = failure.code === 'CONFLICT' || failure.code === 'STALE';
  return (
    <Banner tone={changed ? 'warning' : 'danger'} title={failure.message} action={action}>
      {changed && 'What you typed is kept.'}
      {failure.reference && <>Reference code: <code>{failure.reference}</code></>}
    </Banner>
  );
}
