import net from "node:net";
import dotenv from "dotenv";
import type { PrismaClient } from "../../src/generated/prisma/client.js";

const readyProbes = new Set<string>();

export function getTestDatabaseUrl(): string {
  dotenv.config({ path: ".env.test" });

  const testDatabaseUrl = process.env["DATABASE_URL"];
  const baseUrl = testDatabaseUrl?.split("?")[0];
  if (!testDatabaseUrl || !baseUrl?.endsWith("_test")) {
    throw new Error(
      `Refusing to run integration tests without a *_test DATABASE_URL (got: ${testDatabaseUrl ?? "undefined"})`,
    );
  }

  return testDatabaseUrl;
}

export async function ensureTestDatabaseReady(
  databaseUrl: string,
  timeoutMs = 2_000,
): Promise<void> {
  const parsed = new URL(databaseUrl);
  const host = parsed.hostname || "127.0.0.1";
  const port = parsed.port ? Number(parsed.port) : 5432;
  const cacheKey = `${host}:${port}`;

  if (readyProbes.has(cacheKey)) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host, port });

    const fail = (reason: string) => {
      socket.destroy();
      reject(
        new Error(
          `Test Postgres at ${host}:${port} is not reachable (${reason}). Start Docker Desktop and run "docker start backend-postgres".`,
        ),
      );
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => {
      socket.destroy();
      readyProbes.add(cacheKey);
      resolve();
    });
    socket.once("timeout", () => {
      fail(`timed out after ${timeoutMs}ms`);
    });
    socket.once("error", (err) => {
      fail(err.message);
    });
  });
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.ingestRun.deleteMany();
  await prisma.bookmark.deleteMany();
  await prisma.readingHistory.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.chatThread.deleteMany();
  await prisma.factCheck.deleteMany();
  await prisma.sourceArticle.deleteMany();
  await prisma.story.deleteMany();
  await prisma.digest.deleteMany();
  await prisma.customDigest.deleteMany();
  await prisma.subject.deleteMany();
  await prisma.customFactCheck.deleteMany();
  await prisma.dailyQuota.deleteMany();
  await prisma.userTopic.deleteMany();
  await prisma.user.deleteMany();
  await prisma.topic.deleteMany();
}
