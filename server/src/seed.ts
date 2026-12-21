import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const datasetDir = path.resolve(process.cwd(), 'dataset');
  const restaurants = JSON.parse(fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf8')) as any[];
  const dishes = JSON.parse(fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf8')) as any[];

  await prisma.orderStatusHistory.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.orderConfirmation.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.cart.deleteMany();
  await prisma.dish.deleteMany();
  await prisma.restaurant.deleteMany();

  for (const restaurant of restaurants) {
    await prisma.restaurant.create({
      data: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: restaurant.description ?? '',
        lat: restaurant.lat,
        lng: restaurant.lng,
        rating: restaurant.rating,
        openHours: restaurant.open_hours ?? '',
        isOpen: Boolean(restaurant.is_open),
        priceBand: restaurant.price_band
      }
    });
  }

  for (const dish of dishes) {
    await prisma.dish.create({
      data: {
        id: dish.id,
        restaurantId: dish.restaurant_id,
        name: dish.name,
        description: dish.description ?? '',
        vegType: dish.veg_type,
        jainFriendly: Boolean(dish.jain_friendly),
        spiceLevel: dish.spice_level,
        allergens: JSON.stringify(dish.allergens ?? []),
        price: dish.price,
        prepMinutes: dish.prep_minutes,
        rating: dish.rating
      }
    });
  }

  console.log(JSON.stringify({
    restaurants: await prisma.restaurant.count(),
    dishes: await prisma.dish.count()
  }));
}

main().finally(() => prisma.$disconnect());
