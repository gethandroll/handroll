import { LIMITS } from '../../contract';
import type { Rule } from './index';

/** Rule for a file too big to carry well on a phone. */
export const size: Rule = (file) =>
  file.size > LIMITS.file_note_bytes
    ? [
        {
          file: file.path,
          line: 1,
          rule: 'large-file',
          message: `${file.path} is ${(file.size / 1_000_000).toFixed(1)} MB, over ${LIMITS.file_note_bytes / 1_000_000} MB. It loads slowly on a phone: compress it or split it into smaller files.`,
        },
      ]
    : [];
