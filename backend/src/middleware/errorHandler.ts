import type { ErrorRequestHandler, RequestHandler } from "express";
import { AppError, fail } from "../lib/envelope.js";
import { formatErrorReason } from "../lib/ingest/collector.js";
import type { Logger } from "../lib/logger.js";

function isJsonSyntaxError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    "status" in err &&
    err.status === 400 &&
    "body" in err
  );
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(fail("NOT_FOUND", "Route not found"));
};

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    if (err instanceof AppError) {
      res.status(err.statusCode).json(fail(err.code, err.message, err.details));
      return;
    }

    if (isJsonSyntaxError(err)) {
      res.status(400).json(fail("VALIDATION_ERROR", "Invalid JSON payload"));
      return;
    }

    logger.error("Unhandled request error", {
      method: req.method,
      path: req.originalUrl,
      errorName: err instanceof Error ? err.name : "UnknownError",
      errorMessage: formatErrorReason(err),
      stack: err instanceof Error ? err.stack : undefined,
    });

    res.status(500).json(fail("INTERNAL_ERROR", "Internal server error"));
  };
}
