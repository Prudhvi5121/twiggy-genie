import type { Diet } from './commerce';

const nonMainDishPattern = /\b(?:bhel puri|sprouts chaat|medu vada|vada pav|peanut chikki|chikki|gulab jamun|rasmalai|fruit custard|brownie|desserts?|sweets?|ice cream|cakes?|pastries?|kheer|kulfi|jalebi|laddu|ladoo|barfi|halwa|payasam|pudding|cookies?|samosas?|pakoras?|pakodas?|fritters?|fries|chips|nachos|popcorn|spring rolls?|cutlets?|kachoris?|snacks?|starters?|appetizers?)\b/i;

export type AgentConstraints = {
  city?: string;
  cuisine?: string;
  diet?: Diet;
  maxPrice?: number;
  maxEtaMinutes?: number;
  excludedAllergens: string[];
  excludedIngredients: string[];
  preferences: string[];
};

export type AgentState = {
  constraints: AgentConstraints;
  lastRecommendations: Array<{ id: string; name: string; restaurantId?: string }>;
  mainMealOnly: boolean;
  pendingConfirmationId?: string;
};

export type ProviderMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
};

export type ToolTrace = {
  tool: string;
  status: 'complete' | 'error' | 'deduplicated';
  input?: unknown;
  error?: string;
};

export function prioritizeMainMeals<T>(
  dishes: T[],
  query: string,
  getName: (dish: T) => string,
  keepMealIntent = false
): T[] {
  if (!keepMealIntent && !/\bmeals?\b/i.test(query)) return dishes;
  return dishes.filter((dish) => !nonMainDishPattern.test(getName(dish)));
}

export function shouldPreferMainMeals(query: string, previousPreference: boolean): boolean {
  if (/\bmeals?\b/i.test(query)) return true;
  if (nonMainDishPattern.test(query)) return false;
  return previousPreference;
}

function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

const cities = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const cuisines = ['Chinese', 'Desserts', 'Healthy', 'North Indian', 'Seafood', 'South Indian', 'Street Food'];
const allergens = ['peanut', 'tree nut', 'milk', 'dairy', 'egg', 'soy', 'gluten', 'shellfish', 'fish', 'sesame'];
const ingredients = ['onion', 'garlic', 'root vegetables', 'potato', 'carrot', 'beetroot', 'radish', 'turnip', 'ginger', 'mushroom'];
const preferenceWords = ['spicy', 'mild', 'crispy', 'healthy', 'filling', 'light'];

export function emptyAgentState(): AgentState {
  return {
    constraints: { excludedAllergens: [], excludedIngredients: [], preferences: [] },
    lastRecommendations: [],
    mainMealOnly: false
  };
}

export function parseAgentState(value: string): AgentState {
  try {
    const parsed = JSON.parse(value) as Partial<AgentState>;
    const constraints = parsed.constraints as Partial<AgentConstraints> | undefined;
    return {
      constraints: {
        city: typeof constraints?.city === 'string' ? constraints.city : undefined,
        cuisine: typeof constraints?.cuisine === 'string' ? constraints.cuisine : undefined,
        diet: ['veg', 'jain', 'eggetarian', 'nonveg'].includes(constraints?.diet || '') ? constraints?.diet as Diet : undefined,
        maxPrice: Number.isFinite(constraints?.maxPrice) ? Number(constraints?.maxPrice) : undefined,
        maxEtaMinutes: Number.isFinite(constraints?.maxEtaMinutes) ? Number(constraints?.maxEtaMinutes) : undefined,
        excludedAllergens: Array.isArray(constraints?.excludedAllergens) ? constraints.excludedAllergens.filter((item): item is string => typeof item === 'string') : [],
        excludedIngredients: Array.isArray(constraints?.excludedIngredients) ? constraints.excludedIngredients.filter((item): item is string => typeof item === 'string') : [],
        preferences: Array.isArray(constraints?.preferences) ? constraints.preferences.filter((item): item is string => typeof item === 'string') : []
      },
      lastRecommendations: Array.isArray(parsed.lastRecommendations)
        ? parsed.lastRecommendations.filter((item): item is { id: string; name: string; restaurantId?: string } =>
          !!item && typeof item.id === 'string' && typeof item.name === 'string')
        : [],
      mainMealOnly: parsed.mainMealOnly === true,
      pendingConfirmationId: typeof parsed.pendingConfirmationId === 'string' ? parsed.pendingConfirmationId : undefined
    };
  } catch {
    return emptyAgentState();
  }
}

