import type { Request, RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AuthVerifier, VerifiedAuthUser } from "../lib/auth.js";
import { AppError } from "../lib/envelope.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export function extractBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function isPrismaUniqueViolation(
  err: unknown,
): err is { code: string; meta?: { target?: unknown } } {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "P2002"
  );
}

async function upsertAuthUser(
  prisma: PrismaClient,
  verified: VerifiedAuthUser,
): Promise<AuthenticatedUser> {
  try {
    return await prisma.user.upsert({
      where: { id: verified.id },
      create: {
        id: verified.id,
        email: verified.email,
        displayName: verified.displayName,
      },
      update: {
        email: verified.email,
        displayName: verified.displayName,
      },
    });
  } catch (err: unknown) {
    if (!isPrismaUniqueViolation(err)) {
      throw err;
    }

    const existingById = await prisma.user.findUnique({
      where: { id: verified.id },
    });

    if (existingById) {
      try {
        return await prisma.user.update({
          where: { id: verified.id },
          data: {
            email: verified.email,
            displayName: verified.displayName,
          },
        });
      } catch (retryErr: unknown) {
        if (isPrismaUniqueViolation(retryErr)) {
          throw new AppError(
            409,
            "CONFLICT",
            "Email is already associated with another user",
          );
        }
        throw retryErr;
      }
    }

    throw new AppError(
      409,
      "CONFLICT",
      "Email is already associated with another user",
    );
  }
}

export interface AuthMiddlewareDeps {
  prisma: PrismaClient;
  authVerifier: AuthVerifier;
}

export interface AuthMiddleware {
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
}

export function createAuthMiddleware(deps: AuthMiddlewareDeps): AuthMiddleware {
  async function authenticateRequest(req: Request): Promise<AuthenticatedUser> {
    const token = extractBearerToken(req.header("authorization"));
    if (!token) {
      throw new AppError(
        401,
        "UNAUTHORIZED",
        "Missing or invalid authorization token",
      );
    }

    const result = await deps.authVerifier.verifyToken(token);
    if (!result.ok) {
      if (result.reason === "expired") {
        throw new AppError(401, "TOKEN_EXPIRED", "Access token has expired");
      }
      throw new AppError(401, "UNAUTHORIZED", "Invalid access token");
    }

    return upsertAuthUser(deps.prisma, result.user);
  }

  const requireAuth: RequestHandler = async (req, _res, next) => {
    req.authUser = await authenticateRequest(req);
    next();
  };

  const optionalAuth: RequestHandler = async (req, _res, next) => {
    const authHeader = req.header("authorization");
    if (!authHeader || authHeader.trim() === "") {
      req.authUser = undefined;
      next();
      return;
    }

    req.authUser = await authenticateRequest(req);
    next();
  };

  return { requireAuth, optionalAuth };
}
