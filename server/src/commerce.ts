import crypto from 'node:crypto';
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

const cityCenters: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 }
};

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (value: number) => value * Math.PI / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function normalizeAllergen(value: string) {
  const normalized = value.toLowerCase().replace(/[_-]/g, ' ').replace(/s$/, '').trim();
  if (['milk', 'lactose'].includes(normalized)) return 'dairy';
  return normalized;
}

export function dishMatchesDiet(dish: { vegType: string; jainFriendly: boolean }, diet: Diet) {
  if (diet === 'jain') return dish.jainFriendly && dish.vegType === 'veg';
  if (diet === 'veg') return dish.vegType === 'veg';
  if (diet === 'eggetarian') return dish.vegType === 'veg' || dish.vegType === 'egg';
  return true;
}

export function dishContainsAllergen(dish: { allergens: string }, allergens: string[]) {
  const dishAllergens = (JSON.parse(dish.allergens || '[]') as string[]).map(normalizeAllergen);
  return allergens.some((allergen) => dishAllergens.includes(normalizeAllergen(allergen)));
}

export async function getProfile(userId: string) {
  return prisma.userProfile.findUnique({ where: { userId } });
}

export async function searchRestaurants(input: {
  city?: string;
  cuisine?: string;
  dishQuery?: string;
  diet?: Diet;
  allergens?: string[];
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  latitude?: number;
  longitude?: number;
}) {
  const restaurants = await prisma.restaurant.findMany({
    where: {
      ...(input.city ? { city: input.city } : {}),
      ...(input.minRating ? { rating: { gte: input.minRating } } : {})
    },
    include: { dishes: true }
  });
  const destination = input.latitude && input.longitude
    ? { lat: input.latitude, lng: input.longitude }
    : cityCenters[input.city || 'Bengaluru'] || cityCenters.Bengaluru;

  return restaurants
    .filter((restaurant) => !input.cuisine || restaurant.cuisine.toLowerCase().includes(input.cuisine.toLowerCase()))
    .map((restaurant) => {
      const compatible = restaurant.dishes.filter((dish) => {
        if (input.diet && !dishMatchesDiet(dish, input.diet)) return false;
        if (input.allergens?.length && dishContainsAllergen(dish, input.allergens)) return false;
        if (input.maxPrice && dish.price > input.maxPrice) return false;
        if (input.minSpiceLevel !== undefined && dish.spiceLevel < input.minSpiceLevel) return false;
        if (input.maxSpiceLevel !== undefined && dish.spiceLevel > input.maxSpiceLevel) return false;
        if (input.dishQuery) {
          const normalizeWord = (word: string) => word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
          const words = input.dishQuery.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(normalizeWord);
          const name = ` ${dish.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(normalizeWord).join(' ')} `;
          if (!words.every((word) => name.includes(` ${word} `))) return false;
        }
        return true;
      });
      const quickestPrep = compatible.length
        ? Math.min(...compatible.map((dish) => dish.prepMinutes))
        : Math.min(...restaurant.dishes.map((dish) => dish.prepMinutes));
      const distanceKm = haversineKm(destination, { lat: restaurant.lat, lng: restaurant.lng });
      const travelMinutes = Math.max(8, Math.round(distanceKm / 25 * 60));
      return {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        rating: restaurant.rating,
        isOpen: restaurant.isOpen,
        travelMinutes,
        deliveryEtaMinutes: quickestPrep + travelMinutes,
        distanceKm: Math.round(distanceKm * 10) / 10,
        compatibleDishes: compatible.length
      };
    })
    .filter((restaurant) => restaurant.isOpen)
    .filter((restaurant) => restaurant.compatibleDishes > 0)
    .filter((restaurant) => !input.maxEtaMinutes || restaurant.deliveryEtaMinutes <= input.maxEtaMinutes)
    .sort((a, b) => b.rating - a.rating);
}

