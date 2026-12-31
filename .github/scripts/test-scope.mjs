import { execFileSync } from 'node:child_process';

const DOCUMENT = /^(?:README\.md|(?:agent-guard|lint-config|lint-plugin)\/README\.md|(?:docs|lint-plugin\/docs)\/.+\.md)$/;
const PLAIN_ADD_OR_EDIT = /^:(?:000000|100644) 100644 \S+ \S+ [AM]$/;

function onlyDocuments(base) {
  const fields = execFileSync('git', ['diff', '--raw', '--no-renames', '-z', base, 'HEAD'], { encoding: 'utf8', maxBuffer: Infinity }).split('\0').slice(0, -1);
  return fields.length > 0 && fields.every((field, i) => (i % 2 ? DOCUMENT.test(field) : PLAIN_ADD_OR_EDIT.test(field)));
}

let scope = 'full';
try {
  if (onlyDocuments(process.argv[2])) scope = 'docs';
} catch (error) {
  console.error(`The changed files could not be read, so every test runs: ${error.message}`);
}
console.log(scope);
