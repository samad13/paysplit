"use client";

import { createContext, startTransition, use, useActionState, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { initialFormState, type FormState } from "@/lib/form";
import { CloseIcon, EyeIcon, EyeOffIcon } from "./icons";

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

export function TextAreaField({ label, name, hint, ...textarea }: FieldShell & ComponentProps<"textarea">) {
  const { id, error, describedBy } = useField(name);
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <textarea id={id} name={name} className="input h-auto min-h-32 py-3" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...textarea} />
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
      {confirm ? (
        <ConfirmDialog message={confirm} confirmLabel={children} danger={variant === "danger"}>
          {(open) => (
            <button type="button" onClick={open} className={`btn btn-${variant} ${small ? "btn-sm" : ""}`}>
              {children}
            </button>
          )}
        </ConfirmDialog>
      ) : (
        <SubmitButton variant={variant} className={small ? "btn-sm" : ""}>
          {children}
        </SubmitButton>
      )}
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
  const className = `cursor-pointer rounded p-1 disabled:opacity-50 ${tone === "danger" ? "text-[#e5484d] hover:bg-bad-bg" : "text-ink hover:bg-panel"}`;
  return (
    <>
      {confirm ? (
        // "Delete pupy1" -> confirm button "Delete"
        <ConfirmDialog message={confirm} confirmLabel={label.split(" ")[0]} danger={tone === "danger"}>
          {(open) => (
            <button type="button" aria-label={label} title={state.error ?? label} disabled={pending} aria-busy={pending} className={className} onClick={open}>
              {children}
            </button>
          )}
        </ConfirmDialog>
      ) : (
        <button type="submit" aria-label={label} title={state.error ?? label} disabled={pending} aria-busy={pending} className={className}>
          {children}
        </button>
      )}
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

/**
 * An in-app "are you sure?" step for destructive row actions, in place of the
 * browser's confirm box. It sits inside the action's form, so its confirm
 * button submits that form; it closes once the action has answered.
 */
function ConfirmDialog({
  message,
  confirmLabel,
  danger,
  children,
}: {
  message: string;
  confirmLabel: ReactNode;
  danger: boolean;
  children: (open: () => void) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { state, pending } = useFormState();
  const [isOpen, setOpen] = useState(false);
  const [answered, setAnswered] = useState(state);
  if (answered !== state) {
    // The action has answered: close; any error shows next to the row button.
    setAnswered(state);
    setOpen(false);
  }
  const open = () => setOpen(true);
  const close = () => setOpen(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  return (
    <>
      {children(open)}
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        onClose={close}
        onClick={(event) => {
          if (event.target === event.currentTarget) close(); // a click on the backdrop
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-[420px] overflow-hidden rounded-xl bg-surface p-0 text-left shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[2px]"
      >
        <div className="relative">
          <div aria-hidden className="absolute inset-x-0 top-0 h-28 bg-[radial-gradient(120%_100%_at_50%_0%,#eef0f2_0%,#f7f8f9_45%,transparent_75%)]" />
          <button type="button" onClick={close} aria-label="Close" className="absolute top-4 right-4 z-10 cursor-pointer rounded-full p-1 text-muted hover:bg-panel hover:text-ink">
            <CloseIcon size={18} />
          </button>
          <div className="relative px-5 pt-7 pb-5 sm:px-6">
            <h2 id={titleId} className="text-center text-lg font-medium text-ink">Are you sure?</h2>
            <p className="mt-2 text-center text-sm text-muted">{message}</p>
            <div className="-mx-5 mt-6 grid grid-cols-2 gap-3 border-t border-line px-5 pt-5 sm:-mx-6 sm:px-6">
              <button type="button" onClick={close} className="btn btn-secondary w-full" autoFocus>
                Cancel
              </button>
              <SubmitButton variant={danger ? "danger" : "primary"} className="w-full">
                {pending ? "Working..." : confirmLabel}
              </SubmitButton>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
