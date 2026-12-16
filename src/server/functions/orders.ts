import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  foodDetails,
  getDb,
  medicineDetails,
  orderItems,
  orders,
  prescriptions,
  products,
} from "@/db";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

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

    const catalogRows = await db
      .select()
      .from(products)
      .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
      .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
      .where(inArray(products.id, productIds));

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

    let totalCents = 0;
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

      totalCents += product.priceCents * item.quantity;
      verifiedItems.push({
        productId: product.id,
        category: product.category,
        quantity: item.quantity,
        unitPriceCents: product.priceCents,
        prescriptionId: rx?.id ?? null,
      });
    }

    const [createdOrder] = await db
      .insert(orders)
      .values({
        userId: subject.id,
        status: "pending",
        shippingCountry: data.shippingCountry.toUpperCase(),
        totalCents,
      })
      .returning();

    if (!createdOrder) {
      throw new Error("Failed to create order.");
    }

    await db.insert(orderItems).values(
      verifiedItems.map((item) => ({
        orderId: createdOrder.id,
        productId: item.productId,
        category: item.category,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        prescriptionId: item.prescriptionId,
      })),
    );

    return createdOrder;
  });
