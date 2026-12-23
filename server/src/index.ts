import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import crypto from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { prisma } from './commerce';
import {
  searchRestaurants, getMenu, addToCart, updateCartItem, viewCart,
  dishContainsAllergen, dishMatchesDiet,
  previewOrder, placeOrder, trackOrder, cancelOrder
} from './commerce';
import type { Diet } from './commerce';
import {
  buildSystemPrompt, emptyAgentState, extractConstraints, inferDishQuery, mergeRestrictions,
  hasFoodIntent, openRouterTools, parseAgentState, prioritizeMainMeals, resolveDishReference,
  runToolCallingAgent,
  shouldPreferMainMeals,
  strictestDiet, type AgentState, type ProviderMessage, type ToolTrace
} from './agent';
import { authenticate, hashPassword, signToken, verifyPassword, verifyToken, type AuthUser } from './auth';

const app = express();
if (process.env.NODE_ENV === 'production') {
  if (!process.env.JWT_SECRET?.trim()) throw new Error('JWT_SECRET is required in production');
  if (!process.env.DATABASE_URL?.trim()) throw new Error('DATABASE_URL is required in production');
  if (!process.env.CORS_ORIGIN?.trim()) throw new Error('CORS_ORIGIN is required in production');
}
const allowedOrigins = (process.env.CORS_ORIGIN ||
  'https://twiggy-genie-iota.vercel.app,http://localhost:4200,http://127.0.0.1:4200')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '1mb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' }
});
app.use(['/api/auth/login', '/api/auth/demo', '/api/auth/register'], authLimiter);

function sendApiError(res: express.Response, error: unknown) {
  const status = error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
    ? error.status
    : 500;
  const message = error instanceof Error ? error.message : 'Unexpected API error';
  return res.status(status).json({ error: message });
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Twiggy Genie API' }));

app.post('/api/auth/register', async (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2),
    email: z.string().email(),
    password: z.string().min(8)
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const existing = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (existing) return res.status(409).json({ error: 'Email already registered' });
  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      passwordHash: await hashPassword(parsed.data.password),
      profile: { create: {} },
      cart: { create: {} }
    }
  });
  const authUser = { id: user.id, email: user.email, role: user.role };
  res.status(201).json({ token: signToken(authUser), user: authUser });
});

