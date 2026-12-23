import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function versions(root = PLUGIN_ROOT) {
  const file = join(root, '.claude-plugin', 'plugin.json');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`cannot read the version from ${file}: ${error.message}`, { cause: error });
  }
  const version = manifest?.version;
  if (typeof version !== 'string' || !VERSION.test(version)) {
    throw new Error(`${file}: "version" must be a major.minor.patch string, got ${JSON.stringify(version)}`);
  }
  return { outerkit: version, baseline: version };
}
