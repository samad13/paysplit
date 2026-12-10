"use client";

import { createContext, startTransition, use, useActionState, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { initialFormState, type FormState } from "@/lib/form";
import { EyeIcon, EyeOffIcon } from "./icons";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;
const FormContext = createContext<{ state: FormState; pending: boolean }>({ state: initialFormState, pending: false });
export const useFormState = () => use(FormContext);

/**
 * A form bound to a server action. Children read the result through context:
 * <Field> shows its own error, <FormMessage> the form-level one, and
 * <SubmitButton> disables itself while the action runs.
 */
export function ActionForm({
  action,
  children,
  resetOnSuccess = false,
  onResult,
  ...props
}: { action: Action; children: ReactNode; resetOnSuccess?: boolean; onResult?: (state: FormState) => void } & Omit<ComponentProps<"form">, "action" | "onSubmit">) {
  const [state, dispatch, pending] = useActionState(action, initialFormState);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
    if (state !== initialFormState) onResult?.(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per action result
  }, [state]);

  return (
    <form
      ref={ref}
      noValidate
      {...props}
      // Submitting by hand keeps what the user typed when the server returns an error.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(data));
      }}
    >
      <FormContext value={{ state, pending }}>{children}</FormContext>
    </form>
  );
}

export function FormMessage() {
  const { state } = useFormState();
  if (state.error) {
    return (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
        {state.error}
      </p>
    );
  }
  if (state.message) {
    return (
      <p role="status" className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-900">
        {state.message}
      </p>
    );
  }
  return null;
}

/** Error text for an input that is not rendered through <Field>, e.g. a checkbox. */
export function FieldError({ name }: { name: string }) {
  const error = useFormState().state.fieldErrors?.[name];
  return error ? <p role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p> : null;
}

type FieldShell ={ label: string; name: string; hint?: ReactNode };

function useField(name: string) {
  const id = useId();
  const error = useFormState().state.fieldErrors?.[name];
  return { id, error, describedBy: `${id}-hint ${id}-error` };
}

function FieldFrame({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
      <p id={`${id}-hint`} className="hint">
        {hint}
      </p>
      <p id={`${id}-error`} className="mt-1 text-xs font-medium text-red-700" aria-live="polite">
        {error}
      </p>
    </div>
  );
}

export function Field({ label, name, hint, ...input }: FieldShell & ComponentProps<"input">) {
  const { id, error, describedBy } = useField(name);
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <input id={id} name={name} className="input" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
    </FieldFrame>
  );
}

/** A password input with a show/hide eye button. */
export function PasswordField({ label, name, hint, ...input }: FieldShell & Omit<ComponentProps<"input">, "type">) {
  const { id, error, describedBy } = useField(name);
  const [visible, setVisible] = useState(false);
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input id={id} name={name} type={visible ? "text" : "password"} className="input pr-11" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1.5 text-muted hover:text-ink"
        >
          {visible ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
        </button>
      </div>
    </FieldFrame>
  );
}

export function SelectField({ label, name, hint, children, ...select }: FieldShell & ComponentProps<"select">) {
  const { id, error, describedBy } = useField(name);
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <select id={id} name={name} className="input" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...select}>
        {children}
      </select>
    </FieldFrame>
  );
}

export function SubmitButton({ children, variant = "primary", className = "", ...button }: { variant?: "primary" | "secondary" | "danger" | "outline" } & ComponentProps<"button">) {
  const { pending } = useFormState();
  return (
    <button type="submit" {...button} className={`btn btn-${variant} ${className}`} disabled={pending || button.disabled} aria-busy={pending}>
      {children}
    </button>
  );
}

/**
 * A one-button form for row actions (pause, delete, retry...). Hidden fields
 * carry the ids; an optional confirmation guards destructive actions.
 */
export function ActionButton({
  action,
  fields,
  children,
  confirm,
  variant = "secondary",
  small = true,
}: {
  action: Action;
  fields?: Record<string, string>;
  children: ReactNode;
  confirm?: string;
  variant?: "primary" | "secondary" | "danger";
  small?: boolean;
}) {
  return (
    <ActionForm action={action} className="inline-flex flex-col items-start gap-1">
      {Object.entries(fields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton
        variant={variant}
        className={small ? "btn-sm" : ""}
        onClick={(event) => {
          if (confirm && !window.confirm(confirm)) event.preventDefault();
        }}
      >
        {children}
      </SubmitButton>
      <InlineResult />
    </ActionForm>
  );
}

/** A row action shown as an icon (the design's table actions). The label is its accessible name. */
export function IconActionButton({
  action,
  fields,
  label,
  children,
  confirm,
  tone = "default",
}: {
  action: Action;
  fields?: Record<string, string>;
  label: string;
  children: ReactNode;
  confirm?: string;
  tone?: "default" | "danger";
}) {
  return (
    <ActionForm action={action} className="inline-flex">
      {Object.entries(fields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <IconSubmit label={label} confirm={confirm} tone={tone}>{children}</IconSubmit>
    </ActionForm>
  );
}

function IconSubmit({ label, confirm, tone, children }: { label: string; confirm?: string; tone: "default" | "danger"; children: ReactNode }) {
  const { state, pending } = useFormState();
  return (
    <>
      <button
        type="submit"
        aria-label={label}
        title={state.error ?? label}
        disabled={pending}
        aria-busy={pending}
        className={`cursor-pointer rounded p-1 disabled:opacity-50 ${tone === "danger" ? "text-[#e5484d] hover:bg-bad-bg" : "text-ink hover:bg-panel"}`}
        onClick={(event) => {
          if (confirm && !window.confirm(confirm)) event.preventDefault();
        }}
      >
        {children}
      </button>
      {state.error && <span role="alert" className="max-w-40 self-center text-[11px] leading-tight text-red-700">{state.error}</span>}
    </>
  );
}

function InlineResult() {
  const { state } = useFormState();
  if (!state.error && !state.message) return null;
  return (
    <span role={state.error ? "alert" : "status"} className={`max-w-xs text-xs ${state.error ? "text-red-700" : "text-brand-700"}`}>
      {state.error ?? state.message}
    </span>
  );
}
