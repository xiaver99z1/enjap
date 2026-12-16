import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import crypto from "node:crypto";
import { z } from "zod";
import {
  cartItems,
  foodDetails,
  getDb,
  medicineDetails,
  orderItems,
  orders,
  prescriptions,
  products,
  siteSettings,
} from "@/db";
import { phoneNumberSchema } from "@/lib/validation/auth";
import { DEFAULT_SITE_BRANDING } from "@/lib/validation/branding";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";
import { buildProductMediaPath } from "@/server/storage/r2";

const createOrderSchema = z.object({
  shippingCountry: z.string().trim().min(2).max(3),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive().max(500),
        prescriptionId: z.string().uuid().optional(),
      }),
    )
    .min(1)
    .max(50),
});

export const createOrderFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => createOrderSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "create", {
      type: "order",
      ownerId: subject?.id,
    });

    if (!subject) {
      throw new Error("Authenticated subject missing after authorization check.");
    }

    const db = getDb();
    const now = new Date();
    const productIds = [...new Set(data.items.map((item) => item.productId))];

    const [catalogRows, [settingsRow]] = await Promise.all([
      db
        .select()
        .from(products)
        .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
        .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
        .where(inArray(products.id, productIds)),
      db
        .select({
          systemFeeCents: siteSettings.systemFeeCents,
          minTransactionCents: siteSettings.minTransactionCents,
        })
        .from(siteSettings)
        .where(eq(siteSettings.id, "default"))
        .limit(1),
    ]);

    const catalogById = new Map(catalogRows.map((row) => [row.products.id, row]));

    const prescriptionIds = data.items
      .map((item) => item.prescriptionId)
      .filter((id): id is string => Boolean(id));

    const prescriptionRows =
      prescriptionIds.length > 0
        ? await db
            .select()
            .from(prescriptions)
            .where(
              and(
                inArray(prescriptions.id, prescriptionIds),
                eq(prescriptions.userId, subject.id),
              ),
            )
        : [];
    const prescriptionById = new Map(prescriptionRows.map((rx) => [rx.id, rx]));

    let subtotalCents = 0;
    const verifiedItems: Array<{
      productId: string;
      category: "medicine" | "office_supplies" | "food";
      quantity: number;
      unitPriceCents: number;
      prescriptionId: string | null;
    }> = [];

    for (const item of data.items) {
      const entry = catalogById.get(item.productId);
      if (!entry) {
        throw new Error(`Product '${item.productId}' was not found.`);
      }

      const product = entry.products;
      if (product.stockQty !== null && product.stockQty < item.quantity) {
        throw new Error(`Insufficient stock for '${product.name}'.`);
      }

      const med = entry.medicine_details;
      const food = entry.food_details;
      const rx = item.prescriptionId ? prescriptionById.get(item.prescriptionId) : undefined;

      const isPrescriptionValid = Boolean(
        rx &&
          rx.userId === subject.id &&
          rx.status === "approved" &&
          (!rx.expiresAt || rx.expiresAt > now),
      );

      const isExpired =
        (med ? med.expiryDate <= now : false) || (food ? food.expiryDate <= now : false);

      assertAuthorized(
        subject,
        "purchase",
        {
          type: "product",
          id: product.id,
          ownerId: rx?.userId ?? subject.id,
          category: product.category,
          isActive: product.isActive,
          stockQty: product.stockQty,
          requiresPrescription: med?.requiresPrescription ?? false,
          ageRestricted: med?.ageRestricted ?? false,
          perishable: food?.perishable ?? false,
          isExpired,
          prescriptionApproved: isPrescriptionValid,
          supportedShippingCountries: food?.shippingZones,
        },
        {
          shippingCountry: data.shippingCountry,
          now,
        },
      );

      subtotalCents += product.priceCents * item.quantity;
      verifiedItems.push({
        productId: product.id,
        category: product.category,
        quantity: item.quantity,
        unitPriceCents: product.priceCents,
        prescriptionId: rx?.id ?? null,
      });
    }

    const systemFeeCents =
      settingsRow?.systemFeeCents ?? DEFAULT_SITE_BRANDING.systemFeeCents;
    const minTransactionCents =
      settingsRow?.minTransactionCents ??
      DEFAULT_SITE_BRANDING.minTransactionCents;

    if (subtotalCents < minTransactionCents) {
      throw new Error(
        `Minimum transaction is ₱${(minTransactionCents / 100).toFixed(2)} before the ₱${(systemFeeCents / 100).toFixed(2)} system fee.`,
      );
    }

    const totalCents = subtotalCents + systemFeeCents;
    const orderId = crypto.randomUUID();

    const [createdRows] = await db.batch([
      db
        .insert(orders)
        .values({
          id: orderId,
          userId: subject.id,
          status: "pending",
          shippingCountry: data.shippingCountry.toUpperCase(),
          subtotalCents,
          systemFeeCents,
          totalCents,
        })
        .returning(),
      db.insert(orderItems).values(
        verifiedItems.map((item) => ({
          orderId,
          productId: item.productId,
          category: item.category,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          prescriptionId: item.prescriptionId,
        })),
      ),
    ]);

    const createdOrder = createdRows[0];
    if (!createdOrder) {
      throw new Error("Failed to create order.");
    }

    return createdOrder;
  });

