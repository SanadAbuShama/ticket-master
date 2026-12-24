ALTER TYPE "event_currency" RENAME TO "currency";--> statement-breakpoint
ALTER TABLE "order_items" RENAME COLUMN "price" TO "unit_price";--> statement-breakpoint
ALTER TABLE "order_items" RENAME CONSTRAINT "chk_order_items_price_not_negative" TO "chk_order_items_unit_price_not_negative";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "total_amount" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "currency" "currency" NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" DROP COLUMN "currency";--> statement-breakpoint
ALTER TABLE "order_items" DROP COLUMN "updated_at";--> statement-breakpoint
ALTER TABLE "tickets" ALTER COLUMN "code" SET DATA TYPE varchar(32) USING "code"::varchar(32);--> statement-breakpoint
CREATE INDEX "idx_order_items_ticket_type_id" ON "order_items" ("ticket_type_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_orders_one_pending_per_buyer" ON "orders" ("event_id","buyer_email") WHERE "status" = 'pending_payment';--> statement-breakpoint
CREATE INDEX "idx_orders_status_expires_at" ON "orders" ("status","expires_at");--> statement-breakpoint
CREATE INDEX "idx_orders_user_id_created_at" ON "orders" ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_total_non_negative" CHECK ("total_amount" >= 0);--> statement-breakpoint
ALTER TABLE "order_items" DROP CONSTRAINT "chk_order_items_unit_price_not_negative", ADD CONSTRAINT "chk_order_items_unit_price_not_negative" CHECK ("unit_price" >= 0);