/** What a server action returns to its form. */
export type FormState = {
  ok?: boolean;
  /** Success message. */
  message?: string;
  /** Form-level error. */
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Extra data for the client, e.g. a resolved account name. */
  data?: Record<string, string>;
};

export const initialFormState: FormState = {};
