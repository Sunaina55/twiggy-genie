import {
  pgTable,
  text,
  integer,
  boolean,
  doublePrecision,
  uuid,
  timestamp,
  pgEnum
} from "drizzle-orm/pg-core";

export const restaurants = pgTable("restaurants", {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
});

export const dishes = pgTable("dishes", {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: text("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
})

export const dietEnum = pgEnum("diet_type", [
  "veg",
  "jain",
  "eggetarian",
  "nonveg"
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  city: text("city").notNull(),
  address: text("address"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  diet: dietEnum("diet").notNull(),
  allergens: text("allergens").array().notNull().default([]),
  budget: integer("budget").notNull().default(500),
  createdAt: timestamp("created_at", {
    withTimezone: true
  }).defaultNow().notNull(),
});
