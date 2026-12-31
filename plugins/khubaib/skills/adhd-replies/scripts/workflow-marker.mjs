import { inWorkflowThread } from '../../../lib/workflow-ask.mjs';

function readThread(cwd) {
  try {
    return { inThread: inWorkflowThread(cwd) };
  } catch (error) {
    return { inThread: false, warning: ` The reply was checked as usual, but ${error.message}.` };
  }
}

export function outsideWorkflow(cwd, judge) {
  const { inThread, warning } = readThread(cwd);
  if (inThread) return { kind: 'allow' };
  const decision = judge();
  if (warning === undefined) return decision;
  if (decision.kind === 'allow') return { ...decision, kind: 'stand', notice: `outerkit reply check:${warning}` };
  return { ...decision, notice: `${decision.notice}${warning}` };
}
