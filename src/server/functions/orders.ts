import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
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
  user,
  withDbTransaction,
  type DbTransaction,
} from "@/db";
import { phoneNumberSchema } from "@/lib/validation/auth";
import { DEFAULT_SITE_BRANDING } from "@/lib/validation/branding";
import { buildGoogleMapsSearchUrl } from "@/lib/validation/stores";
import { AuthorizationError, assertAuthorized } from "@/server/authz/assert";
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

export interface OrderHistoryItem {
  id: string;
  productId: string;
  productName: string;
  imageUrl: string | null;
  category: "medicine" | "office_supplies" | "food";
  quantity: number;
  unitPriceCents: number;
  storeName: string | null;
  storeAddress: string | null;
  storeMapsUrl: string | null;
}

export interface OrderHistoryEntry {
  id: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  riderId: string | null;
  riderName: string | null;
  riderPhone: string | null;
  riderAssignedAt: Date | null;
  deliveredAt: Date | null;
  status: string;
  subtotalCents: number;
  systemFeeCents: number;
  totalCents: number;
  deliveryAddress: string | null;
  contactPhone: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: OrderHistoryItem[];
}

async function hydrateOrderEntries(
  rawOrders: Array<typeof orders.$inferSelect>,
): Promise<OrderHistoryEntry[]> {
  if (rawOrders.length === 0) {
    return [];
  }

  const db = getDb();
  const orderIds = rawOrders.map((o) => o.id);
  const participantIds = [
    ...new Set(
      rawOrders
        .flatMap((o) => [o.userId, o.riderId])
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const [itemRows, userRows] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .innerJoin(products, eq(orderItems.productId, products.id))
      .leftJoin(stores, eq(products.storeId, stores.id))
      .where(inArray(orderItems.orderId, orderIds)),
    participantIds.length > 0
      ? db
          .select({
            id: user.id,
            name: user.name,
            email: user.email,
            phoneNumber: user.phoneNumber,
          })
          .from(user)
          .where(inArray(user.id, participantIds))
      : Promise.resolve([]),
  ]);

  const userById = new Map(userRows.map((u) => [u.id, u]));
  const itemsByOrder = new Map<string, OrderHistoryItem[]>();

  for (const row of itemRows) {
    const list = itemsByOrder.get(row.order_items.orderId) ?? [];
    const store = row.stores;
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
      storeName: store?.name ?? null,
      storeAddress: store?.address ?? null,
      storeMapsUrl: store
        ? store.googleMapsUrl ??
          buildGoogleMapsSearchUrl(
            store.address,
            store.latitude,
            store.longitude,
          )
        : null,
    });
    itemsByOrder.set(row.order_items.orderId, list);
  }

  return rawOrders.map((o) => {
    const customer = userById.get(o.userId);
    const rider = o.riderId ? userById.get(o.riderId) : undefined;
    return {
      id: o.id,
      userId: o.userId,
      customerName: customer?.name ?? "Customer",
      customerEmail: customer?.email ?? "",
      customerPhone: customer?.phoneNumber ?? o.contactPhone ?? null,
      riderId: o.riderId ?? null,
      riderName: rider?.name ?? null,
      riderPhone: rider?.phoneNumber ?? null,
      riderAssignedAt: o.riderAssignedAt ?? null,
      deliveredAt: o.deliveredAt ?? null,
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
      updatedAt: o.updatedAt,
      items: itemsByOrder.get(o.id) ?? [],
    };
  });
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

    return hydrateOrderEntries(userOrders);
  },
);

const orderIdInputSchema = z.object({
  orderId: z.string().uuid(),
});

async function getOrderFulfillmentRxState(
  tx: DbTransaction,
  orderId: string,
  customerId: string,
  now: Date,
): Promise<{ requiresPrescription: boolean; prescriptionApproved: boolean }> {
  const rows = await tx
    .select({
      requiresPrescription: medicineDetails.requiresPrescription,
      rxUserId: prescriptions.userId,
      rxStatus: prescriptions.status,
      rxExpiresAt: prescriptions.expiresAt,
    })
    .from(orderItems)
    .leftJoin(medicineDetails, eq(orderItems.productId, medicineDetails.productId))
    .leftJoin(prescriptions, eq(orderItems.prescriptionId, prescriptions.id))
    .where(eq(orderItems.orderId, orderId));

  const rxRows = rows.filter((r) => r.requiresPrescription === true);
  if (rxRows.length === 0) {
    return { requiresPrescription: false, prescriptionApproved: true };
  }

  const allApproved = rxRows.every(
    (r) =>
      r.rxUserId === customerId &&
      r.rxStatus === "approved" &&
      (!r.rxExpiresAt || r.rxExpiresAt > now),
  );

  return { requiresPrescription: true, prescriptionApproved: allApproved };
}

