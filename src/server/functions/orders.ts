import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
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
  stores,
  withDbTransaction,
  type DbTransaction,
} from "@/db";
import { phoneNumberSchema } from "@/lib/validation/auth";
import { DEFAULT_SITE_BRANDING } from "@/lib/validation/branding";
import { assertAuthorized } from "@/server/authz/assert";
import type { Subject } from "@/server/authz/policy";
import { getSessionSubject } from "@/server/authz/session";
import {
  assertProductPurchasable,
  type ValidatedPurchaseItem,
} from "@/server/functions/purchase-guard";
import { buildProductMediaPath } from "@/server/storage/r2";

interface OrderLineRequest {
  productId: string;
  quantity: number;
  prescriptionId?: string | null;
  expectedUnitPriceCents?: number;
}

function isUniqueIdempotencyError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const pgErr = err as { code?: string; constraint?: string };
  return (
    pgErr.code === "23505" &&
    (pgErr.constraint === "orders_user_idempotency_idx" ||
      String(pgErr.constraint ?? "").includes("idempotency"))
  );
}

async function executeValidatedOrderTx(
  tx: DbTransaction,
  params: {
    subject: Subject;
    shippingCountry: string;
    requestedItems: OrderLineRequest[];
    idempotencyKey: string | null;
    deliveryAddress: string | null;
    contactPhone: string | null;
    notes: string | null;
    cartItemIdsToDelete?: string[];
    expectedTotals?: {
      subtotalCents: number;
      systemFeeCents: number;
      totalCents: number;
    };
  },
) {
  const {
    subject,
    shippingCountry,
    requestedItems,
    idempotencyKey,
    deliveryAddress,
    contactPhone,
    notes,
    cartItemIdsToDelete,
    expectedTotals,
  } = params;

  const now = new Date();
  const sortedProductIds = [
    ...new Set(requestedItems.map((item) => item.productId)),
  ].sort();

  const lockedProducts = await tx
    .select()
    .from(products)
    .where(inArray(products.id, sortedProductIds))
    .orderBy(asc(products.id))
    .for("update");

  const productById = new Map(lockedProducts.map((p) => [p.id, p]));

  const storeIds = [
    ...new Set(
      lockedProducts
        .map((p) => p.storeId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const rxIds = [
    ...new Set(
      requestedItems
        .map((item) => item.prescriptionId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [storeRows, medRows, foodRows, rxRows, [settingsRow]] =
    await Promise.all([
      storeIds.length > 0
        ? tx.select().from(stores).where(inArray(stores.id, storeIds))
        : Promise.resolve([]),
      tx
        .select()
        .from(medicineDetails)
        .where(inArray(medicineDetails.productId, sortedProductIds)),
      tx
        .select()
        .from(foodDetails)
        .where(inArray(foodDetails.productId, sortedProductIds)),
      rxIds.length > 0
        ? tx
            .select()
            .from(prescriptions)
            .where(
              and(
                inArray(prescriptions.id, rxIds),
                eq(prescriptions.userId, subject.id),
              ),
            )
        : Promise.resolve([]),
      tx
        .select({
          systemFeeCents: siteSettings.systemFeeCents,
          minTransactionCents: siteSettings.minTransactionCents,
        })
        .from(siteSettings)
        .where(eq(siteSettings.id, "default"))
        .limit(1),
    ]);

  const storeById = new Map(storeRows.map((s) => [s.id, s]));
  const medByProductId = new Map(medRows.map((m) => [m.productId, m]));
  const foodByProductId = new Map(foodRows.map((f) => [f.productId, f]));
  const rxById = new Map(rxRows.map((rx) => [rx.id, rx]));

  let subtotalCents = 0;
  const verifiedItems: ValidatedPurchaseItem[] = [];

  for (const item of requestedItems) {
    const product = productById.get(item.productId);
    if (!product) {
      throw new Error(`Product '${item.productId}' was not found.`);
    }

    if (
      item.expectedUnitPriceCents !== undefined &&
      product.priceCents !== item.expectedUnitPriceCents
    ) {
      throw new Error(
        `Price for '${product.name}' changed while reviewing checkout. Please review the updated summary and try again.`,
      );
    }

    const store = product.storeId ? storeById.get(product.storeId) : undefined;
    const med = medByProductId.get(product.id);
    const food = foodByProductId.get(product.id);
    const rx = item.prescriptionId ? rxById.get(item.prescriptionId) : undefined;

    const verified = assertProductPurchasable({
      subject,
      product,
      store,
      medicine: med,
      food,
      prescription: rx,
      quantity: item.quantity,
      shippingCountry,
      now,
    });

    subtotalCents += verified.unitPriceCents * verified.quantity;
    verifiedItems.push(verified);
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

  if (
    expectedTotals &&
    (subtotalCents !== expectedTotals.subtotalCents ||
      systemFeeCents !== expectedTotals.systemFeeCents ||
      totalCents !== expectedTotals.totalCents)
  ) {
    throw new Error(
      "Your cart or pricing changed while reviewing checkout. Please review the updated summary and try again.",
    );
  }

  for (const item of verifiedItems) {
    if (!item.hasTrackedStock) {
      continue;
    }

    const updatedStockRows = await tx
      .update(products)
      .set({
        stockQty: sql`${products.stockQty} - ${item.quantity}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(products.id, item.productId),
          eq(products.isActive, true),
          gte(products.stockQty, item.quantity),
        ),
      )
      .returning({ id: products.id });

    if (updatedStockRows.length === 0) {
      throw new Error(`Insufficient stock for '${item.name}'.`);
    }
  }

  const orderId = crypto.randomUUID();
  const [createdOrder] = await tx
    .insert(orders)
    .values({
      id: orderId,
      userId: subject.id,
      idempotencyKey,
      status: "pending",
      shippingCountry: shippingCountry.toUpperCase(),
      subtotalCents,
      systemFeeCents,
      totalCents,
      deliveryAddress,
      contactPhone,
      notes,
    })
    .returning();

  if (!createdOrder) {
    throw new Error("Failed to create order.");
  }

  await tx.insert(orderItems).values(
    verifiedItems.map((item) => ({
      orderId,
      productId: item.productId,
      category: item.category,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      prescriptionId: item.prescriptionId,
    })),
  );

  if (cartItemIdsToDelete && cartItemIdsToDelete.length > 0) {
    await tx
      .delete(cartItems)
      .where(
        and(
          eq(cartItems.userId, subject.id),
          inArray(cartItems.id, cartItemIdsToDelete),
        ),
      );
  }

  return createdOrder;
}

const createOrderSchema = z.object({
  shippingCountry: z.string().trim().min(2).max(3),
  idempotencyKey: z.string().uuid().optional(),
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

    const idempotencyKey = data.idempotencyKey ?? null;

    try {
      return await withDbTransaction(async (tx) => {
        if (idempotencyKey) {
          const [existingOrder] = await tx
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.userId, subject.id),
                eq(orders.idempotencyKey, idempotencyKey),
              ),
            )
            .limit(1);

          if (existingOrder) {
            return existingOrder;
          }
        }

        return executeValidatedOrderTx(tx, {
          subject,
          shippingCountry: data.shippingCountry,
          requestedItems: data.items,
          idempotencyKey,
          deliveryAddress: null,
          contactPhone: null,
          notes: null,
        });
      });
    } catch (err) {
      if (idempotencyKey && isUniqueIdempotencyError(err)) {
        const [existingOrder] = await getDb()
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.userId, subject.id),
              eq(orders.idempotencyKey, idempotencyKey),
            ),
          )
          .limit(1);
        if (existingOrder) {
          return existingOrder;
        }
      }
      throw err;
    }
  });

const checkoutCartSchema = z.object({
  expectedUserId: z.string().min(1),
  idempotencyKey: z.string().uuid(),
  expectedItems: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive().max(100),
        unitPriceCents: z.number().int().nonnegative(),
      }),
    )
    .min(1, "Your cart is empty."),
  expectedSubtotalCents: z.number().int().nonnegative(),
  expectedSystemFeeCents: z.number().int().nonnegative(),
  expectedTotalCents: z.number().int().nonnegative(),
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

    if (subject.id !== data.expectedUserId) {
      throw new Error(
        "Your signed-in account changed while checkout was open. Refresh the cart page before ordering.",
      );
    }

    try {
      return await withDbTransaction(async (tx) => {
        const [existingOrder] = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.userId, subject.id),
              eq(orders.idempotencyKey, data.idempotencyKey),
            ),
          )
          .limit(1);

        if (existingOrder) {
          return existingOrder;
        }

        const lockedCartRows = await tx
          .select()
          .from(cartItems)
          .where(eq(cartItems.userId, subject.id))
          .orderBy(asc(cartItems.id))
          .for("update");

        if (lockedCartRows.length === 0) {
          throw new Error("Your cart is empty.");
        }

        const expectedByProductId = new Map(
          data.expectedItems.map((item) => [item.productId, item]),
        );

        if (
          expectedByProductId.size !== data.expectedItems.length ||
          lockedCartRows.length !== expectedByProductId.size
        ) {
          throw new Error(
            "Your cart changed while reviewing checkout. Please review the refreshed cart and try again.",
          );
        }

        const requestedItems: OrderLineRequest[] = lockedCartRows.map((row) => {
          const expected = expectedByProductId.get(row.productId);
          if (!expected || expected.quantity !== row.quantity) {
            throw new Error(
              "Your cart items or quantities changed while reviewing checkout. Please review the refreshed cart and try again.",
            );
          }
          return {
            productId: row.productId,
            quantity: row.quantity,
            prescriptionId: row.prescriptionId,
            expectedUnitPriceCents: expected.unitPriceCents,
          };
        });

        return executeValidatedOrderTx(tx, {
          subject,
          shippingCountry: data.shippingCountry,
          requestedItems,
          idempotencyKey: data.idempotencyKey,
          deliveryAddress: data.deliveryAddress,
          contactPhone: data.contactPhone,
          notes: data.notes.length > 0 ? data.notes : null,
          cartItemIdsToDelete: lockedCartRows.map((row) => row.id),
          expectedTotals: {
            subtotalCents: data.expectedSubtotalCents,
            systemFeeCents: data.expectedSystemFeeCents,
            totalCents: data.expectedTotalCents,
          },
        });
      });
    } catch (err) {
      if (isUniqueIdempotencyError(err)) {
        const [existingOrder] = await getDb()
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.userId, subject.id),
              eq(orders.idempotencyKey, data.idempotencyKey),
            ),
          )
          .limit(1);
        if (existingOrder) {
          return existingOrder;
        }
      }
      throw err;
    }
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
      subtotalCents:
        o.subtotalCents > 0
          ? o.subtotalCents
          : Math.max(0, o.totalCents - o.systemFeeCents),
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
