import { readFileSync } from 'node:fs';

import { LayerError, refuseDuplicateKeys } from './layers.mjs';

const RESULTS = ['pass', 'fail', 'unchecked'];
const HOWS = ['machine', 'reading', 'none'];
const EVIDENCE = ['test', 'screenshot', 'command'];
const RUNS = ['test', 'command'];
const REPORT_FIELDS = ['version', 'pr', 'criteria', 'appRun'];
const CRITERION_FIELDS = ['id', 'text', 'result', 'how', 'evidence'];
const REF_LIMIT = 1000;
const NAME_LIMIT = 40;

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isLine = (value) => isText(value) && !/[\r\n\u2028\u2029]/u.test(value);
const isWebAddress = (value) => isLine(value) && ['http:', 'https:'].includes(URL.parse(value)?.protocol);

const shortName = (name) => (name.length > NAME_LIMIT ? `${name.slice(0, NAME_LIMIT)}… (name cut)` : name);

function unknownFields(value, fields, at, problems) {
  for (const key of Object.keys(value)) if (!fields.includes(key)) problems.push(`${at}${shortName(key)}: is not a field`);
}

function evidenceProblems(evidence, at, problems) {
  if (!isObject(evidence)) return problems.push(`${at}: must be an object or null`);
  unknownFields(evidence, ['type', 'ref'], `${at}.`, problems);
  if (!EVIDENCE.includes(evidence.type)) problems.push(`${at}.type: must be one of ${EVIDENCE.join(', ')}`);
  if (!isLine(evidence.ref)) problems.push(`${at}.ref: must be one line of text`);
  else if (evidence.ref.length > REF_LIMIT) problems.push(`${at}.ref: is longer than ${REF_LIMIT} characters`);
}

function criterionProblems(criterion, at, problems) {
  if (!isObject(criterion)) return problems.push(`${at}: must be an object`);
  const { id, text, result, how, evidence } = criterion;
  unknownFields(criterion, CRITERION_FIELDS, `${at}.`, problems);
  if (!isLine(id)) problems.push(`${at}.id: must be one line of text`);
  if (!isText(text)) problems.push(`${at}.text: must be text`);
  if (!RESULTS.includes(result)) problems.push(`${at}.result: must be one of ${RESULTS.join(', ')}`);
  if (!HOWS.includes(how)) problems.push(`${at}.how: must be one of ${HOWS.join(', ')}`);
  if (evidence !== null) evidenceProblems(evidence, `${at}.evidence`, problems);
  if (result === 'unchecked') {
    if (how !== 'none') problems.push(`${at}.how: an unchecked criterion has "none"`);
    if (evidence !== null) problems.push(`${at}.evidence: an unchecked criterion has null`);
    return;
  }
  if (how === 'none') problems.push(`${at}.how: a ${result} needs "machine" or "reading"`);
  if (result === 'pass' && evidence === null) problems.push(`${at}.evidence: a pass needs evidence`);
  if (how === 'machine' && !RUNS.includes(evidence?.type)) {
    problems.push(`${at}.evidence.type: a machine run needs one of ${RUNS.join(', ')}`);
  }
}

function shapeProblems(report) {
  if (!isObject(report)) return ['report: must be an object'];
  const problems = [];
  const { version, pr, criteria, appRun } = report;
  unknownFields(report, REPORT_FIELDS, '', problems);
  if (version !== 1) problems.push('version: must be 1');
  if (!isLine(pr)) problems.push('pr: must be one line of text');
  if (!Array.isArray(criteria) || criteria.length === 0) problems.push('criteria: must be a list with at least one criterion');
  else criteria.forEach((criterion, index) => criterionProblems(criterion, `criteria[${index}]`, problems));
  if (appRun !== undefined) {
    if (!isObject(appRun)) problems.push('appRun: must be an object');
    else {
      unknownFields(appRun, ['command', 'url'], 'appRun.', problems);
      if (!isLine(appRun.command)) problems.push('appRun.command: must be one line of text');
      if (!isWebAddress(appRun.url)) problems.push('appRun.url: must be an http or https address');
    }
  }
  return problems;
}

