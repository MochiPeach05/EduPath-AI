// A timestamp column (pg hands it over as a Date, a test or JSON column as text) as the ISO 8601 text the API answers
// with; a NULL column stays null, and only a column that may be NULL gives a text that may be null.
export function iso(value: Date | string): string;
export function iso(value: Date | string | null): string | null;
export function iso(value: Date | string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}