export const getMyOrderByIdFn = createServerFn({ method: "GET" })
  .validator((input: unknown) => orderIdInputSchema.parse(input))
  .handler(async ({ data }): Promise<OrderHistoryEntry | null> => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    if (!subject) {
      return null;
    }

    const db = getDb();
    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.id, data.orderId))
      .limit(1);

    if (!order) {
      return null;
    }

    assertAuthorized(subject, "read", {
      type: "order",
      id: order.id,
      ownerId: order.userId,
      riderId: order.riderId ?? undefined,
      status: order.status,
    });

    const hydrated = await hydrateOrderEntries([order]);
    return hydrated[0] ?? null;
  });

export const listAllTransactionsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<OrderHistoryEntry[]> => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "read", {
      type: "order",
      id: "all_transactions",
    });

    if (!subject || subject.role !== "superadmin") {
      throw new AuthorizationError(
        403,
        "Only the superadmin can inspect all customer transactions.",
      );
    }

    const db = getDb();
    const allOrders = await db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt));

    return hydrateOrderEntries(allOrders);
  },
);

export const listDeliveryOrdersFn = createServerFn({ method: "GET" }).handler(
  async () => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "read", {
      type: "order",
      id: "delivery_queue",
    });

    if (!subject) {
      throw new AuthorizationError(401, "Sign in required.");
    }

    const db = getDb();
    const isAdminViewer =
      subject.role === "admin" || subject.role === "superadmin";

    const [relevantOrders, activeRiders] = await Promise.all([
      isAdminViewer
        ? db.select().from(orders).orderBy(desc(orders.createdAt))
        : db
            .select()
            .from(orders)
            .where(
              or(
                and(eq(orders.status, "pending"), isNull(orders.riderId)),
                eq(orders.riderId, subject.id),
              ),
            )
            .orderBy(desc(orders.createdAt)),
      isAdminViewer
        ? db
            .select({
              id: user.id,
              name: user.name,
              email: user.email,
              phoneNumber: user.phoneNumber,
            })
            .from(user)
            .where(
              and(
                eq(user.role, "rider"),
                eq(user.accountStatus, "active"),
                eq(user.emailVerified, true),
              ),
            )
            .orderBy(asc(user.name))
        : Promise.resolve([]),
    ]);

    const hydrated = await hydrateOrderEntries(relevantOrders);

    // Mask customer contact PII on unclaimed pending orders until a rider claims the order.
    const availableOrders = hydrated
      .filter((o) => o.status === "pending" && !o.riderId)
      .map((o) => ({
        ...o,
        customerEmail: "",
        customerPhone: null,
        contactPhone: null,
        notes: null,
      }));

    return {
      availableOrders,
      activeAndCompletedOrders: isAdminViewer
        ? hydrated.filter((o) => Boolean(o.riderId) || o.status !== "pending")
        : hydrated.filter((o) => o.riderId === subject.id),
      activeRiders,
    };
  },
);

export const takeOrderForDeliveryFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => orderIdInputSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "fulfill", {
      type: "order",
      id: "delivery_queue",
    });

    if (!subject) {
      throw new AuthorizationError(401, "Sign in required.");
    }

    return withDbTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, data.orderId))
        .for("update");

      if (!existing) {
        throw new Error("Order not found.");
      }

      if (subject.role === "rider" && existing.userId === subject.id) {
        throw new AuthorizationError(
          403,
          "Riders cannot claim their own customer orders.",
        );
      }

      const now = new Date();
      const rxState = await getOrderFulfillmentRxState(
        tx,
        existing.id,
        existing.userId,
        now,
      );

      assertAuthorized(subject, "fulfill", {
        type: "order",
        id: existing.id,
        riderId: existing.riderId ?? undefined,
        status: existing.status,
        requiresPrescription: rxState.requiresPrescription,
        prescriptionApproved: rxState.prescriptionApproved,
      });

      if (existing.riderId === subject.id) {
        throw new Error("You have already claimed this order.");
      }

      if (existing.status !== "pending" || existing.riderId !== null) {
        throw new Error("This order is no longer available to claim.");
      }

      const [claimed] = await tx
        .update(orders)
        .set({
          riderId: subject.id,
          status: "going_to_store",
          riderAssignedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(orders.id, data.orderId),
            eq(orders.status, "pending"),
            isNull(orders.riderId),
          ),
        )
        .returning();

      if (!claimed) {
        throw new Error("This order has already been taken by another rider.");
      }

      return claimed;
    });
  });

