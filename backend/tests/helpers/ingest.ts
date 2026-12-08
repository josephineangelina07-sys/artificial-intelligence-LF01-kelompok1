import request, { type Response } from "supertest";
import type { Express } from "express";
import { expect } from "vitest";

export interface PollIngestOptions {
  intervalMs?: number;
  timeoutMs?: number;
}

export async function pollIngestRun(
  app: Express,
  runId: string,
  secret: string,
  options: PollIngestOptions = {},
): Promise<Response> {
  const intervalMs = options.intervalMs ?? 15;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const deadline = Date.now() + timeoutMs;

  while (true) {
    const res = await request(app)
      .get(`/api/v1/internal/ingest/${runId}`)
      .set("X-Ingest-Secret", secret);

    if (res.status !== 200) {
      return res;
    }

    const status = (res.body as { data?: { status?: string } }).data?.status;
    if (status !== "RUNNING") {
      return res;
    }

    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for IngestRun ${runId} to finish`,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

export async function triggerAndWaitForIngest(
  app: Express,
  secret: string,
  body: Record<string, unknown> = {},
  options: PollIngestOptions = {},
): Promise<{ triggerRes: Response; pollRes: Response }> {
  const triggerRes = await request(app)
    .post("/api/v1/internal/ingest")
    .set("X-Ingest-Secret", secret)
    .send(body);

  expect(triggerRes.status).toBe(202);
  const data = (
    triggerRes.body as { data?: { runId?: string; status?: string } }
  ).data;
  expect(data?.status).toBe("RUNNING");
  expect(typeof data?.runId).toBe("string");

  const pollRes = await pollIngestRun(app, data!.runId!, secret, options);
  return { triggerRes, pollRes };
}
