import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const datasetDir = path.resolve(process.cwd(), 'dataset');
  const restaurants = JSON.parse(fs.readFileSync(path.join(datasetDir, 'restaurants.json'), 'utf8')) as any[];
  const dishes = JSON.parse(fs.readFileSync(path.join(datasetDir, 'dishes.json'), 'utf8')) as any[];

  for (const restaurant of restaurants) {
    const data = {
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
    };
    await prisma.restaurant.upsert({
      where: { id: restaurant.id },
      create: { id: restaurant.id, ...data },
      update: data
    });
  }

  for (const dish of dishes) {
    const data = {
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
    };
    await prisma.dish.upsert({
      where: { id: dish.id },
      create: { id: dish.id, ...data },
      update: data
    });
  }

  console.log(JSON.stringify({
    restaurants: await prisma.restaurant.count(),
    dishes: await prisma.dish.count()
  }));
}

main().finally(() => prisma.$disconnect());