function chunkProblems(criteria, chunkCriteria) {
  const expected = new Map(chunkCriteria.map(({ id, text }) => [id, text]));
  if (expected.size === 0 || expected.size !== chunkCriteria.length) {
    throw new Error('the chunk criteria need at least one entry, each with its own id');
  }
  const problems = [];
  const seen = new Set();
  criteria.forEach((criterion, index) => {
    const at = `criteria[${index}]`;
    const { id, text } = isObject(criterion) ? criterion : {};
    if (!isLine(id)) return;
    if (!expected.has(id)) problems.push(`${at}.id: is not a criterion of the chunk`);
    else if (seen.has(id)) problems.push(`${at}.id: is listed twice`);
    else if (text !== expected.get(id)) problems.push(`${at}.text: differs from the chunk's text of "${id}"`);
    seen.add(id);
  });
  for (const id of expected.keys()) if (!seen.has(id)) problems.push(`criteria: "${id}" of the chunk is missing`);
  return problems;
}

export function validateQaReport(report, chunkCriteria) {
  const problems = shapeProblems(report);
  if (Array.isArray(report?.criteria)) problems.push(...chunkProblems(report.criteria, chunkCriteria));
  return { ok: problems.length === 0, problems };
}

function parseReport(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(`cannot read the QA report ${file}: ${error.message}`, { cause: error });
  }
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    throw new Error(`${file}: is not valid JSON`);
  }
  try {
    refuseDuplicateKeys(text, { file, layer: 'QA report' });
  } catch (error) {
    if (error instanceof RangeError) throw new Error(`${file}: is too large to check for keys given twice`, { cause: error });
    if (!(error instanceof LayerError)) throw error;
    const key = JSON.parse(/duplicate key (".*")$/su.exec(error.message)[1]);
    throw new Error(`${file}: the key "${shortName(key)}" is given twice`);
  }
  return report;
}

export function readQaReport(file, chunkCriteria) {
  const report = parseReport(file);
  const { problems } = validateQaReport(report, chunkCriteria);
  if (problems.length > 0) throw new Error(`${file}: ${problems.join('; ')}`);
  return report;
}

function wellFormed(report) {
  const problems = shapeProblems(report);
  if (problems.length > 0) throw new Error(`not a QA report: ${problems.join('; ')}`);
  return report.criteria;
}

export function scoreOf(report) {
  const criteria = wellFormed(report);
  const total = criteria.length;
  const passed = criteria.filter(({ result }) => result === 'pass').length;
  const machineChecked = criteria.filter(({ how }) => how === 'machine').length;
  return { passed, total, machineChecked, confidence: Math.floor((100 * machineChecked) / total) };
}

const named = ({ id, text }) => `${id}: ${text.trim().replace(/\s+/gu, ' ')}`;

export function exitOf(report) {
  const criteria = wellFormed(report);
  return {
    ok: criteria.every(({ result }) => result !== 'fail'),
    needsHim: criteria.filter(({ result }) => result === 'unchecked').map(named),
  };
}

function code(value) {
  const longest = Math.max(0, ...(value.match(/`+/gu) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const pad = longest > 0 ? ' ' : '';
  return `${fence}${pad}${value}${pad}${fence}`;
}

function line(criterion) {
  const { result, how, evidence } = criterion;
  if (result === 'unchecked') return `- NOT CHECKED: ${code(named(criterion))}`;
  const outcome = result === 'pass' ? 'passed' : 'FAILED';
  const way = how === 'machine' ? 'machine run' : 'by reading';
  const proof = evidence ? ` (${evidence.type}: ${code(evidence.ref)})` : '';
  return `- ${outcome} (${way}): ${code(named(criterion))}${proof}`;
}

export function renderQaBlock(report) {
  const { passed, total, confidence } = scoreOf(report);
  const { needsHim } = exitOf(report);
  return [
    `QA: ${passed} of ${total} criteria passed; ${confidence}% checked by a machine run`,
    '',
    ...report.criteria.map(line),
    '',
    ...(needsHim.length > 0 ? ['Needs you:', ...needsHim.map((entry) => `- ${code(entry)}`)] : ['Needs you: nothing']),
  ].join('\n');
}
