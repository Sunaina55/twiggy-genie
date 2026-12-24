import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { db, pool } from "./index.js";
import { restaurants, dishes } from "./schema.js";

type RestaurantData = {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    lat: number;
    lng: number;
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
};
type DishData = {
    id: string;
    restaurant_id: string;
    name: string;
    veg_type: string;
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    rating: number;
};

async function seed() {
    try {
        const filePath = resolve(
            process.cwd(),
            "../data/restaurants.json"
        );

        const data: RestaurantData[] = JSON.parse(
            readFileSync(filePath, "utf-8")
        );

        const rows = data.map((restaurant) => ({
            id: restaurant.id,
            name: restaurant.name,
            city: restaurant.city,
            cuisine: restaurant.cuisine,
            description: restaurant.description,
            lat: restaurant.lat,
            lng: restaurant.lng,
            rating: restaurant.rating,
            openHours: restaurant.open_hours,
            isOpen: restaurant.is_open,
            priceBand: restaurant.price_band,
        }));

        await db.insert(restaurants)
            .values(rows)
            .onConflictDoNothing();

        const saved = await db.select().from(restaurants);

        console.log("Restaurants in database:", saved.length);
        const dishPath = resolve(
            process.cwd(),
            "../data/dishes.json"
        );

        const dishData: DishData[] = JSON.parse(
            readFileSync(dishPath, "utf-8")
        );

        const dishRows = dishData.map((dish) => ({
            id: dish.id,
            restaurantId: dish.restaurant_id,
            name: dish.name,
            vegType: dish.veg_type,
            jainFriendly: dish.jain_friendly,
            spiceLevel: dish.spice_level,
            allergens: dish.allergens,
            price: dish.price,
            prepMinutes: dish.prep_minutes,
            rating: dish.rating,
        }));

        for (let i = 0; i < dishRows.length; i += 500) {
            await db.insert(dishes)
                .values(dishRows.slice(i, i + 500))
                .onConflictDoNothing();
        }

        const savedDishes = await db.select().from(dishes);

        console.log("Dishes in database:", savedDishes.length);
    } catch (error) {
        console.error("Seeding failed:", error);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

seed();