export async function getMenu(restaurantId: string) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: { dishes: true }
  });
  if (!restaurant) throw Object.assign(new Error('Restaurant not found'), { status: 404 });
  return {
    restaurant: {
      id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine,
      rating: restaurant.rating, isOpen: restaurant.isOpen, openHours: restaurant.openHours
    },
    dishes: restaurant.dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: JSON.parse(dish.allergens),
      allergenInformation: JSON.parse(dish.allergens || '[]').length
        ? 'Listed allergens only; ingredients and cross-contamination are not available.'
        : 'Unknown; the dataset lists no allergens, which does not verify this dish is allergen-free.',
      ingredientDataAvailable: false,
      crossContaminationKnown: false,
      price: dish.price,
      prepMinutes: dish.prepMinutes,
      rating: dish.rating
    })),
    dietaryDataNotice: 'Jain-friendly status is based only on the explicit dataset flag. Ingredients and cross-contamination are not documented; confirm restrictions with the restaurant.'
  };
}

export async function ensureCart(userId: string) {
  return prisma.cart.upsert({
    where: { userId },
    create: { userId },
    update: {},
    include: { items: { include: { dish: { include: { restaurant: true } } } } }
  });
}

export async function addToCart(userId: string, dishId: string, quantity: number, extraAllergens: string[] = []) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw Object.assign(new Error('Quantity must be between 1 and 20'), { status: 400 });
  }
  const dish = await prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } });
  if (!dish) throw Object.assign(new Error('Dish not found'), { status: 404 });
  if (!dish.restaurant.isOpen) throw Object.assign(new Error('Restaurant is closed'), { status: 409 });
  const profile = await getProfile(userId);
  if (profile) {
    const diet = profile.diet as Diet;
    if (!dishMatchesDiet(dish, diet)) throw Object.assign(new Error(`Dish violates your ${diet} dietary preference`), { status: 422 });
    const allergens = [...JSON.parse(profile.allergens || '[]') as string[], ...extraAllergens];
    if (dishContainsAllergen(dish, allergens)) throw Object.assign(new Error('Dish contains one of your declared allergens'), { status: 422 });
  }
  const cart = await ensureCart(userId);
  const existingRestaurantId = cart.items[0]?.dish.restaurantId;
  if (existingRestaurantId && existingRestaurantId !== dish.restaurantId) {
    throw Object.assign(new Error('Your cart can contain one restaurant at a time. Remove the current items before switching restaurants.'), { status: 409 });
  }
  await prisma.cartItem.upsert({
    where: { cartId_dishId: { cartId: cart.id, dishId } },
    create: { cartId: cart.id, dishId, quantity },
    update: { quantity: { increment: quantity } }
  });
  return viewCart(userId);
}

export async function updateCartItem(userId: string, dishId: string, quantity: number) {
  const cart = await ensureCart(userId);
  const existing = await prisma.cartItem.findUnique({
    where: { cartId_dishId: { cartId: cart.id, dishId } }
  });
  if (!existing) throw Object.assign(new Error('Dish is not in the cart'), { status: 404 });
  if (quantity <= 0) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id, dishId } });
  } else {
    if (!Number.isInteger(quantity) || quantity > 20) throw Object.assign(new Error('Quantity must be between 1 and 20'), { status: 400 });
    if (quantity > existing.quantity) {
      const dish = await prisma.dish.findUnique({ where: { id: dishId }, include: { restaurant: true } });
      if (!dish) throw Object.assign(new Error('Dish not found'), { status: 404 });
      if (!dish.restaurant.isOpen) throw Object.assign(new Error('Restaurant is closed'), { status: 409 });
      const profile = await getProfile(userId);
      if (profile) {
        const diet = profile.diet as Diet;
        if (!dishMatchesDiet(dish, diet)) throw Object.assign(new Error(`Dish violates your ${diet} dietary preference`), { status: 422 });
        if (dishContainsAllergen(dish, JSON.parse(profile.allergens || '[]') as string[])) {
          throw Object.assign(new Error('Dish contains one of your declared allergens'), { status: 422 });
        }
      }
    }
    await prisma.cartItem.updateMany({ where: { cartId: cart.id, dishId }, data: { quantity } });
  }
  return viewCart(userId);
}

