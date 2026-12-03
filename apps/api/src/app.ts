import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import type { AppDeps } from "./context";
import { apiError } from "./lib/http";
import { telemetryPlugin } from "./plugins/telemetry";
import { adminRoutes } from "./routes/admin";
import { aiPlannerRoutes } from "./routes/ai-planner";
import { authRoutes } from "./routes/auth";
import { geographyRoutes } from "./routes/geography";
import { healthRoutes } from "./routes/health";
import { placesRoutes } from "./routes/places";
import { searchRoutes } from "./routes/search";
import { tripsRoutes } from "./routes/trips";
import { uploadsRoutes } from "./routes/uploads";

/**
 * Builds the HTTP app from injected dependencies. `src/index.ts` wires the real
 * Postgres/Redis/R2/BullMQ clients; tests inject in-memory fakes.
 */
export function createApp(deps: AppDeps) {
  return new Elysia()
    .use(
      cors({
        origin: deps.config.WEB_ORIGIN,
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["content-type"],
        maxAge: 600,
      }),
    )
    .use(telemetryPlugin(deps.telemetry))
    .onError({ as: "global" }, ({ code, error, set }) => {
      switch (code) {
        case "VALIDATION":
          set.status = 422;
          return apiError("validation_error", "ข้อมูลไม่ถูกต้อง", error.all.map((issue) => ({ path: "path" in issue ? issue.path : undefined, message: issue.summary ?? issue.message })));
        case "NOT_FOUND":
          set.status = 404;
          return apiError("not_found", "Not Found");
        case "PARSE":
          set.status = 400;
          return apiError("bad_request", "รูปแบบคำขอไม่ถูกต้อง");
        case "INTERNAL_SERVER_ERROR":
        case "UNKNOWN":
          console.error("[api] unhandled error", error);
          set.status = 500;
          return apiError("internal_error", "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง");
        default:
          return undefined;
      }
    })
    .use(healthRoutes(deps))
    .use(authRoutes(deps))
    .use(geographyRoutes(deps))
    .use(placesRoutes(deps))
    .use(searchRoutes(deps))
    .use(tripsRoutes(deps))
    .use(uploadsRoutes(deps))
    .use(aiPlannerRoutes(deps))
    .use(adminRoutes(deps));
}

export type App = ReturnType<typeof createApp>;
