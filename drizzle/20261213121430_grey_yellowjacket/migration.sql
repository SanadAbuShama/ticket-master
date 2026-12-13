CREATE TYPE "event_currency" AS ENUM('USD', 'ILS');--> statement-breakpoint
ALTER TABLE "ticket_types" RENAME COLUMN "sale_start" TO "sales_start";--> statement-breakpoint
ALTER TABLE "ticket_types" RENAME COLUMN "sale_end" TO "sales_end";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "currency" "event_currency" NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_types" DROP COLUMN "currency";--> statement-breakpoint
ALTER TABLE "ticket_types" DROP CONSTRAINT "chk_ticket_types_sale_end_after_start", ADD CONSTRAINT "chk_ticket_types_sale_end_after_start" CHECK ("sales_end" > "sales_start");