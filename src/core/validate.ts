// Record validation against a kind's JSON Schema.
import { Validator } from '@cfworker/json-schema';
import { CoreError, type KindDef } from '../contract';
import { compilePattern, runnableSchema, workPerCharacter } from './patterns';

/** The work the patterns of one write may take: characters read times `workPerCharacter`, summed. That is mostly under a second, and three at the worst measured: a lower limit would refuse ordinary imports. */
const MAX_WORK = 8_000_000;

/**
 * A check of the records of one write. It keeps each kind's validator, since building a pattern costs far more than
 * running it on a short field, and counts the patterns' work across all the records.
 */
export function recordValidator(): (kind: KindDef, data: unknown) => void {
  const validators = new Map<KindDef, Validator>();
  let work = 0;
  const build = (kind: KindDef) => {
    const compiled = new Map<string, { test(text: string): boolean }>();
    const compile = (pattern: string) => {
      const known = compiled.get(pattern);
      if (known) return known;
      const program = compilePattern(pattern);
      const each = workPerCharacter(program);
      const counted = {
        test(text: string) {
          work += text.length * each;
          if (work > MAX_WORK)
            throw new CoreError(
              422,
              'invalid',
              `${kind.name}: checking this write against the kind's patterns takes too much work. Write fewer records at a time, or put less text in the fields that have a pattern.`,
              { field: '', schema: kind.schema },
            );
          return program.test(text);
        },
      };
      compiled.set(pattern, counted);
      return counted;
    };
    const validator = new Validator({ ...runnableSchema(kind.schema).schema, additionalProperties: false } as never, '2020-12', false, compile);
    validators.set(kind, validator);
    return validator;
  };
  return (kind, data) => validateRecord(kind, data, () => validators.get(kind) ?? build(kind));
}

/**
 * Throws 422 `invalid` unless `data` satisfies `kind.schema`. Strict: unknown
 * top-level fields are rejected whatever the schema says about additionalProperties.
 */
function validateRecord(kind: KindDef, data: unknown, validator: () => Validator): void {
  const schema = kind.schema;
  const fail = (field: string, message: string) => {
    throw new CoreError(422, 'invalid', `${kind.name}: ${message}`, { field, schema });
  };
  if (typeof data !== 'object' || data === null || Array.isArray(data)) fail('', 'data must be a JSON object');
  let errors;
  try {
    ({ errors } = validator().validate(data));
  } catch (error) {
    if (error instanceof CoreError) throw error;
    // A schema the validator cannot apply (an unresolvable $ref, say) refuses the write rather than crashing it.
    return fail('', `the kind's schema cannot be applied: ${error instanceof Error ? error.message : error}`);
  }
  if (!errors.length) return;
  // The library lists the failing chain outermost first; the last entry names the field.
  const e = errors[errors.length - 1];
  const path = e.instanceLocation
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
  if (e.keyword === 'required') path.push(/"(.*)"/.exec(e.error)?.[1] ?? '');
  const field = path.join('.');
  if (e.keyword === 'false' && path.length === 1)
    fail(field, `unknown field "${field}"; allowed: ${Object.keys((schema.properties as object) ?? {}).join(', ') || 'none'}`);
  fail(field, field ? `${field}: ${e.error}` : e.error);
}
