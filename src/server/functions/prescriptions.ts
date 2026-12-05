import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, prescriptions } from "@/db";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

const reviewPrescriptionSchema = z.object({
  prescriptionId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  expiresAt: z.string().datetime().optional(),
});

export const reviewPrescriptionFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => reviewPrescriptionSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const db = getDb();

    const [existing] = await db
      .select()
      .from(prescriptions)
      .where(eq(prescriptions.id, data.prescriptionId))
      .limit(1);

    if (!existing) {
      throw new Error("Prescription not found.");
    }

    assertAuthorized(subject, "approve_prescription", {
      type: "prescription",
      id: existing.id,
      ownerId: existing.userId,
      status: existing.status,
    });

    if (!subject) {
      throw new Error("Authenticated subject missing after authorization check.");
    }

    const [updated] = await db
      .update(prescriptions)
      .set({
        status: data.decision,
        reviewedBy: subject.id,
        reviewedAt: new Date(),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : existing.expiresAt,
      })
      .where(eq(prescriptions.id, existing.id))
      .returning();

    return updated;
  });
