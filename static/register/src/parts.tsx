import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { RegisterData } from '../../../src/shared/api';
import type { FieldErrors } from '../../../src/engine';
import { Button, FailureBanner, Icon, type Failure } from '../../shared';

export interface PageProps {
  data: RegisterData;
  onData: (data: RegisterData) => void;
  /** Loads the newest register. False when it could not. */
  onReload: () => Promise<boolean>;
}

/** Moves focus to the page title, so keyboard and screen reader users start at the top. */
export function PageTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Browsers refuse to move focus into a frame nobody has used yet, so the first page leaves it alone.
    if (document.hasFocus()) ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="page-title">
      <h2 ref={ref} tabIndex={-1}>{children}</h2>
      {actions && <div className="de-actions">{actions}</div>}
    </div>
  );
}

export function BackLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="link back" onClick={onClick}><span aria-hidden="true">&lsaquo; </span>{children}</button>;
}

/** Shows a message under a field only once the person changed that field or tried to save. */
export function useShownErrors(errors: FieldErrors) {
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  return {
    touch: (field: string) => setTouched((now) => (now.has(field) ? now : new Set(now).add(field))),
    showAll: () => setAll(true),
    of: (field: string): string | undefined => (all || touched.has(field) ? errors[field] : undefined),
  };
}

/** A failed save. After a conflict it offers Reload; otherwise the person can just try again. */
export function SaveFailure({ failure, onReload }: { failure: Failure; onReload: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const changed = failure.code === 'CONFLICT' || failure.code === 'STALE' || failure.code === 'NOT_FOUND';
  async function reload() {
    setBusy(true);
    await onReload();
    setBusy(false);
  }
  return <FailureBanner failure={failure} action={changed && <Button busy={busy} onClick={reload}>Reload</Button>} />;
}

interface ConfirmProps {
  title: string;
  children: ReactNode;
  busy: boolean;
  failure: Failure | null;
  onConfirm: () => void;
  onCancel: () => void;
  onReload: () => Promise<boolean>;
}

export function ConfirmRemove({ title, children, busy, failure, onConfirm, onCancel, onReload }: ConfirmProps) {
  return (
    <section className="de-card" aria-label={title}>
      <h3>{title}</h3>
      <p>{children}</p>
      {failure && <SaveFailure failure={failure} onReload={onReload} />}
      <div className="de-actions">
        <Button look="danger" busy={busy} onClick={onConfirm}>Remove</Button>
        <Button look="subtle" disabled={busy} onClick={onCancel} autoFocus>Cancel</Button>
      </div>
    </section>
  );
}

/** A labelled group of checkboxes or radio buttons. */
export function Group({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  const id = useId();
  return (
    <fieldset className="group" aria-describedby={error ? id : undefined}>
      <legend>{label}</legend>
      <div className="group-options">{children}</div>
      {error && <span className="de-field-error" id={id}><Icon name="owed" size={12} /> {error}</span>}
    </fieldset>
  );
}

export function Radio({ name, label, checked, onChange }: { name: string; label: string; checked: boolean; onChange: () => void }) {
  return (
    <label className="de-checkbox">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      {label}
    </label>
  );
}
