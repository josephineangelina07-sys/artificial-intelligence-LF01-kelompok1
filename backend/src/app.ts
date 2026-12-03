import cors from "cors";
import express, { type Express } from "express";
import type { PrismaClient } from "./generated/prisma/client.js";
import { ok } from "./lib/envelope.js";
import { createLogger, type Logger } from "./lib/logger.js";
import {
  createErrorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.js";

export const DEFAULT_CORS_ORIGIN = "http://localhost:3005";

export interface AppDeps {
  prisma: PrismaClient;
  corsOrigin?: string;
  logger?: Logger;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  const corsOrigin = deps.corsOrigin ?? DEFAULT_CORS_ORIGIN;
  const logger = deps.logger ?? createLogger();

  app.use(cors({ origin: [corsOrigin] }));
  app.use(express.json());

  app.get("/api/v1/health", async (_req, res) => {
    await deps.prisma.$queryRaw`SELECT 1`;
    res.status(200).json(
      ok({
        status: "ok",
        database: "connected",
        timestamp: new Date().toISOString(),
      }),
    );
  });

  app.get("/api/v1/topics", async (_req, res) => {
    const topics = await deps.prisma.topic.findMany({
      where: { isCustom: false },
      orderBy: { slug: "asc" },
      select: {
        id: true,
        slug: true,
        name: true,
        isCustom: true,
        createdAt: true,
      },
    });
    res.status(200).json(ok(topics));
  });

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