app.post('/api/auth/login', async (req, res) => {
  const parsed = z.object({ email: z.string().email(), password: z.string() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid credentials' });
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const authUser = { id: user.id, email: user.email, role: user.role };
  res.json({ token: signToken(authUser), user: authUser });
});

app.post('/api/auth/demo', async (_req, res) => {
  const email = 'demo@twiggy.local';
  const password = 'Demo1234';
  let user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    user = await prisma.user.create({
      data: {
        name: 'Twiggy Demo',
        email,
        passwordHash: await hashPassword(password),
        profile: {
          create: {
            diet: 'veg',
            allergens: '[]',
            city: 'Bengaluru',
            budget: 500,
            address: ''
          }
        },
        cart: { create: {} }
      }
    });
  }

  const authUser = { id: user.id, email: user.email, role: user.role };
  res.json({ token: signToken(authUser), user: authUser });
});

app.post('/api/eval/token', async (req, res) => {
  const parsed = z.object({
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
    allergens: z.array(z.string()),
    city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']),
    budget: z.number().positive().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const email = `eval-${crypto.randomUUID()}@twiggy.local`;
  const user = await prisma.user.create({
    data: {
      name: 'Evaluation User',
      email,
      passwordHash: await hashPassword(crypto.randomBytes(24).toString('hex')),
      profile: {
        create: {
          diet: parsed.data.diet,
          allergens: JSON.stringify(parsed.data.allergens),
          city: parsed.data.city,
          budget: parsed.data.budget ?? 500
        }
      },
      cart: { create: {} }
    }
  });
  res.json({ token: signToken({ id: user.id, email: user.email, role: user.role }) });
});

app.use('/api', authenticate);

app.get('/api/profile', async (req, res) => {
  const userId = req.authUser!.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { profile: true, addresses: true } });
  res.json(user);
});

app.patch('/api/profile', async (req, res) => {
  const userId = req.authUser!.id;
  const parsed = z.object({
    name: z.string().min(2).optional(),
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
    allergens: z.array(z.string()).optional(),
    city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']).optional(),
    budget: z.number().positive().optional(),
    address: z.string().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, allergens, ...profile } = parsed.data;
  if (name) await prisma.user.update({ where: { id: userId }, data: { name } });
  const updated = await prisma.userProfile.update({
    where: { userId },
    data: {
      ...profile,
      ...(allergens ? { allergens: JSON.stringify(allergens) } : {})
    }
  });
  res.json(updated);
});

app.get('/api/restaurants', async (req, res) => {
  try {
    res.json(await searchRestaurants({
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
      diet: req.query.diet as any,
      maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      minRating: req.query.minRating ? Number(req.query.minRating) : undefined,
      maxEtaMinutes: req.query.maxEtaMinutes ? Number(req.query.maxEtaMinutes) : undefined
    }));
  } catch (error: any) {
    res.status(error.status || 500).json({ error: error.message });
  }
});

app.get('/api/restaurants/:id/menu', async (req, res) => {
  try { res.json(await getMenu(req.params.id)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.get('/api/menu', async (_req, res) => {
  const dishes = await prisma.dish.findMany({ take: 3000, include: { restaurant: true }, orderBy: { rating: 'desc' } });
  res.json(dishes.map((dish) => ({
    id: dish.id,
    itemId: dish.id,
    name: dish.name,
    description: dish.description || `${dish.vegType} • ${dish.restaurant.cuisine}`,
    price: dish.price,
    category: dish.restaurant.cuisine,
    rating: dish.rating,
    vegType: dish.vegType,
    prepMinutes: dish.prepMinutes,
    image: '',
    availability: dish.restaurant.isOpen,
    isSpecial: dish.rating >= 4.5
  })));
});

app.get('/api/menu/:id', async (req, res) => {
  const dish = await prisma.dish.findUnique({ where: { id: req.params.id }, include: { restaurant: true } });
  if (!dish) return res.status(404).json({ error: 'Dish not found' });
  res.json({
    id: dish.id,
    itemId: dish.id,
    name: dish.name,
    description: dish.description || `${dish.vegType} • ${dish.restaurant.cuisine}`,
    price: dish.price,
    category: dish.restaurant.cuisine,
    rating: dish.rating,
    vegType: dish.vegType,
    prepMinutes: dish.prepMinutes,
    image: '',
    availability: dish.restaurant.isOpen
  });
});

app.patch('/api/menu/:id', async (req, res) => {
  if (req.authUser!.role !== 'owner') return res.status(403).json({ error: 'Owner access required' });
  const parsed = z.object({ availability: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const dish = await prisma.dish.findUnique({
    where: { id: req.params.id },
    include: { restaurant: true }
  });
  if (!dish) return res.status(404).json({ error: 'Dish not found' });
  await prisma.restaurant.update({
    where: { id: dish.restaurantId },
    data: { isOpen: parsed.data.availability }
  });
  res.json({
    id: dish.id,
    name: dish.name,
    price: dish.price,
    rating: dish.rating,
    vegType: dish.vegType,
    prepMinutes: dish.prepMinutes,
    category: dish.restaurant.cuisine,
    image: '',
    availability: parsed.data.availability
  });
});

app.get('/api/cart', async (req, res) => {
  res.json(await viewCart(req.authUser!.id));
});

app.post('/api/cart/items', async (req, res) => {
  const parsed = z.object({ dishId: z.string(), quantity: z.number().int().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    res.status(201).json(await addToCart(req.authUser!.id, parsed.data.dishId, parsed.data.quantity ?? 1));
  } catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.patch('/api/cart/items/:dishId', async (req, res) => {
  const parsed = z.object({ quantity: z.number().int().min(0).max(20) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    res.json(await updateCartItem(req.authUser!.id, req.params.dishId, parsed.data.quantity));
  } catch (error) {
    sendApiError(res, error);
  }
});

app.delete('/api/cart/items/:dishId', async (req, res) => {
  try {
    res.json(await updateCartItem(req.authUser!.id, req.params.dishId, 0));
  } catch (error) {
    sendApiError(res, error);
  }
});

app.post('/api/orders/preview', async (req, res) => {
  try { res.json(await previewOrder(req.authUser!.id)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.post('/api/orders/place', async (req, res) => {
  const parsed = z.object({
    confirmationId: z.string(),
    paymentMethod: z.enum(['Pay at Stall', 'Online']).optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try { res.status(201).json(await placeOrder(
    req.authUser!.id,
    parsed.data.confirmationId,
    parsed.data.paymentMethod
  ));
  }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.get('/api/orders/:orderId', async (req, res) => {
  try { res.json(await trackOrder(req.authUser!.id, req.params.orderId)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.post('/api/orders/:orderId/cancel', async (req, res) => {
  try { res.json(await cancelOrder(req.authUser!.id, req.params.orderId)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.get('/api/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: req.authUser!.role === 'owner' ? undefined : { userId: req.authUser!.id },
    include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } } },
    orderBy: { createdAt: 'desc' }
  });
  res.json(orders);
});

app.patch('/api/orders/:orderId/status', async (req, res) => {
  if (req.authUser!.role !== 'owner') return res.status(403).json({ error: 'Owner access required' });
  const parsed = z.object({
    status: z.enum(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'])
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const order = await prisma.order.findUnique({ where: { id: req.params.orderId } });
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json(await prisma.order.update({
    where: { id: order.id },
    data: {
      status: parsed.data.status,
      statusHistory: { create: { status: parsed.data.status } }
    },
    include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } } }
  }));
});

function createMcpServer(userId: string) {
  const server = new McpServer({ name: 'twiggy-genie', version: '1.0.0' });
  server.registerTool('search_restaurants', {
    description: 'Search open restaurants in the official dataset. Filters by city, cuisine, dish name, diet, price, rating and ETA.',
    inputSchema: {
      city: z.string().optional(),
      cuisine: z.string().optional(),
      dishQuery: z.string().optional(),
      diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
      maxPrice: z.number().positive().optional(),
      minRating: z.number().min(0).max(5).optional(),
      minSpiceLevel: z.number().int().min(1).max(5).optional(),
      maxSpiceLevel: z.number().int().min(1).max(5).optional(),
      maxEtaMinutes: z.number().positive().optional()
    },
    outputSchema: { restaurants: z.array(z.record(z.string(), z.any())) }
  }, async (input) => {
    const profile = await prisma.userProfile.findUnique({ where: { userId } });
    const profileAllergens = JSON.parse(profile?.allergens || '[]') as string[];
    const diet = profile ? strictestDiet(profile.diet, input.diet) : input.diet;
    const result = await searchRestaurants({
      ...input,
      city: input.city || profile?.city,
      diet,
      allergens: profileAllergens,
      maxPrice: profile?.budget ? Math.min(input.maxPrice ?? profile.budget, profile.budget) : input.maxPrice
    });
    return { content: [{ type: 'text', text: JSON.stringify({ restaurants: result }) }], structuredContent: { restaurants: result } };
  });

  server.registerTool('get_menu', {
    description: 'Get a restaurant menu and dish metadata by restaurant ID.',
    inputSchema: { restaurantId: z.string() },
    outputSchema: { menu: z.record(z.string(), z.any()) }
  }, async ({ restaurantId }) => {
    const menu = await getMenu(restaurantId);
    return { content: [{ type: 'text', text: JSON.stringify({ menu }) }], structuredContent: { menu } };
  });

  server.registerTool('add_to_cart', {
    description: 'Add a dish to the authenticated user cart. Enforces diet and allergen guardrails.',
    inputSchema: { dishId: z.string(), quantity: z.number().int().min(1).max(20).default(1) },
    outputSchema: { cart: z.record(z.string(), z.any()) }
  }, async ({ dishId, quantity }) => {
    const cart = await addToCart(userId, dishId, quantity);
    return { content: [{ type: 'text', text: JSON.stringify({ cart }) }], structuredContent: { cart } };
  });

  server.registerTool('update_cart_item', {
    description: 'Set a dish quantity in the authenticated cart; use zero to remove it. Increasing quantity rechecks availability, diet, and allergens.',
    inputSchema: { dishId: z.string().min(1), quantity: z.number().int().min(0).max(20) },
    outputSchema: { cart: z.record(z.string(), z.any()) }
  }, async ({ dishId, quantity }) => {
    const cart = await updateCartItem(userId, dishId, quantity);
    return { content: [{ type: 'text', text: JSON.stringify({ cart }) }], structuredContent: { cart } };
  });

  server.registerTool('remove_from_cart', {
    description: 'Remove a dish from the authenticated cart.',
    inputSchema: { dishId: z.string().min(1) },
    outputSchema: { cart: z.record(z.string(), z.any()) }
  }, async ({ dishId }) => {
    const cart = await updateCartItem(userId, dishId, 0);
    return { content: [{ type: 'text', text: JSON.stringify({ cart }) }], structuredContent: { cart } };
  });

  server.registerTool('view_cart', {
    description: 'View the authenticated user cart and complete price/ETA breakdown.',
    inputSchema: {},
    outputSchema: { cart: z.record(z.string(), z.any()) }
  }, async () => {
    const cart = await viewCart(userId);
    return { content: [{ type: 'text', text: JSON.stringify({ cart }) }], structuredContent: { cart } };
  });

  server.registerTool('preview_order', {
    description: 'Validate the cart and create a 10-minute, single-use backend confirmation ID.',
    inputSchema: {},
    outputSchema: { preview: z.record(z.string(), z.any()) }
  }, async () => {
    const preview = await previewOrder(userId);
    return { content: [{ type: 'text', text: JSON.stringify({ preview }) }], structuredContent: { preview } };
  });

  server.registerTool('place_order', {
    description: 'Place an order only with an unused, unexpired preview confirmation ID belonging to this user.',
    inputSchema: { confirmationId: z.string().min(1) },
    outputSchema: { order: z.record(z.string(), z.any()) }
  }, async ({ confirmationId }) => {
    const order = await placeOrder(userId, confirmationId);
    return { content: [{ type: 'text', text: JSON.stringify({ order }) }], structuredContent: { order } };
  });

  server.registerTool('track_order', {
    description: 'Track an order owned by the authenticated user.',
    inputSchema: { orderId: z.string() },
    outputSchema: { order: z.record(z.string(), z.any()) }
  }, async ({ orderId }) => {
    const order = await trackOrder(userId, orderId);
    return { content: [{ type: 'text', text: JSON.stringify({ order }) }], structuredContent: { order } };
  });

  server.registerTool('cancel_order', {
    description: 'Cancel an owned order only while it is PLACED or ACCEPTED.',
    inputSchema: { orderId: z.string() },
    outputSchema: { order: z.record(z.string(), z.any()) }
  }, async ({ orderId }) => {
    const order = await cancelOrder(userId, orderId);
    return { content: [{ type: 'text', text: JSON.stringify({ order }) }], structuredContent: { order } };
  });

  return server;
}

app.all('/mcp', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).json({ error: 'Bearer token required' });
  let user: AuthUser;
  try { user = verifyToken(authHeader.slice(7)); }
  catch { return res.status(401).json({ error: 'Invalid or expired bearer token' }); }
  if (!(await prisma.user.findUnique({ where: { id: user.id } }))) return res.status(401).json({ error: 'Invalid user' });

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = createMcpServer(user.id);
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.get('/api/agent/conversations/:conversationId', async (req, res) => {
  const userId = req.authUser!.id;
  const conversation = await prisma.conversation.findFirst({
    where: { id: req.params.conversationId, userId },
    include: { messages: { where: { content: { not: '' } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } }
  });
  if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
  res.json({
    conversationId: conversation.id,
    messages: conversation.messages.map((item) => {
      const saved = JSON.parse(item.toolTrace || '{}') as {
        publicTrace?: ToolTrace[];
        payload?: {
          dishes?: Array<Record<string, unknown>>;
          safetyWarnings?: string[];
        };
      };
      return {
        role: item.role,
        text: item.content,
        dishes: saved.payload?.dishes || [],
        safetyWarnings: saved.payload?.safetyWarnings || [],
        trace: saved.publicTrace || []
      };
    })
  });
});

function isExplicitOrderConfirmation(message: string) {
  return /\b(confirm|yes|go ahead|proceed|place (?:it|the order))\b/i.test(message);
}

function effectivePriceLimit(profileBudget: number, requested?: number, remembered?: number) {
  return Math.min(profileBudget || Number.MAX_SAFE_INTEGER, requested ?? Number.MAX_SAFE_INTEGER, remembered ?? Number.MAX_SAFE_INTEGER);
}

const recommendationSafetyWarnings = [
  'Allergen data covers listed items only; ingredients and cross-contamination are not documented.',
  'Jain status is based on the explicit dataset tag, not ingredient verification.'
];

function createAgentToolExecutor(options: {
  userId: string;
  profile: { diet: string; allergens: string; city: string; budget: number };
  state: AgentState;
  message: string;
  previousConfirmationId?: string;
}) {
  const { userId, profile, state, message, previousConfirmationId } = options;
  const profileAllergens = JSON.parse(profile.allergens || '[]') as string[];
  const excludedAllergens = mergeRestrictions(profileAllergens, state.constraints);
  const diet = strictestDiet(profile.diet, state.constraints.diet);
  const restaurantTravelMinutes = new Map<string, number>();

  return async (name: string, rawInput: unknown): Promise<unknown> => {
    const execute = async <T>(schema: z.ZodType<T>, operation: (input: T) => Promise<unknown>) => {
      const parsed = schema.safeParse(rawInput);
      if (!parsed.success) throw new Error(`Invalid ${name} arguments: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`);
      return operation(parsed.data);
    };

    switch (name) {
      case 'search_restaurants':
        return execute(z.object({
          city: z.string().optional(), cuisine: z.string().optional(), dishQuery: z.string().optional(),
          diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
          maxPrice: z.number().positive().optional(), minRating: z.number().min(0).max(5).optional(),
          minSpiceLevel: z.number().int().min(1).max(5).optional(),
          maxSpiceLevel: z.number().int().min(1).max(5).optional(),
          maxEtaMinutes: z.number().positive().optional()
        }).strict(), async (input) => {
          const restaurants = await searchRestaurants({
            ...input,
            city: state.constraints.city || input.city || profile.city,
            cuisine: state.constraints.cuisine || input.cuisine,
            dishQuery: input.dishQuery,
            diet: strictestDiet(profile.diet, input.diet || state.constraints.diet),
            allergens: excludedAllergens,
            maxPrice: effectivePriceLimit(profile.budget, input.maxPrice, state.constraints.maxPrice),
            minSpiceLevel: state.constraints.preferences.includes('spicy') ? Math.max(input.minSpiceLevel || 1, 4) : input.minSpiceLevel,
            maxSpiceLevel: state.constraints.preferences.includes('mild') ? Math.min(input.maxSpiceLevel || 5, 2) : input.maxSpiceLevel,
            maxEtaMinutes: Math.min(input.maxEtaMinutes ?? Number.MAX_SAFE_INTEGER, state.constraints.maxEtaMinutes ?? Number.MAX_SAFE_INTEGER)
          });
          restaurants.forEach((restaurant) => restaurantTravelMinutes.set(restaurant.id, restaurant.travelMinutes));
          return {
            restaurants,
            dataNotice: 'Restaurant and ETA values come from the local dataset; allergens not listed are unverified.'
          };
        });
      case 'get_menu':
        return execute(z.object({ restaurantId: z.string().min(1) }).strict(), async ({ restaurantId }) => {
          if (state.constraints.maxEtaMinutes !== undefined && !restaurantTravelMinutes.has(restaurantId)) {
            throw new Error('Search restaurants first so the delivery-time constraint can be checked for this menu.');
          }
          const menu = await getMenu(restaurantId);
          const maxPrice = effectivePriceLimit(profile.budget, undefined, state.constraints.maxPrice);
          const filteredDishes = menu.dishes.filter((dish) => {
            if (!dishMatchesDiet(dish, diet)) return false;
            if (dishContainsAllergen({ allergens: JSON.stringify(dish.allergens) }, excludedAllergens)) return false;
            if (dish.price > maxPrice) return false;
            const travelMinutes = restaurantTravelMinutes.get(restaurantId);
            if (travelMinutes !== undefined && state.constraints.maxEtaMinutes !== undefined &&
                dish.prepMinutes + travelMinutes > state.constraints.maxEtaMinutes) return false;
            if (state.constraints.preferences.includes('spicy') && dish.spiceLevel < 4) return false;
            if (state.constraints.preferences.includes('mild') && dish.spiceLevel > 2) return false;
            return true;
          }).sort((a, b) => b.rating - a.rating);
          state.lastRecommendations = filteredDishes.slice(0, 10).map((dish) => ({
            id: dish.id, name: dish.name, restaurantId
          }));
          return {
            ...menu,
            dishes: filteredDishes,
            dietaryDataNotice: menu.dietaryDataNotice
          };
        });
      case 'add_to_cart':
        return execute(z.object({ dishId: z.string().min(1), quantity: z.number().int().min(1).max(20).default(1) }).strict(), async ({ dishId, quantity }) => {
          if (state.constraints.excludedIngredients.length) {
            throw new Error('Ingredients are not documented, so this dish cannot be verified against your ingredient restrictions and was not added.');
          }
          const dish = await prisma.dish.findUnique({ where: { id: dishId } });
          if (!dish) throw new Error('Dish not found. Refresh the menu and choose an available dish ID.');
          if (!dishMatchesDiet(dish, diet)) throw new Error(`Dish violates your ${diet} dietary preference.`);
          if (dishContainsAllergen(dish, excludedAllergens)) throw new Error('Dish contains a declared or conversationally excluded allergen.');
          if (dish.price > effectivePriceLimit(profile.budget, undefined, state.constraints.maxPrice)) {
            throw new Error('Dish is above the active budget limit.');
          }
          const cart = await addToCart(userId, dishId, quantity, state.constraints.excludedAllergens);
          return {
            cart,
            safetyNotice: 'The dataset only reports listed allergens; ingredient details and cross-contamination are unknown.'
          };
        });
      case 'update_cart_item':
        return execute(z.object({ dishId: z.string().min(1), quantity: z.number().int().min(0).max(20) }).strict(), async ({ dishId, quantity }) => {
          if (quantity > 0) {
            if (state.constraints.excludedIngredients.length) {
              throw new Error('Ingredients are not documented, so this quantity change cannot be verified against your restrictions.');
            }
            const dish = await prisma.dish.findUnique({ where: { id: dishId } });
            if (!dish) throw new Error('Dish not found.');
            if (dishContainsAllergen(dish, excludedAllergens)) throw new Error('Dish contains a declared or conversationally excluded allergen.');
          }
          return { cart: await updateCartItem(userId, dishId, quantity) };
        });
      case 'remove_from_cart':
        return execute(z.object({ dishId: z.string().min(1) }).strict(), async ({ dishId }) => ({
          cart: await updateCartItem(userId, dishId, 0)
        }));
      case 'view_cart':
        return execute(z.object({}).strict(), async () => ({ cart: await viewCart(userId) }));
      case 'preview_order':
        return execute(z.object({}).strict(), async () => {
          const preview = await previewOrder(userId, state.constraints.excludedAllergens, state.constraints.excludedIngredients);
          state.pendingConfirmationId = preview.confirmationId;
          return { preview };
        });
      case 'place_order':
        return execute(z.object({ confirmationId: z.string().min(1) }).strict(), async ({ confirmationId }) => {
          if (!previousConfirmationId || state.pendingConfirmationId !== previousConfirmationId ||
              confirmationId !== previousConfirmationId || !isExplicitOrderConfirmation(message)) {
            throw new Error('A preview must be shown first, followed by an explicit confirmation of that preview.');
          }
          const order = await placeOrder(
            userId,
            confirmationId,
            'Online',
            state.constraints.excludedAllergens,
            state.constraints.excludedIngredients
          );
          state.pendingConfirmationId = undefined;
          return { order };
        });
      case 'track_order':
        return execute(z.object({ orderId: z.string().min(1) }).strict(), async ({ orderId }) => ({
          order: await trackOrder(userId, orderId)
        }));
      case 'cancel_order':
        return execute(z.object({ orderId: z.string().min(1) }).strict(), async ({ orderId }) => ({
          order: await cancelOrder(userId, orderId)
        }));
      default:
        throw new Error(`Tool "${name}" is not available.`);
    }
  };
}

function inferCuisine(text: string, remembered?: string) {
  if (remembered) return remembered;
  if (/\bchinese\b/.test(text)) return 'Chinese';
  if (/\bseafood|prawn|shrimp|fish\b/.test(text)) return 'Seafood';
  if (/\bdessert|desserts|sweet|cake|ice cream\b/.test(text)) return 'Desserts';
  if (/\bbiryani\s+(?:cuisine|restaurants?)\b/.test(text)) return 'Biryani';
  if (/\bdosa|idli|sambar|upma\b/.test(text)) return 'South Indian';
  if (/\bpaneer|naan|curry\b/.test(text)) return 'North Indian';
  if (/\bhealthy|light\b/.test(text)) return 'Healthy';
  if (/\bstreet food|burger|pizza\b/.test(text)) return 'Street Food';
  return undefined;
}

async function deterministicAgentReply(options: {
  message: string;
  userId: string;
  profile: { diet: string; allergens: string; city: string; budget: number };
  state: AgentState;
  executeTool: (name: string, input: unknown) => Promise<unknown>;
  previousConfirmationId?: string;
}) {
  const { message, profile, state, executeTool, previousConfirmationId } = options;
  const text = message.toLowerCase();
  const trace: ToolTrace[] = [];
  const invoke = async (tool: string, input: unknown = {}) => {
    try {
      const result = await executeTool(tool, input) as Record<string, any>;
      trace.push({ tool, status: 'complete', input });
      return result;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Tool execution failed';
      trace.push({ tool, status: 'error', input, error: reason });
      throw error;
    }
  };

  if (previousConfirmationId && state.pendingConfirmationId === previousConfirmationId && isExplicitOrderConfirmation(message)) {
    try {
      const { order } = await invoke('place_order', { confirmationId: previousConfirmationId });
      return { message: `Order ${order.id} was placed. Its current status is ${order.status}.`, order, trace, providerMessages: [] as ProviderMessage[] };
    } catch (error) {
      return { message: error instanceof Error ? error.message : 'Unable to place the order.', trace, providerMessages: [] as ProviderMessage[] };
    }
  }
  if (/\b(confirm|place the order|go ahead|proceed)\b/i.test(message)) {
    return {
      message: 'I need to show you a current order preview first. Ask me to preview your cart, then confirm that preview.',
      trace,
      providerMessages: [] as ProviderMessage[]
    };
  }
  if (/\b(preview|checkout)\b/.test(text)) {
    try {
      const { preview } = await invoke('preview_order');
      const extraConfirmation = preview.requiresHighBudgetConfirmation ? ' The total exceeds ₹2,000, so please explicitly confirm after reviewing.' : '';
      return {
        message: `Order preview: ${preview.items.map((item: any) => `${item.quantity} × ${item.name}`).join(', ')}. Subtotal ₹${preview.subtotal}, delivery ₹${preview.deliveryFee}, taxes ₹${preview.taxes}, total ₹${preview.total}. This preview expires in 10 minutes. Reply “confirm and place” only if you want to proceed.${extraConfirmation}`,
        preview, trace, providerMessages: [] as ProviderMessage[]
      };
    } catch (error) {
      return { message: error instanceof Error ? error.message : 'Unable to preview the order.', trace, providerMessages: [] as ProviderMessage[] };
    }
  }
  if (/\b(cart|checkout|total)\b/.test(text)) {
    try {
      const { cart } = await invoke('view_cart');
      return {
        message: cart.items.length
          ? `Your cart has ${cart.items.length} dish types. Subtotal ₹${cart.subtotal}, delivery ₹${cart.deliveryFee}, taxes ₹${cart.taxes}, total ₹${cart.total}; estimated delivery ${cart.etaMinutes} minutes.`
          : 'Your cart is empty. Tell me what you would like to eat and I will find matching options.',
        cart, trace, providerMessages: [] as ProviderMessage[]
      };
    } catch (error) {
      return { message: error instanceof Error ? error.message : 'Unable to read the cart.', trace, providerMessages: [] as ProviderMessage[] };
    }
  }
  const tracking = text.match(/\btrack(?: order)?\s+([a-z0-9_-]+)\b/i);
  if (tracking) {
    try {
      const { order } = await invoke('track_order', { orderId: tracking[1] });
      return { message: `Order ${order.id} is currently ${order.status}.`, order, trace, providerMessages: [] as ProviderMessage[] };
    } catch (error) {
      return { message: error instanceof Error ? error.message : 'Unable to track that order.', trace, providerMessages: [] as ProviderMessage[] };
    }
  }

  const directDish = message.match(/\b(?:add|remove)\s+(D\d{4})\b/i);
  const ordinalDish = /\b(?:add|remove)\b/i.test(message) ? resolveDishReference(message, state.lastRecommendations) : undefined;
  const dishId = directDish?.[1].toUpperCase() || ordinalDish;
  if (dishId && /\badd\b/i.test(message)) {
    try {
      const { cart } = await invoke('add_to_cart', { dishId, quantity: 1 });
      return { message: `Added ${state.lastRecommendations.find((dish) => dish.id === dishId)?.name || dishId} to your cart.`, cart, trace, providerMessages: [] as ProviderMessage[] };
    } catch (error) {
      return { message: error instanceof Error ? error.message : 'Unable to add that dish.', trace, providerMessages: [] as ProviderMessage[] };
    }
  }
  if (dishId && /\b(?:remove|delete)\b/i.test(message)) {
    const id = dishId;
    if (id) {
      try {
        const { cart } = await invoke('remove_from_cart', { dishId: id });
        return { message: `Removed ${id} from your cart.`, cart, trace, providerMessages: [] as ProviderMessage[] };
      } catch (error) {
        return { message: error instanceof Error ? error.message : 'Unable to remove that dish.', trace, providerMessages: [] as ProviderMessage[] };
      }
    }
  }
  if (/\b(make it|change it to|set it to|quantity)\s+(one|two|three|four|five|\d{1,2})\b/i.test(message)) {
    const requestedQuantity = message.match(/\b(make it|change it to|set it to|quantity)\s+(one|two|three|four|five|\d{1,2})\b/i)?.[2].toLowerCase();
    const quantity = requestedQuantity && /^\d+$/.test(requestedQuantity)
      ? Number(requestedQuantity)
      : ({ one: 1, two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[requestedQuantity || ''];
    const { cart } = await invoke('view_cart') as { cart: { items: Array<{ dishId: string; name: string }> } };
    if (cart.items.length !== 1) {
      return {
        message: cart.items.length ? 'Which dish should I update? Your cart has multiple dishes.' : 'Which dish and quantity do you mean? Your cart is empty.',
        trace, providerMessages: [] as ProviderMessage[]
      };
    }
    if (quantity === undefined) {
      return { message: 'Please specify a quantity from 1 to 20.', trace, providerMessages: [] as ProviderMessage[] };
    }
    try {
      const { cart: updatedCart } = await invoke('update_cart_item', { dishId: cart.items[0].dishId, quantity });
      return {
        message: `Updated ${cart.items[0].name} to quantity ${quantity}.`,
        cart: updatedCart, trace, providerMessages: [] as ProviderMessage[]
      };
    } catch (error) {
      return { message: error instanceof Error ? error.message : 'Unable to update the cart quantity.', trace, providerMessages: [] as ProviderMessage[] };
    }
  }
  if (/\b(that one|that dish|add it|add that|same one)\b/.test(text) && state.lastRecommendations.length > 1) {
    return {
      message: `Which option do you mean? You can say “first one” or “second one” (there are ${state.lastRecommendations.length} recent options).`,
      trace, providerMessages: [] as ProviderMessage[]
    };
  }
  if (/\b(that one|that dish|same one)\b/.test(text) && state.lastRecommendations.length === 1 && !/\badd\b/.test(text)) {
    return {
      message: `The recent option is ${state.lastRecommendations[0].name}. Would you like me to add it to your cart?`,
      trace, providerMessages: [] as ProviderMessage[]
    };
  }
  if (/\b(first|second|third|that one|that dish|add it|add that)\b/.test(text) && !state.lastRecommendations.length) {
    return { message: 'Which dish do you mean? I do not have a recent list of recommendations in this conversation yet.', trace, providerMessages: [] as ProviderMessage[] };
  }
  if (/\b(first|second|third)\b/.test(text) && !/\badd\b/.test(text)) {
    const id = resolveDishReference(message, state.lastRecommendations);
    const dish = state.lastRecommendations.find((item) => item.id === id);
    if (dish) return { message: `The ${text.match(/\b(first|second|third)\b/)?.[1]} option is ${dish.name}. Would you like me to add it?`, trace, providerMessages: [] as ProviderMessage[] };
  }

  const cuisine = inferCuisine(text, state.constraints.cuisine);
  if (!hasFoodIntent(message) && !cuisine) {
    return {
      message: 'What cuisine or dish are you in the mood for? You can also share a budget, delivery-time limit, or dietary restriction.',
      trace, providerMessages: [] as ProviderMessage[]
    };
  }
  const userQuantity = text.match(/\b(\d{1,2})\s+(?:orders?\s+of\s+)?(?:paneer|biryani|dosa|pizza|burger|dish|items?)\b/i);
  const allergens = JSON.parse(profile.allergens || '[]') as string[];
  const dishQuery = inferDishQuery(text);
  let alternativesOnly = false;
  let search = await invoke('search_restaurants', {
    city: state.constraints.city || profile.city,
    cuisine,
    dishQuery,
    diet: strictestDiet(profile.diet, state.constraints.diet),
    maxPrice: effectivePriceLimit(profile.budget, undefined, state.constraints.maxPrice),
    minSpiceLevel: state.constraints.preferences.includes('spicy') ? 4 : undefined,
    maxSpiceLevel: state.constraints.preferences.includes('mild') ? 2 : undefined,
    maxEtaMinutes: state.constraints.maxEtaMinutes
  }) as { restaurants: Array<{ id: string; name: string; cuisine: string; rating: number; deliveryEtaMinutes: number; travelMinutes: number }> };
  if (!search.restaurants.length && dishQuery) {
    alternativesOnly = true;
    search = await invoke('search_restaurants', {
      city: state.constraints.city || profile.city,
      cuisine,
      diet: strictestDiet(profile.diet, state.constraints.diet),
      maxPrice: effectivePriceLimit(profile.budget, undefined, state.constraints.maxPrice),
      minSpiceLevel: state.constraints.preferences.includes('spicy') ? 4 : undefined,
      maxSpiceLevel: state.constraints.preferences.includes('mild') ? 2 : undefined,
      maxEtaMinutes: state.constraints.maxEtaMinutes
    }) as typeof search;
  }
  const restaurants = search.restaurants;
  if (alternativesOnly && userQuantity) {
    return {
      message: `I could not find ${dishQuery} in the requested city within your active restrictions, so I will not estimate the cost using a different dish. Would you like an alternative or to change the city or budget?`,
      restaurants, dishes: [], trace, providerMessages: [] as ProviderMessage[]
    };
  }
  if (!restaurants.length) {
    return {
      message: 'I could not find an open restaurant matching your saved diet, allergen, budget, cuisine, location, and delivery-time constraints. Which constraint would you like to change?',
      restaurants, trace, providerMessages: [] as ProviderMessage[]
    };
  }
  const candidates: Array<Record<string, any>> = [];
  for (const restaurant of restaurants.slice(0, 5)) {
    const result = await invoke('get_menu', { restaurantId: restaurant.id }) as { dishes: Array<Record<string, any>> };
    for (const dish of result.dishes) {
      if (!alternativesOnly && dishQuery && !dishQuery.split(' ').every((word) => dish.name.toLowerCase().includes(word))) continue;
      const etaMinutes = dish.prepMinutes + restaurant.travelMinutes;
      if (state.constraints.maxEtaMinutes !== undefined && etaMinutes > state.constraints.maxEtaMinutes) continue;
      candidates.push({ ...dish, etaMinutes, restaurant: { ...restaurant, deliveryEtaMinutes: etaMinutes } });
    }
  }
  const ranked = prioritizeMainMeals(candidates.sort((a, b) => {
    const spicePreference = state.constraints.preferences.includes('spicy') ? (b.spiceLevel - a.spiceLevel) : 0;
    return spicePreference || b.rating - a.rating;
  }), message, (dish) => dish.name, state.mainMealOnly).slice(0, 5);
  if (!ranked.length) {
    return {
      message: `No menu items matched the active dietary, allergen, budget, cuisine, and delivery constraints. ${allergens.length ? 'The dataset only includes listed allergen information; ingredient and cross-contamination details are unavailable.' : ''}`,
      restaurants, dishes: [], trace, providerMessages: [] as ProviderMessage[]
    };
  }
  state.lastRecommendations = ranked.map((dish) => ({ id: dish.id, name: dish.name, restaurantId: dish.restaurant.id }));
  if (userQuantity) {
    const quantity = Number(userQuantity[1]);
    const item = ranked[0];
    const subtotal = quantity * item.price;
    const total = subtotal + 40 + Math.round(subtotal * 0.05);
    if (total > 2000) {
      return {
        message: `${quantity} × ${item.name} at the listed price of ₹${item.price} gives a ₹${subtotal} subtotal and ₹${total} estimated total using the current delivery and tax rules. This is above ₹2,000; please review and explicitly confirm before ordering.`,
        restaurants, dishes: ranked, trace, providerMessages: [] as ProviderMessage[]
      };
    }
  }
  const restaurantById = new Map(restaurants.map((item) => [item.id, item]));
  const details = ranked.map((dish) => {
    const restaurant = restaurantById.get(dish.restaurant.id)!;
    return `${dish.name} — ₹${dish.price}, ${restaurant.name} (${dish.etaMinutes} min ETA, ${restaurant.rating.toFixed(1)}★)`;
  });
  return {
    message: `${alternativesOnly ? 'I could not find that exact dish matching your active restrictions. Here are alternatives:' : 'Here are matching options:'}\n${details.join('\n')}\nAllergen data covers listed items only; ingredients and cross-contamination are not documented. Jain status is based on the explicit dataset tag, not ingredient verification. Say “add the first one” to add a choice. I will not place an order until you review a preview and explicitly confirm.`,
    restaurants, dishes: ranked, trace, providerMessages: [] as ProviderMessage[]
  };
}

function restoreProviderHistory(messages: Array<{ role: string; content: string; toolTrace: string }>): ProviderMessage[] {
  const restored: ProviderMessage[] = [];
  for (const item of messages) {
    if (item.role === 'user') {
      restored.push({ role: 'user', content: item.content });
      continue;
    }
    try {
      const saved = JSON.parse(item.toolTrace || '{}') as { providerMessages?: ProviderMessage[] };
      if (saved.providerMessages?.length) restored.push(...saved.providerMessages);
      else restored.push({ role: 'assistant', content: item.content });
    } catch {
      restored.push({ role: 'assistant', content: item.content });
    }
  }
  return restored;
}

app.post('/api/agent/chat', async (req, res) => {
  const userId = req.authUser!.id;
  const parsed = z.object({
    message: z.string().trim().min(1).max(5000),
    conversationId: z.string().min(1).max(100).optional(),
    requestId: z.string().uuid().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const requestId = parsed.data.requestId || crypto.randomUUID();
  const existingRequest = await prisma.conversationMessage.findUnique({ where: { requestId } });
  if (existingRequest) {
    const owner = await prisma.conversation.findFirst({ where: { id: existingRequest.conversationId, userId } });
    if (!owner || (parsed.data.conversationId && parsed.data.conversationId !== owner.id)) {
      return res.status(409).json({ error: 'Request ID is already associated with another conversation.' });
    }
    const completed = await prisma.conversationMessage.findUnique({ where: { turnId: existingRequest.id } });
    if (!completed?.content) return res.status(409).json({ error: 'That request is still being processed; it was not run again.' });
    const saved = JSON.parse(completed.toolTrace || '{}') as Record<string, any>;
    return res.status(saved.statusCode || 200).json({
      ...saved.payload, message: completed.content, conversationId: owner.id, trace: saved.publicTrace || []
    });
  }

  const userIdProvided = parsed.data.conversationId;
  let conversation = userIdProvided
    ? await prisma.conversation.findUnique({ where: { id: userIdProvided } })
    : null;
  if (conversation && conversation.userId !== userId) return res.status(404).json({ error: 'Conversation not found' });
  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        ...(userIdProvided ? { id: userIdProvided } : {}),
        userId,
        title: parsed.data.message.slice(0, 80)
      }
    });
  }

  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  if (!profile) {
    return res.status(409).json({ error: 'A user dietary profile is required before starting an ordering conversation.' });
  }

  let turn: { userMessage: { id: string }; assistantMessage: { id: string } };
  try {
    turn = await prisma.$transaction(async (tx) => {
      const userMessage = await tx.conversationMessage.create({
        data: { conversationId: conversation!.id, role: 'user', content: parsed.data.message, requestId }
      });
      const assistantMessage = await tx.conversationMessage.create({
        data: {
          conversationId: conversation!.id,
          role: 'assistant',
          content: '',
          turnId: userMessage.id,
          createdAt: new Date(userMessage.createdAt.getTime() + 1)
        }
      });
      return { userMessage, assistantMessage };
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return res.status(409).json({ error: 'A matching chat request is already being processed; the duplicate was not executed.' });
    }
    throw error;
  }
  const previousState = parseAgentState(conversation.state);
  const previousConfirmationId = previousState.pendingConfirmationId;
  const state: AgentState = {
    ...previousState,
    constraints: extractConstraints(parsed.data.message, previousState.constraints),
    mainMealOnly: shouldPreferMainMeals(parsed.data.message, previousState.mainMealOnly)
  };
  const recentMessages = await prisma.conversationMessage.findMany({
    where: { conversationId: conversation.id, id: { notIn: [turn.userMessage.id, turn.assistantMessage.id] } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 40
  });
  const previousMessages = recentMessages.reverse();
  const history = restoreProviderHistory(previousMessages);
  const executeTool = createAgentToolExecutor({
    userId, profile, state, message: parsed.data.message, previousConfirmationId
  });
  type RestaurantOffer = {
    id: string;
    name: string;
    rating: number;
    travelMinutes: number;
    deliveryEtaMinutes: number;
  };
  const restaurantsById = new Map<string, RestaurantOffer>();
  const collectedDishes = new Map<string, Record<string, unknown>>();
  const executeToolWithResults = async (name: string, input: unknown): Promise<unknown> => {
    const toolResult = await executeTool(name, input);
    if (name === 'search_restaurants' && typeof toolResult === 'object' && toolResult !== null &&
        'restaurants' in toolResult && Array.isArray(toolResult.restaurants)) {
      for (const restaurant of toolResult.restaurants) {
        if (typeof restaurant === 'object' && restaurant !== null &&
            'id' in restaurant && typeof restaurant.id === 'string' &&
            'name' in restaurant && typeof restaurant.name === 'string' &&
            'rating' in restaurant && typeof restaurant.rating === 'number' &&
            'travelMinutes' in restaurant && typeof restaurant.travelMinutes === 'number' &&
            'deliveryEtaMinutes' in restaurant && typeof restaurant.deliveryEtaMinutes === 'number') {
          restaurantsById.set(restaurant.id, {
            id: restaurant.id,
            name: restaurant.name,
            rating: restaurant.rating,
            travelMinutes: restaurant.travelMinutes,
            deliveryEtaMinutes: restaurant.deliveryEtaMinutes
          });
        }
      }
    }
    if (name === 'get_menu' && typeof toolResult === 'object' && toolResult !== null &&
        'restaurant' in toolResult && typeof toolResult.restaurant === 'object' &&
        toolResult.restaurant !== null && 'id' in toolResult.restaurant &&
        typeof toolResult.restaurant.id === 'string' && 'dishes' in toolResult &&
        Array.isArray(toolResult.dishes)) {
      const restaurant = restaurantsById.get(toolResult.restaurant.id);
      if (restaurant) {
        for (const dish of toolResult.dishes) {
          if (typeof dish !== 'object' || dish === null || !('id' in dish) ||
              typeof dish.id !== 'string' || !('name' in dish) || typeof dish.name !== 'string' ||
              !('price' in dish) || typeof dish.price !== 'number' ||
              !('rating' in dish) || typeof dish.rating !== 'number' ||
              !('prepMinutes' in dish) || typeof dish.prepMinutes !== 'number') continue;
          const etaMinutes = dish.prepMinutes + restaurant.travelMinutes;
          collectedDishes.set(dish.id, {
            ...dish,
            etaMinutes,
            restaurant: { ...restaurant, deliveryEtaMinutes: etaMinutes }
          });
        }
      }
    }
    return toolResult;
  };

  let result: {
    message: string;
    trace: ToolTrace[];
    providerMessages: ProviderMessage[];
    [key: string]: any;
  };
  let failureStatus: number | undefined;
  try {
    if (process.env.AI_PROVIDER === 'openrouter' && process.env.AI_API_KEY?.trim()) {
      const provider = await runToolCallingAgent({
        apiKey: process.env.AI_API_KEY.trim(),
        model: process.env.AI_MODEL || 'openai/gpt-4o-mini',
        baseUrl: process.env.AI_BASE_URL,
        systemPrompt: buildSystemPrompt(profile, state.constraints),
        history: [...history, { role: 'user', content: parsed.data.message }],
        tools: openRouterTools(),
        executeTool: executeToolWithResults
      });
      result = { ...provider, trace: provider.trace };
    } else {
      result = await deterministicAgentReply({
        message: parsed.data.message, userId, profile, state, executeTool: executeToolWithResults, previousConfirmationId
      });
    }
  } catch (error) {
    failureStatus = 502;
    result = {
      message: error instanceof Error ? error.message : 'Agent request failed.',
      trace: [], providerMessages: []
    };
  }

  const { providerMessages, trace, message: originalMessage, ...payload } = result;
  const publicPayload = { ...payload };
  const toolDishes = [...collectedDishes.values()];
  const resultDishes = Array.isArray(publicPayload.dishes) ? publicPayload.dishes : [];
  const dishes = prioritizeMainMeals(
    resultDishes.length ? resultDishes : toolDishes,
    parsed.data.message,
    (dish) => String(dish.name),
    state.mainMealOnly
  ).slice(0, 5);
  const isMealRequest = state.mainMealOnly;
  if (dishes.length) {
    publicPayload.dishes = dishes;
    publicPayload.safetyWarnings = recommendationSafetyWarnings;
    state.lastRecommendations = dishes.map((dish) => ({
      id: String(dish.id),
      name: String(dish.name),
      restaurantId: typeof dish.restaurant === 'object' && dish.restaurant !== null && 'id' in dish.restaurant
        ? String(dish.restaurant.id)
        : undefined
    }));
  } else if (isMealRequest) {
    delete publicPayload.dishes;
  }
  let message = originalMessage;
  if (dishes.length) {
    if (/above ₹2,?000|total exceeds/i.test(originalMessage)) {
      message = originalMessage;
    } else {
      const intro = /could not find that exact dish/i.test(originalMessage)
        ? 'I could not find that exact dish. Here are matching alternatives.'
        : 'Here are matching options.';
      message = `${intro} I will not place an order until you review a preview and explicitly confirm.`;
    }
  } else if (isMealRequest && (resultDishes.length || toolDishes.length)) {
    message = 'I could not find a matching main meal within your active restrictions.';
  }
  const statusCode = failureStatus || 200;
  await prisma.$transaction([
    prisma.conversation.update({
      where: { id: conversation.id },
      data: { state: JSON.stringify(state), title: conversation.title === 'New conversation' ? parsed.data.message.slice(0, 80) : conversation.title }
    }),
    prisma.conversationMessage.update({
      where: { id: turn.assistantMessage.id },
      data: {
        content: message,
        toolTrace: JSON.stringify({ publicTrace: trace, providerMessages, payload: publicPayload, statusCode })
      }
    })
  ]);
  const response = { ...publicPayload, message, trace, conversationId: conversation.id };
  return res.status(statusCode).json(response);
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`Twiggy Genie API listening on http://localhost:${port}`));

const lifecycle = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
setInterval(async () => {
  const candidates = await prisma.order.findMany({
    where: { status: { in: lifecycle.slice(0, -1) } }
  });
  for (const order of candidates) {
    const currentIndex = lifecycle.indexOf(order.status);
    if (currentIndex < 0 || currentIndex >= lifecycle.length - 1) continue;
    const elapsedMinutes = (Date.now() - order.updatedAt.getTime()) / 60000;
    if (elapsedMinutes < 1) continue;
    const nextStatus = lifecycle[currentIndex + 1];
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: nextStatus,
        statusHistory: { create: { status: nextStatus } }
      }
    });
  }
}, 60_000);
