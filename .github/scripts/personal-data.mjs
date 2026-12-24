import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

const RULES = [
  ['home folder path', /(?<![\w.*)}\]-]|\$\w+")\/(?:Users|home)\/[\w.-]+|[A-Za-z]:\\+Users\\+[\w.-]+/],
  ['email address', /[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/],
];

const root = process.argv[2] ?? '.';
const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: Infinity }).split('\0').filter(Boolean);

const content = (file) => (lstatSync(file).isSymbolicLink() ? readlinkSync(file) : readFileSync(file, 'utf8'));

const hits = tracked.flatMap((name) =>
  content(join(root, name))
    .split('\n')
    .flatMap((line, index) => RULES.filter(([, pattern]) => pattern.test(line)).map(([kind]) => `${name}:${index + 1}: ${kind}`)),
);

if (hits.length) {
  console.error(hits.join('\n'));
  process.exitCode = 1;
}
