import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { analyze } from './lint-disable-hook.mjs';

const script = fileURLToPath(new URL('./lint-disable-hook.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'lint-disable-'));
const state = join(root, 'state');
after(() => rmSync(root, { recursive: true, force: true }));

const run = (input, args = ['--tool', 'claude'], path = script) =>
  spawnSync(process.execPath, [path, ...args], {
    encoding: 'utf8',
    env: { ...process.env, OUTERKIT_STATE_DIR: state },
    input: typeof input === 'string' ? input : JSON.stringify(input),
  });

let count = 0;
const file = (content, name = 'a.ts') => {
  const dir = join(root, `f${(count += 1)}`);
  mkdirSync(dir);
  if (content !== null) writeFileSync(join(dir, name), content);
  return { dir, path: join(dir, name) };
};

const write = (content, before = null, name = 'a.ts') => {
  const { dir, path } = file(before, name);
  return run({ cwd: dir, tool_name: 'Write', tool_input: { file_path: path, content } });
};

const edit = (before, old_string, new_string, extra = {}, name = 'a.ts') => {
  const { dir, path } = file(before, name);
  return run({ cwd: dir, tool_name: 'Edit', tool_input: { file_path: path, old_string, new_string, ...extra } });
};

const reasonOf = (result) => {
  assert.equal(result.status, 0, result.stderr);
  const out = JSON.parse(result.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, 'deny');
  return out.permissionDecisionReason;
};

const allows = (result) => {
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
};

const added = [
  ['eslint-disable', '/* eslint-disable */\nx();\n'],
  ['eslint-disable-line', 'x(); // eslint-disable-line\n'],
  ['eslint-disable-line without a space', 'x(); //eslint-disable-line\n'],
  ['eslint-disable-next-line', '// eslint-disable-next-line\nx();\n'],
  ['eslint-disable-next-line with a rule and a reason', '// eslint-disable-next-line no-x -- why\nx();\n'],
  ['a block disable over lines', '/*\n  eslint-disable\n*/\nx();\n'],
  ['extra spaces', '/*    eslint-disable    */\nx();\n'],
  ['a rule set to off', '/* eslint no-x: off */\nx();\n'],
  ['a rule set to 0', '/* eslint no-x: 0 */\nx();\n'],
  ['a rule set over lines', '/* eslint\n no-x: off */\nx();\n'],
  ['eslint with no space before the rule', '/*eslint no-x:off*/\nx();\n'],
  ['eslint-enable', '/* eslint-enable */\nx();\n'],
  ['global', '/* global x */\nx();\n'],
  ['globals', '/* globals x:writable */\nx();\n'],
  ['exported', '/* exported x */\nvar x;\n'],
  ['a directive with nothing after it', '/*exported*/\n'],
  ['eslint-env', '/* eslint-env node */\nx();\n'],
];

const inert = [
  ['a string', 'const s = "/* eslint-disable */";\n'],
  ['a template', 'const s = `// eslint-disable-line`;\n'],
  ['upper case', '/* ESLINT-DISABLE */\nx();\n'],
  ['mixed case', '/* ESLint no-x: off */\nx();\n'],
  ['a line comment that configures nothing', '// eslint no-x: off\n// global x\nx();\n'],
  ['a doc comment', '/** eslint no-x: off */\nx();\n'],
  ['a comment that names the words later', '// no eslint-disable here\n/* the global x */\n'],
  ['a word that only starts like a directive', '/* globalThis is used */\n/* eslint.config.mjs */\n/* exportedNames */\n'],
  ['an html-only directive in a script file', '/* eslint-skip */\n'],
  ['other suppressions, which the no-workarounds guard holds', '// @ts-ignore\n// @ts-expect-error\nx();\n'],
];

describe('an edit that adds a disable comment', () => {
  for (const [name, text] of added) {
    it(`is denied: ${name}`, () => {
      assert.match(reasonOf(write(text)), /outerkit no-lint-disables/);
    });
  }

  for (const [name, text] of inert) {
    it(`passes: ${name}`, () => {
      allows(write(text));
    });
  }

  it('names the file, the line and the comment', () => {
    assert.match(reasonOf(write('a();\n\nb(); // eslint-disable-line no-x\n')), /\na\.ts:3 \/\/ eslint-disable-line no-x\n?$/);
  });

  for (const name of ['a.tsx', 'a.jsx', 'a.js', 'a.mjs', 'a.cjs', 'a.mts', 'a.cts', 'a.d.ts', 'a.test.ts', 'a.config.js', 'a.min.js', 'a.json', 'a.jsonc', 'a.json5', 'A.TS']) {
    it(`is denied in ${name}`, () => {
      reasonOf(write('/* eslint-disable */\n', null, name));
    });
  }

  it('is denied in a generated folder', () => {
    const { dir } = file(null);
    reasonOf(run({ cwd: dir, tool_name: 'Write', tool_input: { file_path: join(dir, 'node_modules', 'a.js'), content: '// @generated\n/* eslint-disable */\n' } }));
  });

  it('passes in a file no linter reads', () => {
    allows(write('/* eslint-disable */\n<!-- eslint-disable -->\n', null, 'a.txt'));
    allows(write('# eslint-disable\n', null, 'a.sh'));
    for (const name of ['notjs', 'a.mjson', 'amd', 'vue']) allows(write('/* eslint-disable */\n<!-- eslint-disable -->\n', null, name));
  });

  it('is denied as a JSX comment', () => {
    reasonOf(write('const a = (\n  <p>\n    {/* eslint-disable-next-line */}\n  </p>\n);\n', null, 'a.tsx'));
  });

  it('is denied in the template and in the script of a .vue file', () => {
    reasonOf(write('<template>\n  <!-- eslint-disable -->\n  <p />\n</template>\n', null, 'a.vue'));
    reasonOf(write('<template>\n  <!-- eslint-disable-next-line vue/x -->\n  <p />\n</template>\n', null, 'a.vue'));
    reasonOf(write('<template><p /></template>\n<script setup lang="ts">\n// eslint-disable-next-line\nx();\n</script>\n', null, 'a.vue'));
    reasonOf(write('<script>\nx();\n</script>\n<script setup>\n/* eslint no-x: off */\n</script>\n', null, 'a.vue'));
  });

  it('passes .vue text that is not a comment', () => {
    allows(write('<template><p>eslint-disable // eslint-disable</p></template>\n<script>\nconst s = "<b>";\n</script>\n', null, 'a.vue'));
  });

  it('is denied in markdown, as a comment or inside a code block', () => {
    for (const text of [
      '<!-- eslint-disable -->\n\n```js\nx();\n```\n',
      '<!-- eslint-skip -->\n```js\nx();\n```\n',
      '<!-- eslint no-x: off -->\n```js\nx();\n```\n',
      '<!-- global x -->\n```js\nx();\n```\n',
      '- item\n\n      ~~~~ts title\n      // eslint-disable-line\n      ~~~~\n',
      '```jsx\n// eslint-disable-next-line\nx();\n```\n',
      '```javascript\n/* eslint-disable */\n',
      '```vue\n<!-- eslint-disable -->\n```\n',
      '<!-- eslint-disable\n',
      'text\n```typescript\nx(); // eslint-disable-line\n```\n',
    ]) {
      reasonOf(write(text, null, 'a.md'));
    }
  });

  it('passes markdown that only writes about disables', () => {
    for (const text of [
      'Never write `<!-- eslint-disable -->` or // eslint-disable in code.\n',
      '/* eslint-disable */\n',
      '```sh\ngrep "// eslint-disable" .\n```\n',
      '```\n<!-- eslint-disable -->\n```\n',
      '```html\n<!-- eslint-disable -->\n```\n',
      '```text\n// eslint-disable\n```\n',
      '```jsonl\n// eslint-disable\n```\n',
    ]) {
      allows(write(text, null, 'a.md'));
    }
  });

  it('lists the comments in the order of the file', () => {
    assert.match(reasonOf(write('```js\n// eslint-disable-line\n```\n\n<!-- eslint-disable -->\n', null, 'a.md')), /a\.md:2 [^\n]*\n[^\n]*a\.md:5 /);
  });

  it('counts markdown lines past a code block', () => {
    assert.match(reasonOf(write('```js\nx();\n```\n\n<!-- eslint-disable -->\n', null, 'a.md')), /a\.md:5 /);
    assert.match(reasonOf(write('# t\n\n```js\nx();\n// eslint-disable-line\n```\n', null, 'a.md')), /a\.md:5 /);
  });
});

describe('ordinary HTML comments', () => {
  const ordinary = ['<!-- global nav -->', '<!-- exported from Figma -->', '<!-- eslint config is at the root -->', '<!-- global settings -->', '<!-- eslint-env -->', '<!-- eslint-skip -->'];

  it('pass in a .vue file', () => {
    for (const comment of ordinary) allows(write(`<template>\n  ${comment}\n  <p />\n</template>\n`, null, 'a.vue'));
  });

  it('pass in markdown unless a fence follows', () => {
    for (const comment of ordinary) allows(write(`${comment}\n\n# Title\n\n\`\`\`js\nx();\n\`\`\`\n`, null, 'a.md'));
    for (const comment of ordinary) allows(write(`text\n\n${comment}\n`, null, 'a.md'));
  });

  it('are denied directly before a fence, through blank lines and other comments', () => {
    for (const comment of ['<!-- global x -->', '<!-- eslint no-x: off -->', '<!-- eslint-skip -->']) {
      reasonOf(write(`${comment}\n\n<!-- note -->\n\n\`\`\`js\nx();\n\`\`\`\n`, null, 'a.md'));
      reasonOf(write(`- item\n\n  ${comment}\n  \`\`\`js\n  x();\n  \`\`\`\n`, null, 'a.md'));
    }
  });

  it('are denied for a disable or an enable anywhere', () => {
    for (const name of ['a.md', 'a.vue']) {
      reasonOf(write('<!-- eslint-enable -->\n\ntext\n', null, name));
      reasonOf(write('<!-- eslint-disable -->\n\ntext\n', null, name));
    }
  });

  it('are not read inside a vue script string', () => {
    allows(write("<script>\nconst s = '<!-- eslint-disable -->';\n</script>\n", null, 'a.vue'));
  });
});

describe('markdown code', () => {
  const passes = (text) => allows(write(text, null, 'a.md'));
  const denied = (text) => reasonOf(write(text, null, 'a.md'));

  it('in a span of any length is not a comment', () => {
    passes('Write ``<!-- eslint-disable -->`` never.\n');
    passes('Write ``a ` <!-- eslint-disable -->`` never.\n');
    passes('a ` span\nover lines <!-- eslint-disable --> ` end\n');
  });

  it('in a block indented by four spaces is not a comment', () => {
    passes('text\n\n    <!-- eslint-disable -->\n\n    <!-- eslint-disable -->\n');
    passes('\t<!-- eslint-disable -->\n');
    passes('text\n\n    ```js\n    // eslint-disable\n    ```\n');
    passes('```sh\nls\n```\n    <!-- eslint-disable -->\n');
  });

  it('in an indented block ends where the block does', () => {
    passes('text\n```sh\nls\n```\n    <!-- eslint-disable -->\n');
    passes('text\n\n    x\n    <!-- eslint-disable -->\n');
    passes('- item\n\ntext\n\n    <!-- eslint-disable -->\n');
    passes('a\n\nb\n\n``<!-- eslint-disable -->``\n');
    denied('- item\nlazy\n\n    <!-- eslint-disable -->\n');
    denied('    x\ntext\n    <!-- eslint-disable -->\n');
    denied('a ` stray\r\n\r\ntext <!-- eslint-disable --> ` b\r\n');
  });

  it('does not hide a real comment', () => {
    denied('a ` stray\n\n<!-- eslint-disable -->\n\n` b\n');
    denied('a ` stray\n<!-- eslint-disable -->\n` b\n');
    denied('a \\` escaped <!-- eslint-disable --> ` b\n');
    denied('a `` b ` <!-- eslint-disable -->\n');
    denied('<!-- ` --> <!-- eslint-disable --> `\n');
    denied('- item\n\n    <!-- eslint-disable -->\n');
    denied('text\n    <!-- eslint-disable -->\n');
    denied('- item\n\ntext\n    continued <!-- eslint-disable -->\n');
    denied('```js\nf(() => {\n\n    // eslint-disable-line\n});\n```\n');
    denied('```x``` <!-- eslint-disable -->\n');
    denied('```js\r\nx();\r\n```\r\n\r\n<!-- eslint-disable -->\r\n');
  });

  it('is read in time on a line of 100,000 backticks', () => {
    for (const line of ['`'.repeat(100000), '` '.repeat(100000), `${'`'.repeat(100000)}x\``]) {
      const start = Date.now();
      assert.deepEqual(analyze(line, 'a.md'), []);
      assert.ok(Date.now() - start < 3000, `${Date.now() - start} ms`);
    }
  });
});

describe('a disable with fewer rules than before', () => {
  it('passes', () => {
    allows(write('/* eslint-disable no-a */\n', '/* eslint-disable no-a, no-b */\n'));
    allows(write('/* eslint-disable no-a -- new */\n', '/* eslint-disable no-a -- old */\n'));
    allows(write('/* eslint-disable -- new */\n', '/* eslint-disable -- old */\n'));
    allows(write('x(); // eslint-disable-line no-b -- why\n', 'x(); // eslint-disable-line no-a, no-b -- why\n'));
  });

  it('is denied when a rule is new, or every rule is', () => {
    reasonOf(write('/* eslint-disable no-a, no-c */\n', '/* eslint-disable no-a, no-b */\n'));
    reasonOf(write('/* eslint-disable */\n', '/* eslint-disable no-a */\n'));
    reasonOf(write('/* eslint-disable -- why */\n', '/* eslint-disable no-a */\n'));
    reasonOf(write('// eslint-disable-line no-a\n', '// eslint-disable-next-line no-a\n'));
  });

  it('names a new comment once however many rules it lists', () => {
    assert.equal(reasonOf(write('/* eslint-disable no-a, no-b */\n')).match(/a\.ts:1 /g).length, 1);
  });
});

describe('the text before and after an edit', () => {
  const old = 'const a = 1; // eslint-disable-line\nconst b = 2;\n';

  it('lets a Write keep, move or remove an old disable', () => {
    allows(write(old, old));
    allows(write('const b = 2;\nconst a = 1; // eslint-disable-line\n', old));
    allows(write('const a = 1;\n', old));
  });

  it('denies a Write that adds a second copy of an old disable', () => {
    reasonOf(write(`${old}x(); // eslint-disable-line\n`, old));
  });

  it('denies an old disable turned into a wider one', () => {
    reasonOf(write('/* eslint-disable no-a, no-b */\n', '/* eslint-disable no-a */\n'));
    reasonOf(write('/* eslint-disable */\n', '// eslint-disable\n'));
  });

  it('passes an Edit that changes the code beside an old disable', () => {
    allows(edit(old, 'const a = 1;', 'const a = 3;'));
  });

  it('passes an Edit that removes a disable', () => {
    allows(edit(old, ' // eslint-disable-line', ''));
  });

  it('denies an Edit that adds one', () => {
    reasonOf(edit(old, 'const b = 2;', 'const b = 2; // eslint-disable-line'));
  });

  it('denies an Edit that completes a disable out of an old comment', () => {
    reasonOf(edit('// TODO\nx();\n', 'TODO', 'eslint-disable-next-line'));
  });

  it('reads the whole file, so an edit inside a template passes', () => {
    allows(edit('const s = `\nhere\n`;\n', 'here', '// eslint-disable-line'));
  });

  it('denies an Edit that turns a string into a comment', () => {
    reasonOf(edit('const s = "/* eslint-disable */";\n', 'const s = "/* eslint-disable */";', '/* eslint-disable */'));
  });

  it('applies replace_all to every match', () => {
    reasonOf(edit('const s = `\nMARK\n`;\nMARK\n', 'MARK', '// eslint-disable-line', { replace_all: true }));
    reasonOf(edit('// TODO\n// keep\n', 'keep', 'eslint-disable', { replace_all: true }));
    allows(edit('x(); // eslint-disable-line\ny();\n', 'x', 'z', { replace_all: true }));
    reasonOf(edit('a(1); // eslint-disable-line\nb(1);\n', '(1);', '(1); // eslint-disable-line', { replace_all: true }));
  });

  it('changes only the first match without replace_all', () => {
    reasonOf(edit('MARK\nconst s = `\nMARK\n`;\n', 'MARK', '// eslint-disable-line'));
    allows(edit('const s = `\nMARK\n`;\nMARK\n', 'MARK', '// eslint-disable-line'));
  });

  it('keeps dollar signs in the new text as written', () => {
    allows(edit('const s = 1;\n// eslint-disable-line\n', '1', '"$\'"'));
  });

  it('judges the fragments when the old text is not in the file', () => {
    reasonOf(edit('a();\n', 'missing', '// eslint-disable-line'));
    allows(edit('a();\n', '// eslint-disable-line', '// eslint-disable-line\nb();'));
  });

  it('judges the fragments of a file that does not exist', () => {
    reasonOf(edit(null, 'a', '// eslint-disable-line'));
    reasonOf(edit(null, '', '// eslint-disable-line'));
  });

  it('works outside a repository, with a relative path', () => {
    const { dir } = file('a();\n');
    reasonOf(run({ cwd: dir, tool_name: 'Edit', tool_input: { file_path: 'a.ts', old_string: 'a();', new_string: 'a(); // eslint-disable-line' } }));
    allows(run({ cwd: dir, tool_name: 'Edit', tool_input: { file_path: 'a.ts', old_string: 'a();', new_string: 'b();' } }));
  });

  it('reads the file through the folder the session is in', () => {
    const { dir } = file(old);
    allows(run({ cwd: dir, tool_name: 'Write', tool_input: { file_path: 'a.ts', content: old } }));
  });
});

describe('the hook itself', () => {
  const call = { cwd: root, tool_name: 'Write', tool_input: { file_path: join(root, 'n.ts'), content: '/* eslint-disable */\n' } };

  it('leaves other tools alone', () => {
    allows(run({ cwd: root, tool_name: 'Bash', tool_input: { command: 'echo "// eslint-disable"' } }));
  });

  it('answers the same with no --tool, and through a symlink', () => {
    reasonOf(run(call, []));
    const link = join(root, 'link.mjs');
    symlinkSync(script, link);
    reasonOf(run(call, [], link));
  });

  const faults = [
    ['input that is not JSON', 'nope'],
    ['input that is not an object', '[]'],
    ['a call with no file_path', { tool_name: 'Write', tool_input: { content: 'x' } }],
    ['a Write with no content', { tool_name: 'Write', tool_input: { file_path: 'a.ts' } }],
    ['an Edit with no old_string', { tool_name: 'Edit', tool_input: { file_path: 'a.ts', new_string: 'x' } }],
    ['an Edit with no new_string', { tool_name: 'Edit', tool_input: { file_path: 'a.ts', old_string: 'x' } }],
  ];

  for (const [name, input] of faults) {
    it(`blocks on ${name}`, () => {
      const result = run(input);
      assert.equal(result.status, 2);
      assert.match(result.stderr, /outerkit no-lint-disables failed, so the edit is blocked: /);
    });
  }

  it('blocks a call with missing text in a file no linter reads', () => {
    const result = run({ cwd: root, tool_name: 'Write', tool_input: { file_path: 'a.txt' } });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /the call has no content/);
  });

  it('blocks on a path it cannot read', () => {
    const { dir } = file(null);
    mkdirSync(join(dir, 'd.ts'));
    const result = run({ cwd: dir, tool_name: 'Write', tool_input: { file_path: 'd.ts', content: 'x' } });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /EISDIR/);
  });

  it('blocks on an unknown --tool', () => {
    const result = run(call, ['--tool', 'nobody']);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /nobody/);
  });

  it('logs the decision with no text of the file', () => {
    rmSync(state, { recursive: true, force: true });
    reasonOf(run(call));
    const log = readFileSync(join(state, 'events.jsonl'), 'utf8');
    const entry = JSON.parse(log);
    assert.deepEqual([entry.hook, entry.event, entry.decision, entry.rule, entry.tool], ['lint-disable-hook', 'PreToolUse', 'deny', 'lint-disable', 'claude']);
    assert.ok(!log.includes('eslint'));
  });

  it('exports its analysis', () => {
    assert.deepEqual(analyze('/* eslint-disable */\n', 'a.ts').map((v) => [v.rule, v.line]), [['lint-disable', 1]]);
    assert.deepEqual(analyze('/* eslint-disable */\n', 'a.txt'), []);
  });
});
