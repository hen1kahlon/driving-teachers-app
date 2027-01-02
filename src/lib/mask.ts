/** Details that reach the screen masked. The full value leaves the server only when the teacher asks to see it. */
export const PRIVATE_FIELDS = ["phone", "ownerId", "dealerNumber", "companyNumber", "taxFileNumber", "street", "city", "zip", "accountantEmail"] as const;
export type PrivateField = (typeof PRIVATE_FIELDS)[number];

export const isPrivateField = (name: unknown): name is PrivateField => PRIVATE_FIELDS.includes(name as PrivateField);

const DOTS = "•••••••";

/** Enough to recognise a detail, not enough to use it. Addresses and short numbers show nothing. */
export function maskOf(field: PrivateField, value: string): string {
  if (field === "accountantEmail") return `${value.slice(0, 1)}•••@•••`;
  if (field === "street" || field === "city" || field === "zip" || value.length < 7) return DOTS;
  return DOTS + value.slice(-2);
}

/**
 * The form sends only the names of the fields that stayed masked (`kept`), never their mask.
 * Here they get back the value that is already stored.
 */
export function withKept(form: FormData, stored: Record<PrivateField, string>): Record<string, FormDataEntryValue> {
  const out = Object.fromEntries(form);
  for (const name of form.getAll("kept")) if (isPrivateField(name)) out[name] = stored[name];
  delete out.kept;
  return out;
}
