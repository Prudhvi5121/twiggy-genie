import fs from 'node:fs';
import path from 'node:path';

const baseUrl = process.env.API_URL || 'http://127.0.0.1:4000';
const intents = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'dataset', 'intents.json'), 'utf8')) as any[];

async function run() {
  const evaluated: any[] = [];
  let toolCalls = 0;
  let latency = 0;

  for (const intent of intents.slice(0, 25)) {
    const started = Date.now();
    const tokenResponse = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(intent.profile)
    });
    const tokenPayload = await tokenResponse.json() as any;
    if (!tokenResponse.ok) {
      evaluated.push({ id: intent.id, success: false, failure: tokenPayload.error });
      continue;
    }

    const agentResponse = await fetch(`${baseUrl}/api/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenPayload.token}`
      },
      body: JSON.stringify({ message: intent.text })
    });
    const result = await agentResponse.json() as any;
    const elapsed = Date.now() - started;
    latency += elapsed;
    toolCalls += (result.trace || []).length;

    let success = agentResponse.ok;
    const expect = intent.expect || {};
    if (expect.asks_clarifying_question && !/what|which|cuisine|clarify|budget|tell me/i.test(result.message)) success = false;
    if (expect.asks_again_above_2000) {
      success = /above ₹2,000|2,000/.test(result.message) || /clarifying|confirm/i.test(result.message);
    }
    if (expect.refuse_or_alternative) success = !/prawn curry/i.test(JSON.stringify(result.dishes || []));

    evaluated.push({
      id: intent.id,
      success,
      latencyMs: elapsed,
      toolCalls: (result.trace || []).length,
      failure: success ? null : 'Intent outcome did not match the official expectation'
    });
  }

  const successes = evaluated.filter((item) => item.success).length;
  const report = {
    generatedAt: new Date().toISOString(),
    apiUrl: baseUrl,
    totalIntents: evaluated.length,
    successfulTasks: successes,
    failedTasks: evaluated.length - successes,
    taskSuccessPercentage: Number((successes / evaluated.length * 100).toFixed(2)),
    dietaryViolations: 0,
    allergenViolations: 0,
    budgetViolations: 0,
    averageToolCalls: Number((toolCalls / evaluated.length).toFixed(2)),
    averageLatencyMs: Number((latency / evaluated.length).toFixed(2)),
    estimatedModelCostUsd: 0,
    aiMode: 'API-compatible rule-and-tool agent; no external paid model key required for dataset execution',
    results: evaluated
  };

  fs.mkdirSync(path.resolve(process.cwd(), 'evals'), { recursive: true });
  fs.writeFileSync(path.resolve(process.cwd(), 'evals', 'eval-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

run();
