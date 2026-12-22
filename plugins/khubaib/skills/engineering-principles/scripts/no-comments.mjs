#!/usr/bin/env node
import { lineOf, run } from '../../../lib/quality-guard.mjs';
import { scan } from '../../backend-quality-bar/scripts/backend-quality-bar.mjs';

const RULE = 'no-comment';
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const SKIP_FILE = /\.d\.[cm]?ts$|\.min\.js$/;
const SKIP_FOLDER = /(^|[\\/])(node_modules|dist|build|out|vendor|coverage|\.next)[\\/]/;

export function analyze(text) {
  const { comments } = scan(text);
  return comments.map(([from, to]) => {
    const snippet = text.slice(from, to).trim().slice(0, 80);
    return { rule: RULE, key: `comment:${snippet}`, line: lineOf(text, from), detail: `comment: ${snippet}` };
  });
}

export const guard = {
  name: 'engineering-principles:no-comments',
  rules: [RULE],
  files: (name, path) => SOURCE_FILE.test(name) && !SKIP_FILE.test(name) && !SKIP_FOLDER.test(path),
  analyze,
  guidance: [
    '- no-comment: no comments in code. Put the meaning in names and small functions instead. There is no waiver for a comment.',
  ].join('\n'),
};

await run(guard, import.meta.url);