export async function viewCart(userId: string) {
  const cart = await ensureCart(userId);
  const items = await prisma.cartItem.findMany({
    where: { cartId: cart.id },
    include: { dish: { include: { restaurant: true } } },
    orderBy: { id: 'asc' }
  });
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.dish.price, 0);
  const restaurant = items[0]?.dish.restaurant;
  const profile = await getProfile(userId);
  const destination = cityCenters[profile?.city || 'Bengaluru'] || cityCenters.Bengaluru;
  let etaMinutes = 0;
  if (restaurant) {
    const distanceKm = haversineKm(destination, { lat: restaurant.lat, lng: restaurant.lng });
    const prep = Math.max(...items.map((item) => item.dish.prepMinutes));
    etaMinutes = prep + Math.max(8, Math.round(distanceKm / 25 * 60));
  }
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, isOpen: restaurant.isOpen } : null,
    items: items.map((item) => ({
      dishId: item.dish.id,
      name: item.dish.name,
      price: item.dish.price,
      quantity: item.quantity,
      allergens: JSON.parse(item.dish.allergens),
      vegType: item.dish.vegType
    })),
    subtotal,
    deliveryFee: subtotal ? 40 : 0,
    taxes: subtotal ? Math.round(subtotal * 0.05) : 0,
    total: subtotal ? subtotal + 40 + Math.round(subtotal * 0.05) : 0,
    etaMinutes
  };
}

export function cartSnapshot(cart: Awaited<ReturnType<typeof viewCart>>) {
  return cart.items
    .map((item) => `${item.dishId}:${item.quantity}`)
    .sort()
    .join('|');
}

export async function previewOrder(userId: string, extraAllergens: string[] = [], excludedIngredients: string[] = []) {
  if (excludedIngredients.length) {
    throw Object.assign(new Error('The dataset does not document ingredients, so these restrictions cannot be verified for a safe order preview.'), { status: 422 });
  }
  const cart = await viewCart(userId);
  if (!cart.items.length) throw Object.assign(new Error('Cart is empty'), { status: 400 });
  const restaurants = await prisma.restaurant.findMany({
    where: { id: cart.restaurant!.id }
  });
  if (!restaurants[0]?.isOpen) throw Object.assign(new Error('Restaurant is closed'), { status: 409 });
  const profile = await getProfile(userId);
  if (profile) {
    const allergens = [...JSON.parse(profile.allergens || '[]') as string[], ...extraAllergens];
    for (const item of cart.items) {
      const dish = await prisma.dish.findUnique({ where: { id: item.dishId } });
      if (!dish) throw Object.assign(new Error('A cart item no longer exists'), { status: 409 });
      if (!dishMatchesDiet(dish, profile.diet as Diet)) throw Object.assign(new Error('Cart violates dietary preferences'), { status: 422 });
      if (dishContainsAllergen(dish, allergens)) throw Object.assign(new Error('Cart contains a declared allergen'), { status: 422 });
    }
  }
  const confirmationId = crypto.randomBytes(32).toString('hex');
  const snapshot = cartSnapshot(cart);
  await prisma.orderConfirmation.create({
    data: {
      id: confirmationId,
      userId,
      cartHash: crypto.createHash('sha256').update(snapshot).digest('hex'),
      snapshot,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000)
    }
  });
  return {
    confirmationId,
    expiresInSeconds: 600,
    requiresHighBudgetConfirmation: cart.total > 2000,
    ...cart
  };
}

