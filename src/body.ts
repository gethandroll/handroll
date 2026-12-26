/**
 * What a request's JSON body holds, by name: `{}` when there is none, it does not parse, or it is no object, such as
 * `null`. The route checks each field itself, so its own refusals answer for what is missing.
 */
export async function jsonBody(c: { req: { json(): Promise<unknown> } }): Promise<Record<string, unknown>> {
  const value = await c.req.json().catch(() => null);
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
