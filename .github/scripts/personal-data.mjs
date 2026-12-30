import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /[\p{L}\p{N}._-]+/u.source;
const PATH_START = /(?:(?<![\p{L}\p{N}_.*)}\]~-]|\$\w+")|(?<=(?<![\p{L}\p{N}-])-[A-Za-z]))/u.source;
const SERVICE_FOLDERS = /(?!(?:runner|node|linuxbrew)(?![\p{L}\p{N}_-]|\.[\p{L}\p{N}]))/u.source;
const HOME_PATHS = [
  `${PATH_START}/(?:Users|home)/${SERVICE_FOLDERS}${NAME}`,
  `${PATH_START}(?:/mnt/[A-Za-z]/[Uu][Ss][Ee][Rr][Ss]|/[A-Za-z]/Users)/${NAME}`,
  String.raw`(?<![\p{L}\p{N}])[A-Za-z]:[\\/]+[Uu][Ss][Ee][Rr][Ss][\\/]+${NAME}`,
  String.raw`(?<=^|[\s"'${'`'}(=])-Users-[\p{L}\p{N}]`,
  String.raw`(?<=[\\/])-(?:Users|home)-[\p{L}\p{N}]`,
];
const EMAIL = [
  /(?<![\p{L}\p{N}._%+-])(?<!:\/\/(?:[^\s/@]*:)?)(?!git@)/u.source,
  /[\p{L}\p{N}._%+-]+@(?!\d+(?:\.\d+)?x\.)/u.source,
  /[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/u.source,
  /(?![A-Za-z0-9-]|\.[A-Za-z0-9]|:[\w~./])/u.source,
].join('');
const RULES = [
  ['home folder path', new RegExp(HOME_PATHS.join('|'), 'u')],
  ['email address', new RegExp(EMAIL, 'u')],
];

const PLACEHOLDER_PATH = /<[\p{L}\p{N}_-]+>\/(home\/[\p{L}\p{N}._/-]*[\p{L}\p{N}_-])/gu;

const root = process.argv[2] ?? '.';
const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: Infinity }).split('\0').filter(Boolean);

const content = (file) => (lstatSync(file).isSymbolicLink() ? readlinkSync(file) : readFileSync(file, 'utf8'));

const own = new Set(tracked);
const withoutOwnFiles = (line) => line.replace(PLACEHOLDER_PATH, (found, path) => (own.has(path) ? '' : found));

const hits = tracked.flatMap((name) =>
  content(join(root, name))
    .split('\n')
    .flatMap((line, index) => RULES.filter(([, pattern]) => pattern.test(withoutOwnFiles(line))).map(([kind]) => `${name}:${index + 1}: ${kind}`)),
);

if (hits.length) {
  console.error(hits.join('\n'));
  process.exitCode = 1;
}