export async function placeOrder(
  userId: string,
  confirmationId: string,
  paymentMethod: 'Pay at Stall' | 'Online' = 'Online',
  extraAllergens: string[] = [],
  excludedIngredients: string[] = []
) {
  if (!confirmationId) throw Object.assign(new Error('A valid preview confirmation ID is required'), { status: 400 });
  return prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({ where: { id: confirmationId } });
    if (!confirmation) throw Object.assign(new Error('Invalid confirmation ID'), { status: 400 });
    if (confirmation.userId !== userId) throw Object.assign(new Error('Confirmation does not belong to this user'), { status: 403 });
    if (confirmation.usedAt) throw Object.assign(new Error('Confirmation has already been used'), { status: 409 });
    if (confirmation.expiresAt <= new Date()) throw Object.assign(new Error('Confirmation has expired'), { status: 410 });
    if (excludedIngredients.length) {
      throw Object.assign(new Error('The dataset does not document ingredients, so these restrictions cannot be verified for a safe order.'), { status: 422 });
    }

    const txCartItems = await tx.cartItem.findMany({
      where: { cart: { userId } },
      include: { dish: { include: { restaurant: true } } }
    });
    const cart = {
      items: txCartItems.map((item) => ({
        dishId: item.dish.id,
        name: item.dish.name,
        price: item.dish.price,
        quantity: item.quantity,
        allergens: JSON.parse(item.dish.allergens),
        vegType: item.dish.vegType
      })),
      restaurant: txCartItems[0]?.dish.restaurant
        ? { id: txCartItems[0].dish.restaurant.id, name: txCartItems[0].dish.restaurant.name, isOpen: txCartItems[0].dish.restaurant.isOpen }
        : null,
      subtotal: txCartItems.reduce((sum, item) => sum + item.quantity * item.dish.price, 0),
      deliveryFee: txCartItems.length ? 40 : 0,
      taxes: txCartItems.length ? Math.round(txCartItems.reduce((sum, item) => sum + item.quantity * item.dish.price, 0) * 0.05) : 0,
      total: 0,
      etaMinutes: 0
    };
    cart.taxes = cart.deliveryFee ? cart.taxes : 0;
    cart.total = cart.subtotal + cart.deliveryFee + cart.taxes;
    const snapshot = cartSnapshot(cart);
    if (snapshot !== confirmation.snapshot) throw Object.assign(new Error('Cart changed since preview'), { status: 409 });
    if (!cart.items.length || !cart.restaurant) throw Object.assign(new Error('Cart is empty'), { status: 400 });
    const restaurant = await tx.restaurant.findUnique({ where: { id: cart.restaurant.id } });
    if (!restaurant?.isOpen) throw Object.assign(new Error('Restaurant is closed'), { status: 409 });

    const profile = await tx.userProfile.findUnique({ where: { userId } });
    const destination = cityCenters[profile?.city || 'Bengaluru'] || cityCenters.Bengaluru;
    const etaMinutes = txCartItems.length
      ? Math.max(...txCartItems.map((item) => item.dish.prepMinutes)) +
        Math.max(8, Math.round(haversineKm(destination, { lat: restaurant.lat, lng: restaurant.lng }) / 25 * 60))
      : 0;
    if (profile) {
      const allergens = [...JSON.parse(profile.allergens || '[]') as string[], ...extraAllergens];
      for (const item of cart.items) {
        const dish = await tx.dish.findUnique({ where: { id: item.dishId } });
        if (!dish || !dishMatchesDiet(dish, profile.diet as Diet) || dishContainsAllergen(dish, allergens)) {
          throw Object.assign(new Error('Order violates dietary or allergen restrictions'), { status: 422 });
        }
      }
    }

    await tx.orderConfirmation.update({
      where: { id: confirmationId },
      data: { usedAt: new Date() }
    });
    const order = await tx.order.create({
      data: {
        userId,
        restaurantId: cart.restaurant.id,
        status: 'PLACED',
        subtotal: cart.subtotal,
        deliveryFee: cart.deliveryFee,
        taxes: cart.taxes,
        total: cart.total,
        etaMinutes,
        paymentMethod,
        statusHistory: { create: { status: 'PLACED' } },
        items: {
          create: await Promise.all(cart.items.map(async (item) => {
            return { dishId: item.dishId, name: item.name, price: item.price, quantity: item.quantity };
          }))
        }
      },
      include: { items: true, statusHistory: true }
    });
    await tx.cartItem.deleteMany({ where: { cart: { userId } } });
    return order;
  });
}

export async function trackOrder(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: { items: true, statusHistory: { orderBy: { createdAt: 'asc' } } }
  });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  return order;
}

export async function cancelOrder(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, userId } });
  if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
  if (!['PLACED', 'ACCEPTED'].includes(order.status)) {
    throw Object.assign(new Error('Order can no longer be cancelled'), { status: 409 });
  }
  return prisma.order.update({
    where: { id: orderId },
    data: { status: 'CANCELLED', statusHistory: { create: { status: 'CANCELLED' } } },
    include: { items: true, statusHistory: true }
  });
}
