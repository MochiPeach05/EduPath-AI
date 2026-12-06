// Reading values that did not come from our own code: an AI answer, a stored result of an older version.

/** A JSON object: not null and not an array. */
export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The text of a value that is one, without the spaces around it; "" for anything else. */
export const plainText = (value: unknown) => typeof value === "string" ? value.trim() : "";
