CREATE TYPE "public"."diet_type" AS ENUM('veg', 'jain', 'eggetarian', 'nonveg');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text,
	"city" text NOT NULL,
	"address" text,
	"lat" double precision,
	"lng" double precision,
	"diet" "diet_type" NOT NULL,
	"allergens" text[] DEFAULT '{}' NOT NULL,
	"budget" integer DEFAULT 500 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