const ADVANCE_DELIVERY_STATUS_MAP = {
  going_to_store: "preparing",
  preparing: "on_the_way",
  on_the_way: "delivered",
} as const;

const advanceDeliverySchema = z.object({
  orderId: z.string().uuid(),
  nextStatus: z.enum(["preparing", "on_the_way", "delivered"]),
});

export const advanceOrderDeliveryStatusFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => advanceDeliverySchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "fulfill", {
      type: "order",
      id: "delivery_queue",
    });

    if (!subject) {
      throw new AuthorizationError(401, "Sign in required.");
    }

    return withDbTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, data.orderId))
        .for("update");

      if (!existing) {
        throw new Error("Order not found.");
      }

      const now = new Date();
      const rxState = await getOrderFulfillmentRxState(
        tx,
        existing.id,
        existing.userId,
        now,
      );

      assertAuthorized(subject, "fulfill", {
        type: "order",
        id: existing.id,
        riderId: existing.riderId ?? undefined,
        status: existing.status,
        requiresPrescription: rxState.requiresPrescription,
        prescriptionApproved: rxState.prescriptionApproved,
      });

      const expectedNext =
        ADVANCE_DELIVERY_STATUS_MAP[
          existing.status as keyof typeof ADVANCE_DELIVERY_STATUS_MAP
        ];
      if (!expectedNext || expectedNext !== data.nextStatus) {
        throw new Error(
          `Cannot move order from '${existing.status}' to '${data.nextStatus}'.`,
        );
      }

      const [updated] = await tx
        .update(orders)
        .set({
          status: data.nextStatus,
          deliveredAt: data.nextStatus === "delivered" ? now : existing.deliveredAt,
          updatedAt: now,
        })
        .where(
          and(eq(orders.id, data.orderId), eq(orders.status, existing.status)),
        )
        .returning();

      if (!updated) {
        throw new Error("Order status changed concurrently. Refresh and try again.");
      }

      return updated;
    });
  });

const reassignRiderSchema = z.object({
  orderId: z.string().uuid(),
  riderId: z.string().min(1).nullable(),
});

export const reassignOrderRiderFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => reassignRiderSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    if (!subject || (subject.role !== "admin" && subject.role !== "superadmin")) {
      throw new AuthorizationError(
        403,
        "Only an admin or superadmin can reassign delivery riders.",
      );
    }

    return withDbTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, data.orderId))
        .for("update");

      if (!existing) {
        throw new Error("Order not found.");
      }

      if (
        existing.status === "delivered" ||
        existing.status === "fulfilled" ||
        existing.status === "cancelled" ||
        existing.status === "refunded"
      ) {
        throw new Error(
          `Cannot reassign an order with status '${existing.status}'.`,
        );
      }

      const now = new Date();
      if (data.riderId !== null) {
        const rxState = await getOrderFulfillmentRxState(
          tx,
          existing.id,
          existing.userId,
          now,
        );
        assertAuthorized(subject, "fulfill", {
          type: "order",
          id: existing.id,
          riderId: data.riderId,
          status: existing.status,
          requiresPrescription: rxState.requiresPrescription,
          prescriptionApproved: rxState.prescriptionApproved,
        });

        const [targetRider] = await tx
          .select({
            id: user.id,
            role: user.role,
            accountStatus: user.accountStatus,
            emailVerified: user.emailVerified,
          })
          .from(user)
          .where(eq(user.id, data.riderId))
          .limit(1);

        if (
          !targetRider ||
          targetRider.role !== "rider" ||
          targetRider.accountStatus !== "active" ||
          !targetRider.emailVerified
        ) {
          throw new Error(
            "Selected rider must be an active, email-verified rider account.",
          );
        }
      }

      const nextStatus =
        data.riderId === null
          ? "pending"
          : existing.status === "pending"
            ? "going_to_store"
            : existing.status;

      const [updated] = await tx
        .update(orders)
        .set({
          riderId: data.riderId,
          riderAssignedAt: data.riderId ? now : null,
          status: nextStatus,
          updatedAt: now,
        })
        .where(eq(orders.id, data.orderId))
        .returning();

      if (!updated) {
        throw new Error("Failed to reassign delivery rider.");
      }

      return updated;
    });
  });
