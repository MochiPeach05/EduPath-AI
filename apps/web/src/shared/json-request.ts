/**
 * The RequestInit of a JSON write: the method, the body as JSON and its Content-Type, plus the request's own `headers`
 * (x-version of the row being changed, the consent's policy version).
 */
export const jsonWrite = (method: string, body: unknown = {}, headers: Record<string, string> = {}): RequestInit =>
  ({ method, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

/** A JSON POST. */
export const jsonPost = (body: unknown = {}): RequestInit => jsonWrite("POST", body);
