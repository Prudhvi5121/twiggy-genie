import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import crypto from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { prisma } from './commerce';
import {
  searchRestaurants, getMenu, addToCart, updateCartItem, viewCart,
  previewOrder, placeOrder, trackOrder, cancelOrder
} from './commerce';
import { authenticate, hashPassword, signToken, verifyPassword, verifyToken, type AuthUser } from './auth';

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') || true }));
app.use(express.json({ limit: '1mb' }));

type AuthedRequest = express.Request & { authUser: AuthUser };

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
  const userId = (req as AuthedRequest).authUser.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { profile: true, addresses: true } });
  res.json(user);
});

app.patch('/api/profile', async (req, res) => {
  const userId = (req as AuthedRequest).authUser.id;
  const parsed = z.object({
    name: z.string().min(2).optional(),
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
    allergens: z.array(z.string()).optional(),
    city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']).optional(),
    budget: z.number().positive().optional(),
    address: z.string().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { name, ...profile } = parsed.data;
  if (name) await prisma.user.update({ where: { id: userId }, data: { name } });
  const updated = await prisma.userProfile.update({
    where: { userId },
    data: {
      ...profile,
      ...(profile.allergens ? { allergens: JSON.stringify(profile.allergens) } : {})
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

app.get('/api/cart', async (req, res) => {
  res.json(await viewCart((req as AuthedRequest).authUser.id));
});

app.post('/api/cart/items', async (req, res) => {
  const parsed = z.object({ dishId: z.string(), quantity: z.number().int().optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    res.status(201).json(await addToCart((req as AuthedRequest).authUser.id, parsed.data.dishId, parsed.data.quantity ?? 1));
  } catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.patch('/api/cart/items/:dishId', async (req, res) => {
  const parsed = z.object({ quantity: z.number().int().min(0).max(20) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  res.json(await updateCartItem((req as AuthedRequest).authUser.id, req.params.dishId, parsed.data.quantity));
});

app.delete('/api/cart/items/:dishId', async (req, res) => {
  res.json(await updateCartItem((req as AuthedRequest).authUser.id, req.params.dishId, 0));
});

app.post('/api/orders/preview', async (req, res) => {
  try { res.json(await previewOrder((req as AuthedRequest).authUser.id)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.post('/api/orders/place', async (req, res) => {
  const parsed = z.object({ confirmationId: z.string() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try { res.status(201).json(await placeOrder((req as AuthedRequest).authUser.id, parsed.data.confirmationId)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.get('/api/orders/:orderId', async (req, res) => {
  try { res.json(await trackOrder((req as AuthedRequest).authUser.id, req.params.orderId)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.post('/api/orders/:orderId/cancel', async (req, res) => {
  try { res.json(await cancelOrder((req as AuthedRequest).authUser.id, req.params.orderId)); }
  catch (error: any) { res.status(error.status || 500).json({ error: error.message }); }
});

app.get('/api/orders', async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: (req as AuthedRequest).authUser.id },
    include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } } },
    orderBy: { createdAt: 'desc' }
  });
  res.json(orders);
});

function createMcpServer(userId: string) {
  const server = new McpServer({ name: 'twiggy-genie', version: '1.0.0' });
  server.registerTool('search_restaurants', {
    description: 'Search open restaurants in the official dataset. Filters by city, cuisine, diet, price, rating and ETA.',
    inputSchema: {
      city: z.string().optional(),
      cuisine: z.string().optional(),
      diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
      maxPrice: z.number().positive().optional(),
      minRating: z.number().min(0).max(5).optional(),
      maxEtaMinutes: z.number().positive().optional()
    },
    outputSchema: { restaurants: z.array(z.record(z.any())) }
  }, async (input) => {
    const profile = await prisma.userProfile.findUnique({ where: { userId } });
    const result = await searchRestaurants({ ...input, city: input.city || profile?.city });
    return { content: [{ type: 'text', text: JSON.stringify({ restaurants: result }) }], structuredContent: { restaurants: result } };
  });

  server.registerTool('get_menu', {
    description: 'Get a restaurant menu and dish metadata by restaurant ID.',
    inputSchema: { restaurantId: z.string() },
    outputSchema: { menu: z.record(z.any()) }
  }, async ({ restaurantId }) => {
    const menu = await getMenu(restaurantId);
    return { content: [{ type: 'text', text: JSON.stringify({ menu }) }], structuredContent: { menu } };
  });

  server.registerTool('add_to_cart', {
    description: 'Add a dish to the authenticated user cart. Enforces diet and allergen guardrails.',
    inputSchema: { dishId: z.string(), quantity: z.number().int().min(1).max(20).default(1) },
    outputSchema: { cart: z.record(z.any()) }
  }, async ({ dishId, quantity }) => {
    const cart = await addToCart(userId, dishId, quantity);
    return { content: [{ type: 'text', text: JSON.stringify({ cart }) }], structuredContent: { cart } };
  });

  server.registerTool('view_cart', {
    description: 'View the authenticated user cart and complete price/ETA breakdown.',
    inputSchema: {},
    outputSchema: { cart: z.record(z.any()) }
  }, async () => {
    const cart = await viewCart(userId);
    return { content: [{ type: 'text', text: JSON.stringify({ cart }) }], structuredContent: { cart } };
  });

  server.registerTool('preview_order', {
    description: 'Validate the cart and create a 10-minute, single-use backend confirmation ID.',
    inputSchema: {},
    outputSchema: { preview: z.record(z.any()) }
  }, async () => {
    const preview = await previewOrder(userId);
    return { content: [{ type: 'text', text: JSON.stringify({ preview }) }], structuredContent: { preview } };
  });

  server.registerTool('place_order', {
    description: 'Place an order only with an unused, unexpired preview confirmation ID belonging to this user.',
    inputSchema: { confirmationId: z.string().min(1) },
    outputSchema: { order: z.record(z.any()) }
  }, async ({ confirmationId }) => {
    const order = await placeOrder(userId, confirmationId);
    return { content: [{ type: 'text', text: JSON.stringify({ order }) }], structuredContent: { order } };
  });

  server.registerTool('track_order', {
    description: 'Track an order owned by the authenticated user.',
    inputSchema: { orderId: z.string() },
    outputSchema: { order: z.record(z.any()) }
  }, async ({ orderId }) => {
    const order = await trackOrder(userId, orderId);
    return { content: [{ type: 'text', text: JSON.stringify({ order }) }], structuredContent: { order } };
  });

  server.registerTool('cancel_order', {
    description: 'Cancel an owned order only while it is PLACED or ACCEPTED.',
    inputSchema: { orderId: z.string() },
    outputSchema: { order: z.record(z.any()) }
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

app.post('/api/agent/chat', async (req, res) => {
  const userId = (req as AuthedRequest).authUser.id;
  const parsed = z.object({
    message: z.string().min(1),
    conversationId: z.string().optional()
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const profile = await prisma.userProfile.findUnique({ where: { userId } });
  const text = parsed.data.message.toLowerCase();
  let response: any;
  const trace: any[] = [];

  const quantityRequest = text.match(/(?:order\s+)?(\d+)\s+(?:paneer|biryani|dosa|pizza|burger|dish|item)/);
  if (quantityRequest && profile) {
    const quantity = Number(quantityRequest[1]);
    const estimatedDishPrice = 250;
    if (quantity * estimatedDishPrice > 2000) {
      response = {
        message: `The estimated total for ${quantity} items is above ₹2,000. Please confirm explicitly before I proceed.`,
        trace
      };
      return res.json({ ...response, conversationId: parsed.data.conversationId || null });
    }
  }

  if (/(place|confirm|yes.*order|place.*order)/.test(text)) {
    trace.push({ tool: 'view_cart', status: 'running' });
    const cart = await viewCart(userId);
    trace[trace.length - 1].status = 'complete';
    if (!cart.items.length) {
      response = { message: 'Your cart is empty. Ask me to find and add a dish first.', trace };
    } else if (text.includes('yes') || text.includes('confirm') || text.includes('place')) {
      trace.push({ tool: 'preview_order', status: 'running' });
      try {
        const preview = await previewOrder(userId);
        trace[trace.length - 1].status = 'complete';
        if (preview.requiresHighBudgetConfirmation && !text.includes('confirm')) {
          response = { message: `This order is ₹${preview.total}, above ₹2,000. Please confirm explicitly by saying “confirm this order”.`, preview, trace };
        } else {
          trace.push({ tool: 'place_order', status: 'running' });
          const order = await placeOrder(userId, preview.confirmationId);
          trace[trace.length - 1].status = 'complete';
          response = { message: `Order ${order.id} placed successfully with status ${order.status}.`, order, trace };
        }
      } catch (error: any) {
        trace[trace.length - 1].status = 'error';
        response = { message: error.message, trace };
      }
    }
  } else if (/cart|checkout|preview|total/.test(text)) {
    trace.push({ tool: 'view_cart', status: 'running' });
    const cart = await viewCart(userId);
    trace[trace.length - 1].status = 'complete';
    response = { message: 'Here is your complete live cart.', cart, trace };
  } else if (/find|search|under|spicy|lunch|dinner|biryani|dosa|paneer|prawn|vegetarian|jain|food/.test(text)) {
    trace.push({ tool: 'search_restaurants', status: 'running' });
    const city = profile?.city || 'Bengaluru';
    const maxPriceMatch = text.match(/(?:under|below|₹|rs\.? ?)(\d+)/);
    const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1]) : undefined;
    const diet = profile?.diet as any;
    const restaurants = await searchRestaurants({ city, diet, maxPrice, maxEtaMinutes: text.match(/30|thirty/) ? 30 : undefined });
    trace[trace.length - 1].status = 'complete';

    if (!restaurants.length) {
      response = { message: 'I could not find an open restaurant matching those constraints. Would you like to relax the budget or delivery ETA?', trace };
    } else {
      const top = restaurants[0];
      trace.push({ tool: 'get_menu', status: 'running' });
      const menu = await getMenu(top.id);
      trace[trace.length - 1].status = 'complete';
      const allergens = JSON.parse(profile?.allergens || '[]') as string[];
      const candidates = menu.dishes.filter((dish: any) => {
        if (diet === 'veg' && dish.vegType !== 'veg') return false;
        if (diet === 'jain' && !dish.jainFriendly) return false;
        if (diet === 'eggetarian' && !['veg', 'egg'].includes(dish.vegType)) return false;
        if (maxPrice && dish.price > maxPrice) return false;
        const dishAllergens = dish.allergens.map((item: string) => item.toLowerCase().replace(/s$/, ''));
        if (allergens.some((item) => dishAllergens.includes(item.toLowerCase().replace(/s$/, '')))) return false;
        if (text.includes('spicy') && dish.spiceLevel < 4) return false;
        return true;
      }).slice(0, 5);
      response = {
        message: candidates.length
          ? `I found ${top.name} in ${city}. Select a dish below, or say “add D0001” to add it to your cart.`
          : `I found ${top.name}, but no dish on its menu is safely compatible with your restrictions. Would you like another cuisine or budget?`,
        restaurants,
        dishes: candidates,
        trace
      };
    }
  } else if (/add\s+(D\d+)/.test(text)) {
    const dishId = text.match(/add\s+(D\d+)/i)![1].toUpper();
    try {
      trace.push({ tool: 'add_to_cart', status: 'running' });
      const cart = await addToCart(userId, dishId, 1);
      trace[trace.length - 1].status = 'complete';
      response = { message: 'Added the compatible dish to your cart.', cart, trace };
    } catch (error: any) {
      trace.push({ tool: 'add_to_cart', status: 'error' });
      response = { message: error.message, trace };
    }
  } else if (/track|status/.test(text)) {
    response = { message: 'Provide an order ID to track, for example: track TWM123.', trace };
  } else {
    response = {
      message: 'Tell me the cuisine or dish, city, dietary preference, budget, and delivery-time limit. I will only recommend dishes that match your guardrails.',
      trace
    };
  }

  res.json({ ...response, conversationId: parsed.data.conversationId || null });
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