const checkoutCartSchema = z.object({
  deliveryAddress: z
    .string()
    .trim()
    .min(5, "Please enter a delivery address.")
    .max(300, "Delivery address must be at most 300 characters."),
  contactPhone: phoneNumberSchema,
  notes: z.string().trim().max(300).optional().default(""),
  shippingCountry: z.string().trim().min(2).max(3).default("PH"),
});

export const checkoutCartFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => checkoutCartSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "create", {
      type: "order",
      ownerId: subject?.id,
    });

    if (!subject) {
      throw new Error("Please sign in to checkout.");
    }

    const db = getDb();
    const [cartRows, [settingsRow]] = await Promise.all([
      db
        .select()
        .from(cartItems)
        .innerJoin(products, eq(cartItems.productId, products.id))
        .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
        .where(eq(cartItems.userId, subject.id)),
      db
        .select({
          systemFeeCents: siteSettings.systemFeeCents,
          minTransactionCents: siteSettings.minTransactionCents,
        })
        .from(siteSettings)
        .where(eq(siteSettings.id, "default"))
        .limit(1),
    ]);

    if (cartRows.length === 0) {
      throw new Error("Your cart is empty.");
    }

    const now = new Date();
    let subtotalCents = 0;

    const verifiedItems: Array<{
      productId: string;
      category: "medicine" | "office_supplies" | "food";
      quantity: number;
      unitPriceCents: number;
      hasTrackedStock: boolean;
    }> = [];

    for (const row of cartRows) {
      const product = row.products;
      const qty = row.cart_items.quantity;
      const food = row.food_details;

      if (product.stockQty !== null && product.stockQty < qty) {
        throw new Error(`Insufficient stock for '${product.name}'.`);
      }

      const isExpired = food ? food.expiryDate <= now : false;

      assertAuthorized(
        subject,
        "purchase",
        {
          type: "product",
          id: product.id,
          ownerId: subject.id,
          category: product.category,
          isActive: product.isActive,
          stockQty: product.stockQty,
          perishable: food?.perishable ?? false,
          isExpired,
          supportedShippingCountries: food?.shippingZones,
        },
        {
          shippingCountry: data.shippingCountry,
          now,
        },
      );

      subtotalCents += product.priceCents * qty;
      verifiedItems.push({
        productId: product.id,
        category: product.category,
        quantity: qty,
        unitPriceCents: product.priceCents,
        hasTrackedStock: product.stockQty !== null,
      });
    }

    const systemFeeCents =
      settingsRow?.systemFeeCents ?? DEFAULT_SITE_BRANDING.systemFeeCents;
    const minTransactionCents =
      settingsRow?.minTransactionCents ??
      DEFAULT_SITE_BRANDING.minTransactionCents;

    if (subtotalCents < minTransactionCents) {
      throw new Error(
        `Minimum transaction is ₱${(minTransactionCents / 100).toFixed(2)} before the ₱${(systemFeeCents / 100).toFixed(2)} system fee.`,
      );
    }

    const totalCents = subtotalCents + systemFeeCents;
    const orderId = crypto.randomUUID();

    const insertOrderQuery = db
      .insert(orders)
      .values({
        id: orderId,
        userId: subject.id,
        status: "pending",
        shippingCountry: data.shippingCountry.toUpperCase(),
        subtotalCents,
        systemFeeCents,
        totalCents,
        deliveryAddress: data.deliveryAddress,
        contactPhone: data.contactPhone,
        notes: data.notes.length > 0 ? data.notes : null,
      })
      .returning();

    const insertItemsQuery = db.insert(orderItems).values(
      verifiedItems.map((item) => ({
        orderId,
        productId: item.productId,
        category: item.category,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        prescriptionId: null,
      })),
    );

    const clearCartQuery = db
      .delete(cartItems)
      .where(eq(cartItems.userId, subject.id));

    const stockUpdateQueries = verifiedItems
      .filter((item) => item.hasTrackedStock)
      .map((item) =>
        db
          .update(products)
          .set({
            stockQty: sql`GREATEST(0, ${products.stockQty} - ${item.quantity})`,
            updatedAt: now,
          })
          .where(eq(products.id, item.productId)),
      );

    const [createdRows] = await db.batch([
      insertOrderQuery,
      insertItemsQuery,
      clearCartQuery,
      ...stockUpdateQueries,
    ]);

    const createdOrder = createdRows[0];
    if (!createdOrder) {
      throw new Error("Failed to complete checkout.");
    }

    return createdOrder;
  });

