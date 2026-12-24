import type { CallToolResult } from '@modelcontextprotocol/server';
import { LIMITS } from '../contract';
import { agentPaused, reads } from '../core/reads';
import { refused, type Agent, type Tool } from './tool';

// What a tool's answer counts for against how much an agent may read (src/core/reads.ts).

/** What tells an agent nothing of the owner's it did not have: the same for everybody, or the records it has just written. */
const FREE = new Set(['read_guide', 'get_example', 'put_app_records']);
/** What reads the records of the app it names. A preview's link reads all the records its scratch holds. */
const OF_RECORDS = new Set(['list_app_records', 'search_app_records', 'get_app_record', 'delete_app_record', 'undo', 'preview_app']);

type Shape = { records?: unknown[] | { records: number }; record?: unknown; error?: { current?: unknown } };

/** How many records an answer gives, or gives the way to. */
function recordsIn(name: string, { records, record, error }: Shape) {
  if (Array.isArray(records)) return records.length;
  if (name === 'preview_app' && records) return records.records;
  return record || error?.current || (name === 'get_app_record' && !error) ? 1 : 0;
}

/**
 * The answer as the agent gets it: with a note once it nears a limit, and past it the refusal in its place. Pictures do
 * not count: they are of drafts, and of what the owner sent.
 */
export async function counted(env: Env, actor: Agent, t: Tool, args: { app?: string }, result: CallToolResult): Promise<CallToolResult> {
  if (FREE.has(t.name) && !result.isError) return result;
  const [text] = result.content;
  const records = recordsIn(t.name, (result.structuredContent ?? {}) as Shape);
  const n = Math.max(records, (text?.type === 'text' ? text.text.length : 0) / LIMITS.read_chars);
  const of = result.isError ? '' : OF_RECORDS.has(t.name) ? args.app! : t.name === 'get_app_file' ? `${args.app}/files` : '';
  const { paused, note } = await reads.count(env, actor, n, of);
  if (paused) return refused(agentPaused(env, paused, !t.annotations.readOnlyHint && !result.isError));
  return note ? { ...result, content: [...result.content, { type: 'text', text: note }] } : result;
}