export function extractConstraints(message: string, previous: AgentConstraints): AgentConstraints {
  const text = message.toLowerCase();
  const next = {
    ...previous,
    excludedAllergens: [...previous.excludedAllergens],
    excludedIngredients: [...previous.excludedIngredients],
    preferences: [...previous.preferences]
  };

  if (/\b(any|no preference|doesn't matter)\s+(cuisine|food)\b/.test(text)) next.cuisine = undefined;
  else {
    const cuisine = cuisines.find((item) => text.includes(item.toLowerCase()));
    if (cuisine) next.cuisine = cuisine;
    else if (/\bbiryani\s+(?:cuisine|restaurants?)\b/.test(text)) next.cuisine = 'Biryani';
  }

  const city = cities.find((item) => text.includes(item.toLowerCase()));
  if (city) next.city = city;

  if (/\bjain\b/.test(text)) next.diet = 'jain';
  else if (/\bvegetarian\b|\bveg\b/.test(text)) next.diet = 'veg';
  else if (/\beggetarian\b/.test(text)) next.diet = 'eggetarian';
  else if (/\bnon[- ]?vegetarian\b|\bnonveg\b/.test(text)) next.diet = 'nonveg';

  if (/\b(any budget|no budget limit|ignore (?:the )?budget)\b/.test(text)) next.maxPrice = undefined;
  else {
    const budget = text.match(/(?:under|below|less than|at most|up to|budget(?:\s+of|\s+is)?|₹|rs\.?\s*)\s*₹?\s*(\d{2,6})/i);
    if (budget) next.maxPrice = Number(budget[1]);
  }

  if (/\b(any time|no time limit|delivery time doesn't matter)\b/.test(text)) next.maxEtaMinutes = undefined;
  else {
    const eta = text.match(/(?:within|in|under|less than|arrive(?:s|ing)? in)\s*(\d{1,3})\s*(?:minutes?|mins?)\b/i);
    if (eta) next.maxEtaMinutes = Number(eta[1]);
  }

  for (const allergen of allergens) {
    const escaped = allergen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const restriction = new RegExp(`(?:no|without|avoid|allergic to|allergy to|free from)\\s+(?:any\\s+)?${escaped}s?\\b|\\b${escaped}[- ]free\\b`, 'i');
    if (restriction.test(text) && !next.excludedAllergens.includes(allergen)) next.excludedAllergens.push(allergen);
  }
  const ingredientTerm = (ingredient: string) => {
    const escaped = ingredient.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return ingredient === 'root vegetables' ? 'root vegetables?' : `${escaped}s?`;
  };
  const ingredientPattern = ingredients.map(ingredientTerm).join('|');
  const restrictionPattern = new RegExp(
    `\\b(?:no|without|avoid|exclude)\\s+(?:any\\s+)?(?:${ingredientPattern})(?:(?:\\s*,?\\s+(?:and|or)\\s+|\\s*,\\s*)(?:${ingredientPattern}))*`,
    'gi'
  );
  for (const match of text.matchAll(restrictionPattern)) {
    for (const ingredient of ingredients) {
      if (new RegExp(`\\b${ingredientTerm(ingredient)}\\b`, 'i').test(match[0]) && !next.excludedIngredients.includes(ingredient)) {
        next.excludedIngredients.push(ingredient);
      }
    }
  }

  for (const preference of preferenceWords) {
    if (text.includes(preference) && !next.preferences.includes(preference)) next.preferences.push(preference);
  }
  return next;
}

export function hasFoodIntent(message: string): boolean {
  return /\b(find|search|recommend|order|want|like|food|dish|meals?|snacks?|lunch|dinner|breakfast|spicy|mild|crispy|healthy|filling|light|vegetarian|jain|veg|chicken|paneer|dosa|biryani|prawn|dessert|chinese|seafood|cuisine)\b/i.test(message);
}

export function resolveDishReference(message: string, dishes: AgentState['lastRecommendations']): string | undefined {
  const text = message.toLowerCase();
  const ordinal = text.match(/\b(first|1st|second|2nd|third|3rd)\b/);
  if (ordinal) {
    const index = ['first', '1st'].includes(ordinal[1]) ? 0 : ['second', '2nd'].includes(ordinal[1]) ? 1 : 2;
    return dishes[index]?.id;
  }
  if (/\b(that one|that dish|add it|add that|the same one)\b/.test(text) && dishes.length === 1) return dishes[0].id;
  return undefined;
}

export function buildSystemPrompt(profile: {
  diet: string;
  allergens: string;
  city: string;
  budget: number;
}, constraints: AgentConstraints): string {
  const declaredAllergens = JSON.parse(profile.allergens || '[]') as string[];
  const effectiveAllergens = [...new Set([...declaredAllergens, ...constraints.excludedAllergens])];
  return [
    'You are Twiggy Genie, a careful food-ordering assistant. Use only the supplied commerce tools and returned dataset facts for availability, prices, restaurants, ratings, and ETA. Never invent them.',
    `User profile: diet=${profile.diet}; city=${profile.city}; budget ceiling=₹${profile.budget}; declared and conversational allergen exclusions=${effectiveAllergens.join(', ') || 'none'}.`,
    `Persistent conversational constraints: ${JSON.stringify(constraints)}.`,
    'Never relax a profile diet, allergen exclusion, budget, or ETA because of a follow-up; ask before removing a restriction. Use explicit jainFriendly metadata for Jain filtering; never infer Jain status from vegetarian status.',
    'The dataset does not provide ingredients or cross-contamination data. Do not claim allergen-free, onion/garlic/root-vegetable-free, or medically safe. Explain when information is unknown and advise restaurant confirmation. Empty allergen lists are not proof of allergen absence.',
    'Use tool results to resolve restaurant, dish, cart, and order facts. Tool errors must be communicated clearly. Do not place an order until the user explicitly confirms a valid preview; never infer confirmation from a request to find or add food.',
    'For references like “first dish”, “second one”, or “that one”, resolve only against the latest returned recommendations. Ask a concise clarification if the reference is ambiguous.',
    'Be concise. State relevant dietary-data uncertainty alongside recommendations.'
  ].join('\n');
}

export async function runToolCallingAgent(options: {
  apiKey: string;
  model: string;
  baseUrl?: string;
  systemPrompt: string;
  history: ProviderMessage[];
  tools: Array<Record<string, unknown>>;
  executeTool: (name: string, input: unknown) => Promise<unknown>;
  fetcher?: typeof fetch;
  maxRounds?: number;
}): Promise<{ message: string; providerMessages: ProviderMessage[]; trace: ToolTrace[] }> {
  const fetcher = options.fetcher || fetch;
  const messages: ProviderMessage[] = [
    { role: 'system', content: options.systemPrompt },
    ...options.history
  ];
  const providerMessages: ProviderMessage[] = [];
  const trace: ToolTrace[] = [];
  const cachedResults = new Map<string, string>();
  const seenCallIds = new Set<string>();

  for (let round = 0; round < (options.maxRounds ?? 5); round += 1) {
    const response = await fetcher(options.baseUrl || 'https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://twiggy-genie.local',
        'X-Title': 'Twiggy Genie'
      },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        model: options.model,
        messages,
        tools: options.tools,
        tool_choice: 'auto',
        parallel_tool_calls: false
      })
    });
    if (!response.ok) throw new Error(`AI provider request failed with HTTP ${response.status}`);
    const payload = await response.json() as {
      choices?: Array<{ message?: ProviderMessage; finish_reason?: string }>;
    };
    const assistant = payload.choices?.[0]?.message;
    if (!assistant || assistant.role !== 'assistant') throw new Error('AI provider returned an invalid response');
    messages.push(assistant);
    providerMessages.push(assistant);

    const calls = assistant.tool_calls || [];
    if (!calls.length) {
      const answer = typeof assistant.content === 'string' ? assistant.content.trim() : '';
      if (!answer) throw new Error('AI provider returned an empty assistant response');
      return { message: answer, providerMessages, trace };
    }

    for (const call of calls) {
      let normalizedArguments = call.function.arguments;
      try {
        normalizedArguments = canonicalize(JSON.parse(call.function.arguments));
      } catch {
        normalizedArguments = call.function.arguments.trim();
      }
      const fingerprint = `${call.function.name}:${normalizedArguments}`;
      let result: string;
      let status: ToolTrace['status'] = 'complete';
      let errorMessage: string | undefined;
      if (seenCallIds.has(call.id)) {
        result = JSON.stringify({ error: 'Duplicate tool call ID rejected.' });
        status = 'error';
        errorMessage = 'Duplicate tool call ID rejected.';
      } else if (cachedResults.has(fingerprint)) {
        result = cachedResults.get(fingerprint)!;
        status = 'deduplicated';
      } else {
        seenCallIds.add(call.id);
        try {
          const input: unknown = JSON.parse(call.function.arguments);
          const toolResult = await options.executeTool(call.function.name, input);
          result = JSON.stringify(toolResult);
          cachedResults.set(fingerprint, result);
        } catch (error) {
          errorMessage = error instanceof Error ? error.message : 'Tool execution failed';
          result = JSON.stringify({ error: errorMessage });
          cachedResults.set(fingerprint, result);
          status = 'error';
        }
      }
      trace.push({
        tool: call.function.name,
        status,
        input: call.function.arguments,
        ...(errorMessage ? { error: errorMessage } : {})
      });
      const toolMessage: ProviderMessage = { role: 'tool', tool_call_id: call.id, content: result };
      messages.push(toolMessage);
      providerMessages.push(toolMessage);
    }
  }
  throw new Error('AI agent exceeded the maximum number of tool-call rounds');
}

