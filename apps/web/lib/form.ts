// A form field as text. File inputs and missing fields come back as "".
export function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}
