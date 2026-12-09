import net from "node:net";
import { describe, expect, it } from "vitest";
import { ensureTestDatabaseReady, getTestDatabaseUrl } from "./helpers/db.js";

async function getUnusedLocalPort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("Unexpected server address")));
        return;
      }
      const { port } = address;
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(port);
      });
    });
  });
}

describe("Test DB helper", () => {
  it("fails fast with an actionable message when Postgres is unreachable", async () => {
    const closedPort = await getUnusedLocalPort();
    const start = Date.now();

    await expect(
      ensureTestDatabaseReady(
        `postgresql://postgres:postgres@127.0.0.1:${closedPort}/newsbit_test`,
        500,
      ),
    ).rejects.toThrow(/backend-postgres/);

    expect(Date.now() - start).toBeLessThan(1_500);
  });

  it("rejects non-*_test DATABASE_URL values", () => {
    const previous = process.env["DATABASE_URL"];
    try {
      process.env["DATABASE_URL"] =
        "postgresql://postgres:postgres@127.0.0.1:5432/newsbit_dev";
      expect(() => getTestDatabaseUrl()).toThrow(/\*_test DATABASE_URL/);
    } finally {
      if (previous === undefined) {
        delete process.env["DATABASE_URL"];
      } else {
        process.env["DATABASE_URL"] = previous;
      }
    }
  });
});