export function openRouterTools(): Array<Record<string, unknown>> {
  const definitions = [
    ['search_restaurants', 'Find open restaurants and optional dish-name matches, honoring dietary, budget, cuisine, location, and ETA constraints.', {
      type: 'object', properties: {
        city: { type: 'string' }, cuisine: { type: 'string' }, dishQuery: { type: 'string' },
        diet: { type: 'string', enum: ['veg', 'jain', 'eggetarian', 'nonveg'] },
        maxPrice: { type: 'number' }, minRating: { type: 'number' }, minSpiceLevel: { type: 'integer' },
        maxSpiceLevel: { type: 'integer' }, maxEtaMinutes: { type: 'number' }
      }, additionalProperties: false
    }],
    ['get_menu', 'Get a restaurant menu with prices and explicit dataset dietary/allergen metadata.', {
      type: 'object', properties: { restaurantId: { type: 'string' } }, required: ['restaurantId'], additionalProperties: false
    }],
    ['add_to_cart', 'Add an available dish to the authenticated cart; profile and conversation restrictions are enforced.', {
      type: 'object', properties: { dishId: { type: 'string' }, quantity: { type: 'integer', minimum: 1, maximum: 20 } }, required: ['dishId'], additionalProperties: false
    }],
    ['update_cart_item', 'Set a cart dish quantity; use zero to remove it.', {
      type: 'object', properties: { dishId: { type: 'string' }, quantity: { type: 'integer', minimum: 0, maximum: 20 } }, required: ['dishId', 'quantity'], additionalProperties: false
    }],
    ['remove_from_cart', 'Remove a dish from the authenticated cart.', {
      type: 'object', properties: { dishId: { type: 'string' } }, required: ['dishId'], additionalProperties: false
    }],
    ['view_cart', 'Read the live cart and server-calculated totals.', { type: 'object', properties: {}, additionalProperties: false }],
    ['preview_order', 'Create a single-use order preview; this does not place the order.', { type: 'object', properties: {}, additionalProperties: false }],
    ['place_order', 'Place an order using an unused, unexpired confirmation ID from a preview after explicit user confirmation.', {
      type: 'object', properties: { confirmationId: { type: 'string' } }, required: ['confirmationId'], additionalProperties: false
    }],
    ['track_order', 'Track an order belonging to the authenticated user.', {
      type: 'object', properties: { orderId: { type: 'string' } }, required: ['orderId'], additionalProperties: false
    }],
    ['cancel_order', 'Cancel an owned order only when the order state allows cancellation.', {
      type: 'object', properties: { orderId: { type: 'string' } }, required: ['orderId'], additionalProperties: false
    }]
  ] as const;
  return definitions.map(([name, description, parameters]) => ({
    type: 'function',
    function: { name, description, parameters }
  }));
}

export function mergeRestrictions(profileAllergens: string[], constraints: AgentConstraints): string[] {
  return [...new Set([...profileAllergens, ...constraints.excludedAllergens])];
}

export function strictestDiet(profileDiet: string, requestedDiet?: Diet): Diet {
  const order: Diet[] = ['nonveg', 'eggetarian', 'veg', 'jain'];
  const profile = (order.includes(profileDiet as Diet) ? profileDiet : 'veg') as Diet;
  if (!requestedDiet) return profile;
  return order[Math.max(order.indexOf(profile), order.indexOf(requestedDiet))];
}

export function inferDishQuery(message: string): string | undefined {
  const text = message.toLowerCase();
  const dishTerms = ['chicken', 'paneer', 'prawn', 'shrimp', 'fish', 'egg', 'biryani', 'dosa', 'idli', 'pizza', 'burger', 'curry', 'noodles', 'fried rice'];
  const found = dishTerms.filter((term) => text.includes(term));
  if (!found.length) return undefined;
  const terms = found.filter((term) => !found.some((other) => other !== term && other.includes(term)));
  return terms.join(' ');
}
