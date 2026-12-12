import type { StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import type { z } from 'zod';

// What a tool's schemas look like in `tools/list`. zod writes a `$schema` into every schema and bounds every integer
// to the safe range. The first is the dialect the protocol already defaults to, and the second restates a check the
// server still makes; together they were a tenth of the list. The SDK lists a schema through `~standard.jsonSchema`
// and validates through `~standard.validate` alone, so changing the first leaves what is accepted untouched.

const SAFE = Number.MAX_SAFE_INTEGER;

/** `json` without any `$schema` and without a bound at the edge of the safe integers, at every depth. */
function slim(json: unknown): unknown {
  if (Array.isArray(json)) return json.map(slim);
  if (typeof json !== 'object' || json === null) return json;
  const kept = Object.entries(json).filter(
    ([key, value]) => key !== '$schema' && !(key === 'minimum' && value === -SAFE) && !(key === 'maximum' && value === SAFE),
  );
  return Object.fromEntries(kept.map(([key, value]) => [key, slim(value)]));
}

/** `schema` as the list shows it. Its `~standard.validate` is the schema's own. */
export function listed<S extends z.ZodType>(schema: S): StandardSchemaWithJSON<z.input<S>, z.output<S>> {
  const std = schema['~standard'];
  const convert = (io: 'input' | 'output') => (options: Parameters<typeof std.jsonSchema.input>[0]) =>
    slim(std.jsonSchema[io](options)) as Record<string, unknown>;
  return { '~standard': { ...std, jsonSchema: { input: convert('input'), output: convert('output') } } } as StandardSchemaWithJSON<z.input<S>, z.output<S>>;
}
