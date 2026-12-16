ALTER TABLE "cart_items" ADD COLUMN "prescription_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_user_idempotency_idx" ON "orders" USING btree ("user_id","idempotency_key") WHERE "orders"."idempotency_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_stock_qty_non_negative" CHECK ("products"."stock_qty" IS NULL OR "products"."stock_qty" >= 0);--> statement-breakpoint
UPDATE "orders" SET "subtotal_cents" = GREATEST(0, "total_cents" - "system_fee_cents") WHERE "subtotal_cents" = 0 AND "total_cents" > 0;