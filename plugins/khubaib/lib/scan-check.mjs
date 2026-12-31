import { lstatSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

import { TOPICS } from './interview.mjs';
import { isObject } from './layers.mjs';
import { isBinary, lineCount, MAX_FILE_BYTES, readText, redact, skipReason, walk } from './scan-walk.mjs';

export const NOT_FOUND = 'not found, asking you';
export const CHECK_LIMIT = 'The check proves that a cited line exists, not that it supports the statement.';

export const isLogFile = (path) => /\.log$/i.test(path) || /(^|\/)logs\//i.test(path);

function sourceProblem(source, root, scanned) {
  if (!isObject(source) || Object.keys(source).sort().join() !== 'file,line') return 'source must hold file, line and nothing else';
  const { file, line } = source;
  const parts = typeof file === 'string' ? file.split('/') : [''];
  if (parts.some((part) => part === '' || part === '.' || part === '..' || part.includes('\\'))) return 'source.file must be a path inside the repository';
  const skipped = parts.map((part, index) => skipReason(part, index < parts.length - 1)).find(Boolean);
  if (skipped) return `source.file is in ${skipped}`;
  if (isLogFile(file)) return 'source.file is a log, which is cited only by line range and never shown';
  if (!Number.isInteger(line) || line < 1) return 'source.line must be a line number from 1';
  try {
    const path = join(root, file);
    if (realpathSync(path) !== path) return 'source.file goes through a link';
    const entry = lstatSync(path);
    if (!entry.isFile()) return 'source.file is not a file';
    if (!scanned().has(file)) return 'source.file is not a file that the scans read';
    if (entry.size > MAX_FILE_BYTES) return 'source.file is over 1 MB';
    if (isBinary(path)) return 'source.file is binary';
    const count = lineCount(readText(path));
    return line <= count ? null : `source.line is ${line}, but the file has ${count} lines`;
  } catch (error) {
    if (typeof error.code !== 'string') throw error;
    return `source.file could not be read (${error.code})`;
  }
}

export function checkStatements(statements, repoRoot) {
  if (!Array.isArray(statements)) throw new Error('statements must be a list');
  const root = realpathSync(repoRoot);
  let files;
  const scanned = () => (files ??= new Set(walk(root).files.map(({ path }) => path)));
  return statements.map((statement, index) => {
    const fail = (field) => {
      throw new Error(`statements[${index}].${field} is missing or wrong`);
    };
    if (!isObject(statement)) throw new Error(`statements[${index}] must be an object`);
    const { topic, text, source } = statement;
    if (!TOPICS.some(({ key }) => key === topic)) fail('topic');
    if (typeof text !== 'string' || text.trim() === '') fail('text');
    if (source === undefined) fail('source');
    if (source === null) return { topic, text: NOT_FOUND, source: null };
    const problem = sourceProblem(source, root, scanned);
    return { topic, text: redact(text), source: { file: source.file, line: source.line }, ...(problem && { problem }) };
  });
}
