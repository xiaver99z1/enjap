import { createFileRoute } from "@tanstack/react-router";
import {
  getProductImageFromR2,
  isValidProductMediaKey,
} from "@/server/storage/r2";

export const Route = createFileRoute("/api/media/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const key = (params._splat ?? "").replace(/^\/+/, "");
        if (!isValidProductMediaKey(key)) {
          return new Response("Not Found", { status: 404 });
        }

        try {
          const object = await getProductImageFromR2(key);
          if (!object) {
            return new Response("Not Found", { status: 404 });
          }

          return new Response(Buffer.from(object.bytes), {
            status: 200,
            headers: {
              "Content-Type": object.contentType,
              "Cache-Control": "public, max-age=31536000, immutable",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch (err) {
          console.error("[enjap:r2] Failed to stream product media:", err);
          return new Response("Media unavailable", { status: 500 });
        }
      },
    },
  },
});
