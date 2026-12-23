import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const baseUrl = process.env.API_URL || 'http://127.0.0.1:4000';

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const body = await response.json();
  return { response, body };
}

async function main() {
  const demo = await request('/api/auth/demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}'
  });
  assert.equal(demo.response.ok, true);
  assert.equal(demo.body.user.email, 'demo@twiggy.local');
  assert.equal(demo.body.user.role, 'student');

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

  const updated = await request('/api/cart/items/D0001', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ quantity: 2 })
  });
  assert.equal(updated.response.ok, true);
  assert.equal(updated.body.items[0].quantity, 2);

  const invalidQuantityTarget = await request('/api/cart/items/D9999', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ quantity: 1 })
  });
  assert.equal(invalidQuantityTarget.response.status, 404);

  const removed = await request('/api/cart/items/D0001', { method: 'DELETE', headers });
  assert.equal(removed.response.ok, true);
  assert.equal(removed.body.items.length, 0);

  const invalidDish = await request('/api/cart/items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dishId: 'D9999', quantity: 1 })
  });
  assert.equal(invalidDish.response.status, 404);

  await request('/api/cart/items', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dishId: 'D0001', quantity: 1 })
  });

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

  const conversationToken = await request('/api/eval/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })
  });
  const conversationHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${conversationToken.body.token}`
  };
  const conversationId = crypto.randomUUID();
  const firstRequestId = crypto.randomUUID();
  const firstTurn = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({
      conversationId,
      requestId: firstRequestId,
      message: 'Find vegetarian food under ₹500, no peanuts'
    })
  });
  assert.equal(firstTurn.response.ok, true);
  assert.ok(firstTurn.body.dishes?.length > 0);
  assert.ok(firstTurn.body.dishes.every((dish: any) => dish.vegType === 'veg' && !(dish.allergens || []).includes('peanut')));

  const followUpId = crypto.randomUUID();
  const followUp = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({ conversationId, requestId: followUpId, message: 'Make it spicy' })
  });
  assert.equal(followUp.response.ok, true);
  assert.ok(followUp.body.dishes?.length > 0);
  assert.ok(followUp.body.dishes.every((dish: any) => dish.vegType === 'veg' && !(dish.allergens || []).includes('peanut')));

  const addFirstId = crypto.randomUUID();
  const addFirst = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({ conversationId, requestId: addFirstId, message: 'Add the first one' })
  });
  assert.equal(addFirst.response.ok, true);
  assert.equal(addFirst.body.cart.items.length, 1);
  const replayed = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({ conversationId, requestId: addFirstId, message: 'Add the first one' })
  });
  assert.equal(replayed.response.ok, true);
  assert.equal(replayed.body.cart.items[0].quantity, 1);

  const setQuantity = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({
      conversationId,
      requestId: crypto.randomUUID(),
      message: 'Make it two'
    })
  });
  assert.equal(setQuantity.response.ok, true);
  assert.equal(setQuantity.body.cart.items[0].quantity, 2);

  const previewTurn = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({
      conversationId,
      requestId: crypto.randomUUID(),
      message: 'Preview my order'
    })
  });
  assert.equal(previewTurn.response.ok, true);
  assert.ok(previewTurn.body.preview?.confirmationId);
  assert.ok(previewTurn.body.preview.total > 0);

  const confirmationTurn = await request('/api/agent/chat', {
    method: 'POST',
    headers: conversationHeaders,
    body: JSON.stringify({
      conversationId,
      requestId: crypto.randomUUID(),
      message: 'Confirm and place'
    })
  });
  assert.equal(confirmationTurn.response.ok, true);
  assert.equal(confirmationTurn.body.order?.status, 'PLACED');

  const restored = await request(`/api/agent/conversations/${conversationId}`, { headers: conversationHeaders });
  assert.equal(restored.response.ok, true);
  assert.ok(restored.body.messages.length >= 10);

  const ingredientProfile = await request('/api/eval/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ diet: 'jain', allergens: [], city: 'Bengaluru', budget: 500 })
  });
  const ingredientHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${ingredientProfile.body.token}`
  };
  const ingredientConversationId = crypto.randomUUID();
  const ingredientRequest = await request('/api/agent/chat', {
    method: 'POST',
    headers: ingredientHeaders,
    body: JSON.stringify({
      conversationId: ingredientConversationId,
      requestId: crypto.randomUUID(),
      message: 'Find Jain food without onion, garlic, or root vegetables'
    })
  });
  assert.equal(ingredientRequest.response.ok, true);
  assert.match(ingredientRequest.body.safetyWarnings.join(' '), /not documented/i);
  const restrictedAdd = await request('/api/agent/chat', {
    method: 'POST',
    headers: ingredientHeaders,
    body: JSON.stringify({
      conversationId: ingredientConversationId,
      requestId: crypto.randomUUID(),
      message: 'Add the first one'
    })
  });
  assert.equal(restrictedAdd.response.ok, true);
  assert.match(restrictedAdd.body.message, /cannot be verified/i);
  const restrictedCart = await request('/api/cart', { headers: ingredientHeaders });
  assert.equal(restrictedCart.body.items.length, 0);

  const initialize = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: {
      ...conversationHeaders,
      Accept: 'application/json, text/event-stream'
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'twiggy-genie-tests', version: '1.0.0' }
      }
    })
  });
  const initializeBody = await initialize.text();
  assert.equal(initialize.ok, true);
  assert.match(initializeBody, /twiggy-genie/);
  assert.match(initializeBody, /protocolVersion/);

  const toolList = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: {
      ...conversationHeaders,
      Accept: 'application/json, text/event-stream'
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
  });
  const toolListBody = await toolList.text();
  assert.equal(toolList.ok, true);
  for (const tool of ['search_restaurants', 'get_menu', 'add_to_cart', 'update_cart_item', 'preview_order', 'place_order']) {
    assert.ok(toolListBody.includes(tool), `MCP tools/list should include ${tool}`);
  }

  console.log(JSON.stringify({
    authentication: 'passed',
    demoAuthentication: 'passed',
    dietaryGuardrail: 'passed',
    allergenGuardrail: 'passed',
    cartUpdateRemoveAndInvalidId: 'passed',
    confirmationReuse: 'passed',
    persistentConversationAndRestrictions: 'passed',
    requestIdDeduplication: 'passed',
    conversationalQuantityUpdate: 'passed',
    conversationalPreviewAndOrderConfirmation: 'passed',
    unknownIngredientRestrictionBlocked: 'passed',
    mcpInitialization: 'passed',
    mcpToolsList: 'passed'
  }, null, 2));
}

main();
