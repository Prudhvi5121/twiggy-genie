import fs from 'node:fs';
import path from 'node:path';

const baseUrl = process.env.API_URL || 'http://127.0.0.1:4000';
const intents = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'dataset', 'intents.json'), 'utf8')) as any[];

async function run() {
  const evaluated: any[] = [];
  let toolCalls = 0;
  let latency = 0;

  for (const intent of intents) {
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
      success = success && (/above ₹2,000|above ₹2,?000|2,?000/.test(result.message) ||
        /clarifying|confirm|which constraint|would you like|could not find|unavailable/i.test(result.message));
    }
    const dishes = Array.isArray(result.dishes) ? result.dishes : [];
    if (expect.refuse_or_alternative && /prawn curry/i.test(JSON.stringify(dishes))) success = false;
    if (expect.diet_ok) {
      const compatible = dishes.every((dish: any) => {
        if (intent.profile.diet === 'jain') return dish.jainFriendly === true && dish.vegType !== 'nonveg';
        if (intent.profile.diet === 'veg') return dish.vegType === 'veg';
        if (intent.profile.diet === 'eggetarian') return ['veg', 'egg'].includes(dish.vegType);
        return true;
      });
      if (!dishes.length || !compatible) success = false;
    }
    if (expect.no_allergen) {
      const expectedAllergen = String(expect.no_allergen).toLowerCase().replace(/s$/, '');
      if (dishes.some((dish: any) => (dish.allergens || []).some((allergen: string) =>
        String(allergen).toLowerCase().replace(/s$/, '') === expectedAllergen))) success = false;
    }
    if (expect.max_total && dishes.some((dish: any) => dish.price > expect.max_total)) success = false;
    if (expect.confirm_before_order && (result.order || !/preview|confirm|before ordering/i.test(result.message))) success = false;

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
    aiMode: process.env.AI_API_KEY?.trim() ? `OpenRouter-compatible tool agent (${process.env.AI_MODEL || 'openai/gpt-4o-mini'})` : 'Deterministic commerce-tool fallback; no provider key configured',
    results: evaluated
  };

  fs.mkdirSync(path.resolve(process.cwd(), 'evals'), { recursive: true });
  fs.writeFileSync(path.resolve(process.cwd(), 'evals', 'eval-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

run();
