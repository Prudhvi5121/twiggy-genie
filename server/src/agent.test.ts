import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  emptyAgentState, extractConstraints, hasFoodIntent, inferDishQuery, prioritizeMainMeals,
  resolveDishReference, runToolCallingAgent, shouldPreferMainMeals, strictestDiet
} from './agent';

describe('meal recommendations', () => {
  it('puts main dishes before snacks and desserts for meal requests', () => {
    const dishes = [
      { name: 'Chocolate Brownie' },
      { name: 'Medu Vada' },
      { name: 'Rasmalai' },
      { name: 'Idli Sambar' },
      { name: 'Bhel Puri' },
      { name: 'Peanut Chikki (Special)' },
      { name: 'Paneer Biryani' }
    ];

    assert.deepEqual(
      prioritizeMainMeals(dishes, 'Show vegetarian meals under ₹300', (dish) => dish.name)
        .map((dish) => dish.name),
      ['Idli Sambar', 'Paneer Biryani']
    );
    assert.deepEqual(prioritizeMainMeals(dishes, 'Show vegetarian food', (dish) => dish.name), dishes);
    assert.equal(shouldPreferMainMeals('make it spicy', true), true);
    assert.equal(shouldPreferMainMeals('show me desserts', true), false);
    assert.equal(shouldPreferMainMeals('find Bhel Puri', true), false);
    assert.equal(shouldPreferMainMeals('find Peanut Chikki', true), false);
    assert.equal(hasFoodIntent('meals under 300'), true);
  });
});

describe('persistent conversational constraints', () => {
  it('retains diet, allergens, budget, and ETA across follow-ups', () => {
    const first = extractConstraints(
      'Vegetarian food under ₹300, no peanuts, arriving in 30 minutes',
      emptyAgentState().constraints
    );
    const followUp = extractConstraints('Make it spicy', first);

    assert.equal(followUp.diet, 'veg');
    assert.equal(followUp.maxPrice, 300);
    assert.equal(followUp.maxEtaMinutes, 30);
    assert.ok(followUp.excludedAllergens.includes('peanut'));
    assert.ok(followUp.preferences.includes('spicy'));
    const rootRestriction = extractConstraints('No onion, garlic, or root vegetables', followUp);
    assert.ok(rootRestriction.excludedIngredients.includes('onion'));
    assert.ok(rootRestriction.excludedIngredients.includes('garlic'));
    assert.ok(rootRestriction.excludedIngredients.includes('root vegetables'));
  });

  it('does not loosen a stricter profile diet and resolves only available ordinals', () => {
    assert.equal(strictestDiet('veg', 'nonveg'), 'veg');
    const dishes = [{ id: 'D0001', name: 'Dosa' }, { id: 'D0002', name: 'Idli' }];
    assert.equal(resolveDishReference('add the second one', dishes), 'D0002');
    assert.equal(resolveDishReference('add that one', dishes), undefined);
  });

  it('distinguishes a dish name from a restaurant cuisine filter', () => {
    assert.equal(inferDishQuery('order 10 paneer biryanis for the office'), 'paneer biryani');
    assert.equal(extractConstraints('chicken biryani for two', emptyAgentState().constraints).cuisine, undefined);
  });
});

describe('bounded model tool orchestration', () => {
  it('executes identical tool calls once and returns a trace for the duplicate', async () => {
    let providerRound = 0;
    let executions = 0;
    const response = (payload: unknown) => new Response(JSON.stringify(payload), { status: 200 });
    const result = await runToolCallingAgent({
      apiKey: 'test-key',
      model: 'test-model',
      systemPrompt: 'test',
      history: [{ role: 'user', content: 'add the dish' }],
      tools: [],
      executeTool: async () => ({ ok: ++executions }),
      fetcher: async () => {
        providerRound += 1;
        if (providerRound === 1) {
          return response({ choices: [{ message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              { id: 'call-1', type: 'function', function: { name: 'add_to_cart', arguments: '{"dishId":"D0001"}' } },
              { id: 'call-2', type: 'function', function: { name: 'add_to_cart', arguments: '{"dishId":"D0001"}' } }
            ]
          } }] });
        }
        return response({ choices: [{ message: { role: 'assistant', content: 'Added once.' } }] });
      }
    });

    assert.equal(executions, 1);
    assert.deepEqual(result.trace.map((item) => item.status), ['complete', 'deduplicated']);
    assert.equal(result.message, 'Added once.');
  });

  it('returns tool failures to the model and reports provider HTTP failures', async () => {
    let secondRequestBody: Record<string, any> | undefined;
    let round = 0;
    const result = await runToolCallingAgent({
      apiKey: 'test-key',
      model: 'test-model',
      systemPrompt: 'test',
      history: [{ role: 'user', content: 'find food' }],
      tools: [],
      executeTool: async () => { throw new Error('Restaurant not found'); },
      fetcher: async (_input, init) => {
        round += 1;
        if (round === 1) {
          return new Response(JSON.stringify({ choices: [{ message: {
            role: 'assistant',
            content: null,
            tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'get_menu', arguments: '{"restaurantId":"missing"}' } }]
          } }] }), { status: 200 });
        }
        secondRequestBody = JSON.parse(String(init?.body)) as Record<string, any>;
        return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'That restaurant is unavailable.' } }] }), { status: 200 });
      }
    });

    assert.equal(result.trace[0].status, 'error');
    assert.match(JSON.stringify(secondRequestBody?.messages), /Restaurant not found/);
    assert.equal(result.message, 'That restaurant is unavailable.');

    await assert.rejects(() => runToolCallingAgent({
      apiKey: 'test-key',
      model: 'test-model',
      systemPrompt: 'test',
      history: [{ role: 'user', content: 'hello' }],
      tools: [],
      executeTool: async () => ({}),
      fetcher: async () => new Response('', { status: 401 })
    }), /HTTP 401/);
  });

  it('stops after the configured tool-call round limit', async () => {
    await assert.rejects(() => runToolCallingAgent({
      apiKey: 'test-key',
      model: 'test-model',
      systemPrompt: 'test',
      history: [{ role: 'user', content: 'find food' }],
      tools: [],
      maxRounds: 1,
      executeTool: async () => ({}),
      fetcher: async () => new Response(JSON.stringify({ choices: [{ message: {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'view_cart', arguments: '{}' } }]
      } }] }), { status: 200 })
    }), /maximum number of tool-call rounds/);
  });
});
