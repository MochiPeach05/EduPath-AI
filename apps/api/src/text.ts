// Small text and list helpers several modules wrote out for themselves, word for word. One copy each, so a rule that
// must stay the same everywhere (how codes are ordered, how a typed name is cleaned) cannot drift between modules.

/** `value` as literal text inside the source of a RegExp. */
export const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Codes and keys in code-unit order: the same on every machine, whatever its locale (never localeCompare). */
export const compareCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The values once each, in the order they first appear. */
export const uniq = <T>(values: readonly T[]) => [...new Set(values)];

/** The first letter in capital, by Vietnamese rules; the rest as it is. */
export const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase("vi") + value.slice(1);

/** Runs of white space as one space and none at the ends: a typed name as it is compared and stored. */
export const collapse = (value: string) => value.replace(/\s+/g, " ").trim();

/** Lower-case, accent-free, single-spaced text (đ as d): how headings, names and identity keys are compared. */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
