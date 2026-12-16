import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  cartItems,
  foodDetails,
  getDb,
  medicineDetails,
  prescriptions,
  products,
  siteSettings,
  stores,
} from "@/db";
import { DEFAULT_SITE_BRANDING } from "@/lib/validation/branding";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";
import {
  assertProductPurchasable,
  getPurchaseAvailabilityIssue,
} from "@/server/functions/purchase-guard";
import { buildProductMediaPath } from "@/server/storage/r2";

export interface CartItemView {
  cartItemId: string;
  productId: string;
  name: string;
  description: string;
  category: "medicine" | "office_supplies" | "food";
  imageUrl: string | null;
  priceCents: number;
  stockQty: number | null;
  quantity: number;
  lineTotalCents: number;
  storeName: string | null;
  storeSlug: string | null;
  prescriptionId: string | null;
  isAvailable: boolean;
  unavailableReason: string | null;
}

export interface CartSummary {
  signedIn: boolean;
  userId: string | null;
  items: CartItemView[];
  itemCount: number;
  hasUnavailableItems: boolean;
  subtotalCents: number;
  systemFeeCents: number;
  minTransactionCents: number;
  totalCents: number;
}

async function getFeeConfig() {
  const db = getDb();
  const [row] = await db
    .select({
      systemFeeCents: siteSettings.systemFeeCents,
      minTransactionCents: siteSettings.minTransactionCents,
    })
    .from(siteSettings)
    .where(eq(siteSettings.id, "default"))
    .limit(1);

  return {
    systemFeeCents: row?.systemFeeCents ?? DEFAULT_SITE_BRANDING.systemFeeCents,
    minTransactionCents:
      row?.minTransactionCents ?? DEFAULT_SITE_BRANDING.minTransactionCents,
  };
}

export const getMyCartFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<CartSummary> => {
    const headers = getRequestHeaders();
    const [subject, feeConfig] = await Promise.all([
      getSessionSubject(headers),
      getFeeConfig(),
    ]);

    if (!subject) {
      return {
        signedIn: false,
        userId: null,
        items: [],
        itemCount: 0,
        hasUnavailableItems: false,
        subtotalCents: 0,
        systemFeeCents: feeConfig.systemFeeCents,
        minTransactionCents: feeConfig.minTransactionCents,
        totalCents: 0,
      };
    }

    assertAuthorized(subject, "read", {
      type: "cart",
      ownerId: subject.id,
    });

    const db = getDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .leftJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
      .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
      .leftJoin(
        prescriptions,
        eq(cartItems.prescriptionId, prescriptions.id),
      )
      .where(eq(cartItems.userId, subject.id))
      .orderBy(desc(cartItems.updatedAt));

    const items: CartItemView[] = rows.map((row) => {
      const issue = getPurchaseAvailabilityIssue({
        subject,
        product: row.products,
        store: row.stores,
        medicine: row.medicine_details,
        food: row.food_details,
        prescription: row.prescriptions,
        quantity: row.cart_items.quantity,
        shippingCountry: "PH",
        now,
      });

      return {
        cartItemId: row.cart_items.id,
        productId: row.products.id,
        name: row.products.name,
        description: row.products.description,
        category: row.products.category,
        imageUrl: row.products.imageKey
          ? buildProductMediaPath(row.products.imageKey)
          : row.products.imageUrl,
        priceCents: row.products.priceCents,
        stockQty: row.products.stockQty,
        quantity: row.cart_items.quantity,
        lineTotalCents: row.products.priceCents * row.cart_items.quantity,
        storeName:
          row.stores && row.stores.isActive ? row.stores.name : null,
        storeSlug:
          row.stores && row.stores.isActive ? row.stores.slug : null,
        prescriptionId: row.cart_items.prescriptionId,
        isAvailable: issue === null,
        unavailableReason: issue,
      };
    });

    const availableItems = items.filter((item) => item.isAvailable);
    const hasUnavailableItems = items.some((item) => !item.isAvailable);
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
    const subtotalCents = availableItems.reduce(
      (sum, item) => sum + item.lineTotalCents,
      0,
    );
    const totalCents =
      subtotalCents > 0 ? subtotalCents + feeConfig.systemFeeCents : 0;

    return {
      signedIn: true,
      userId: subject.id,
      items,
      itemCount,
      hasUnavailableItems,
      subtotalCents,
      systemFeeCents: feeConfig.systemFeeCents,
      minTransactionCents: feeConfig.minTransactionCents,
      totalCents,
    };
  },
);

const addToCartSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().positive().max(100).default(1),
  prescriptionId: z.string().uuid().optional(),
});

export const addToCartFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => addToCartSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "create", {
      type: "cart",
      ownerId: subject?.id,
    });

    if (!subject) {
      throw new Error("Please sign in to add items to your cart.");
    }

    const db = getDb();
    const [[row], [existing]] = await Promise.all([
      db
        .select()
        .from(products)
        .leftJoin(stores, eq(products.storeId, stores.id))
        .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
        .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
        .where(eq(products.id, data.productId))
        .limit(1),
      db
        .select()
        .from(cartItems)
        .where(
          and(
            eq(cartItems.userId, subject.id),
            eq(cartItems.productId, data.productId),
          ),
        )
        .limit(1),
    ]);

    if (!row) {
      throw new Error("Product is unavailable.");
    }

    const effectiveRxId = data.prescriptionId ?? existing?.prescriptionId ?? null;
    const [rx] = effectiveRxId
      ? await db
          .select()
          .from(prescriptions)
          .where(
            and(
              eq(prescriptions.id, effectiveRxId),
              eq(prescriptions.userId, subject.id),
            ),
          )
          .limit(1)
      : [undefined];

    const nextQuantity = (existing?.quantity ?? 0) + data.quantity;
    if (nextQuantity > 100) {
      throw new Error("Maximum 100 units per item in cart.");
    }

    assertProductPurchasable({
      subject,
      product: row.products,
      store: row.stores,
      medicine: row.medicine_details,
      food: row.food_details,
      prescription: rx,
      quantity: nextQuantity,
      shippingCountry: "PH",
      now: new Date(),
    });

    if (existing) {
      await db
        .update(cartItems)
        .set({
          quantity: nextQuantity,
          prescriptionId: rx?.id ?? existing.prescriptionId,
          updatedAt: new Date(),
        })
        .where(eq(cartItems.id, existing.id));
    } else {
      await db.insert(cartItems).values({
        userId: subject.id,
        productId: row.products.id,
        quantity: nextQuantity,
        prescriptionId: rx?.id ?? null,
      });
    }

    return { ok: true, quantity: nextQuantity };
  });

const updateCartItemSchema = z.object({
  cartItemId: z.string().uuid(),
  quantity: z.number().int().min(0).max(100),
});

export const updateCartItemFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => updateCartItemSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    const db = getDb();
    const [row] = await db
      .select()
      .from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .leftJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
      .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
      .leftJoin(prescriptions, eq(cartItems.prescriptionId, prescriptions.id))
      .where(eq(cartItems.id, data.cartItemId))
      .limit(1);

    if (!row) {
      throw new Error("Cart item not found.");
    }

    assertAuthorized(subject, data.quantity <= 0 ? "delete" : "update", {
      type: "cart",
      id: row.cart_items.id,
      ownerId: row.cart_items.userId,
    });

    if (data.quantity <= 0) {
      await db.delete(cartItems).where(eq(cartItems.id, row.cart_items.id));
      return { ok: true };
    }

    if (!subject) {
      throw new Error("Please sign in to update your cart.");
    }

    assertProductPurchasable({
      subject,
      product: row.products,
      store: row.stores,
      medicine: row.medicine_details,
      food: row.food_details,
      prescription: row.prescriptions,
      quantity: data.quantity,
      shippingCountry: "PH",
      now: new Date(),
    });

    await db
      .update(cartItems)
      .set({ quantity: data.quantity, updatedAt: new Date() })
      .where(eq(cartItems.id, row.cart_items.id));

    return { ok: true };
  });

const removeCartItemSchema = z.object({
  cartItemId: z.string().uuid(),
});

export const removeCartItemFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => removeCartItemSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    const db = getDb();
    const [existing] = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.id, data.cartItemId))
      .limit(1);

    if (!existing) {
      throw new Error("Cart item not found.");
    }

    assertAuthorized(subject, "delete", {
      type: "cart",
      id: existing.id,
      ownerId: existing.userId,
    });

    await db.delete(cartItems).where(eq(cartItems.id, existing.id));
    return { ok: true };
  });