export interface OrderHistoryEntry {
  id: string;
  status: string;
  subtotalCents: number;
  systemFeeCents: number;
  totalCents: number;
  deliveryAddress: string | null;
  contactPhone: string | null;
  notes: string | null;
  createdAt: Date;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    imageUrl: string | null;
    category: "medicine" | "office_supplies" | "food";
    quantity: number;
    unitPriceCents: number;
  }>;
}

export const listMyOrdersFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<OrderHistoryEntry[]> => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    if (!subject) {
      return [];
    }

    assertAuthorized(subject, "read", {
      type: "order",
      ownerId: subject.id,
    });

    const db = getDb();
    const userOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, subject.id))
      .orderBy(desc(orders.createdAt));

    if (userOrders.length === 0) {
      return [];
    }

    const orderIds = userOrders.map((o) => o.id);
    const itemRows = await db
      .select()
      .from(orderItems)
      .innerJoin(products, eq(orderItems.productId, products.id))
      .where(inArray(orderItems.orderId, orderIds));

    const itemsByOrder = new Map<string, OrderHistoryEntry["items"]>();
    for (const row of itemRows) {
      const list = itemsByOrder.get(row.order_items.orderId) ?? [];
      list.push({
        id: row.order_items.id,
        productId: row.products.id,
        productName: row.products.name,
        imageUrl: row.products.imageKey
          ? buildProductMediaPath(row.products.imageKey)
          : row.products.imageUrl,
        category: row.order_items.category,
        quantity: row.order_items.quantity,
        unitPriceCents: row.order_items.unitPriceCents,
      });
      itemsByOrder.set(row.order_items.orderId, list);
    }

    return userOrders.map((o) => ({
      id: o.id,
      status: o.status,
      subtotalCents: o.subtotalCents,
      systemFeeCents: o.systemFeeCents,
      totalCents: o.totalCents,
      deliveryAddress: o.deliveryAddress,
      contactPhone: o.contactPhone,
      notes: o.notes,
      createdAt: o.createdAt,
      items: itemsByOrder.get(o.id) ?? [],
    }));
  },
);
