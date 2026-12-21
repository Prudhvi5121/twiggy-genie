import assert from 'node:assert/strict';

const baseUrl = process.env.API_URL || 'http://127.0.0.1:4000';

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json();
  return { response, body };
}

async function main() {
  const evalResult = await request('/api/eval/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })
  });
  assert.equal(evalResult.response.ok, true);
  const token = evalResult.body.token;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const forbidden = await request('/api/cart/items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dishId: 'D0002', quantity: 1 })
  });
  assert.equal(forbidden.response.status, 422);

  const allergens = await request('/api/cart/items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dishId: 'D0010', quantity: 1 })
  });
  assert.equal(allergens.response.status, 422);

  const allowed = await request('/api/cart/items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dishId: 'D0001', quantity: 1 })
  });
  assert.equal(allowed.response.status, 201);

  const preview = await request('/api/orders/preview', {
    method: 'POST',
    headers,
    body: '{}'
  });
  assert.equal(preview.response.ok, true);
  const confirmationId = preview.body.confirmationId;

  const placed = await request('/api/orders/place', {
    method: 'POST',
    headers,
    body: JSON.stringify({ confirmationId })
  });
  assert.equal(placed.response.status, 201);

  const reused = await request('/api/orders/place', {
    method: 'POST',
    headers,
    body: JSON.stringify({ confirmationId })
  });
  assert.equal(reused.response.status, 409);

  console.log(JSON.stringify({ authentication: 'passed', dietaryGuardrail: 'passed', allergenGuardrail: 'passed', confirmationReuse: 'passed' }, null, 2));
}

main();
