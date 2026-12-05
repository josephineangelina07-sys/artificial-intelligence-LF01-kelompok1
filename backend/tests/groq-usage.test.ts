import { beforeEach, describe, expect, it, vi } from "vitest";

const { createCompletionMock } = vi.hoisted(() => ({
  createCompletionMock: vi.fn(),
}));

vi.mock("groq-sdk", () => ({
  default: class MockGroq {
    chat = {
      completions: {
        create: createCompletionMock,
      },
    };
  },
}));

import {
  createGroqStoryChatAgent,
  type StoryChatStreamChunk,
} from "../src/lib/chat/groq.js";
import { createGroqStorySynthesizer } from "../src/lib/ingest/groq.js";
import type { Logger } from "../src/lib/logger.js";

function createRecordingLogger(): {
  logger: Logger;
  infoCalls: Array<{ message: string; context?: Record<string, unknown> }>;
} {
  const infoCalls: Array<{
    message: string;
    context?: Record<string, unknown>;
  }> = [];
  return {
    infoCalls,
    logger: {
      info: (message, context) => {
        infoCalls.push({ message, context });
      },
      warn: () => {},
      error: () => {},
    },
  };
}

describe("Groq token usage structured logging", () => {
  beforeEach(() => {
    createCompletionMock.mockReset();
  });

  it("logs promptTokens, completionTokens, and totalTokens for classifyTopics and synthesizeTopic without article content", async () => {
    const { logger, infoCalls } = createRecordingLogger();
    createCompletionMock
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({
                classifications: [{ articleId: "a1", topicSlug: "ekonomi" }],
              }),
            },
          },
        ],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 25,
          total_tokens: 145,
        },
      })
      .mockResolvedValueOnce({
        choices: [
          {
            message: {
              content: JSON.stringify({ stories: [] }),
            },
          },
        ],
        usage: {
          prompt_tokens: 450,
          completion_tokens: 80,
          total_tokens: 530,
        },
      });

    const synthesizer = createGroqStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );

    const sampleArticle = {
      id: "a1",
      sourceName: "CNN Indonesia" as const,
      title: "SECRET_TITLE_SHOULD_NOT_LOG",
      extractedText: "SECRET_BODY_SHOULD_NOT_LOG",
      publishedAt: new Date("2026-12-03T00:00:00.000Z"),
    };

    await synthesizer.classifyTopics([sampleArticle]);
    await synthesizer.synthesizeTopic("ekonomi", [sampleArticle]);

    expect(infoCalls).toEqual([
      {
        message: "Groq completion usage",
        context: {
          operation: "classifyTopics",
          model: "openai/gpt-oss-120b",
          articleCount: 1,
          promptTokens: 120,
          completionTokens: 25,
          totalTokens: 145,
        },
      },
      {
        message: "Groq completion usage",
        context: {
          operation: "synthesizeTopic",
          model: "openai/gpt-oss-120b",
          topicSlug: "ekonomi",
          articleCount: 1,
          promptTokens: 450,
          completionTokens: 80,
          totalTokens: 530,
        },
      },
    ]);
    expect(JSON.stringify(infoCalls)).not.toContain("SECRET_");
  });

  it("logs streaming chat token usage from final chunk x_groq.usage without message content or PII", async () => {
    const { logger, infoCalls } = createRecordingLogger();

    async function* fakeStream() {
      yield { choices: [{ delta: { content: "Jawaban " } }] };
      yield {
        choices: [{ delta: { content: "singkat." } }],
        x_groq: {
          usage: {
            prompt_tokens: 300,
            completion_tokens: 40,
            total_tokens: 340,
          },
        },
      };
    }

    createCompletionMock.mockResolvedValueOnce(fakeStream());

    const agent = createGroqStoryChatAgent(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );

    const chunks: StoryChatStreamChunk[] = [];
    for await (const chunk of agent.streamReply({
      story: {
        id: "story-123",
        digestDate: "2026-12-03",
        topicSlug: "ekonomi",
        topicName: "Ekonomi",
        title: "Judul Story",
        summary: "Ringkasan",
        keyPoints: ["Poin"],
        perspectiveComparison: [],
        sourceArticles: [
          {
            id: "art-1",
            sourceName: "Detik",
            title: "Judul Artikel",
            url: "https://finance.detik.com/1",
            extractedText: "Teks artikel",
            isExcerptOnly: false,
            publishedAt: new Date("2026-12-03T00:00:00.000Z"),
          },
        ],
      },
      history: [],
      userMessage: "USER_PII_QUESTION",
      systemInstruction: "System",
    })) {
      chunks.push(chunk);
    }

    expect(chunks.some((c) => c.type === "delta")).toBe(true);
    expect(infoCalls).toEqual([
      {
        message: "Groq completion usage",
        context: {
          operation: "storyChat",
          model: "openai/gpt-oss-120b",
          storyId: "story-123",
          promptTokens: 300,
          completionTokens: 40,
          totalTokens: 340,
        },
      },
    ]);
    expect(JSON.stringify(infoCalls)).not.toContain("USER_PII_QUESTION");
    expect(JSON.stringify(infoCalls)).not.toContain("Jawaban");
  });

  it("skips usage logging cleanly when usage metadata is absent", async () => {
    const { logger, infoCalls } = createRecordingLogger();

    createCompletionMock.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ stories: [] }) } }],
    });

    const synthesizer = createGroqStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );
    await synthesizer.synthesizeTopic("ekonomi", []);

    async function* emptyUsageStream() {
      yield { choices: [{ delta: { content: "Halo" } }] };
    }
    createCompletionMock.mockResolvedValueOnce(emptyUsageStream());

    const agent = createGroqStoryChatAgent(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );
    for await (const chunk of agent.streamReply({
      story: {
        id: "story-1",
        digestDate: "2026-12-03",
        topicSlug: "ekonomi",
        topicName: "Ekonomi",
        title: "Judul",
        summary: "Ringkasan",
        keyPoints: ["Poin"],
        perspectiveComparison: [],
        sourceArticles: [],
      },
      history: [],
      userMessage: "Tes",
      systemInstruction: "System",
    })) {
      expect(chunk).toBeDefined();
    }

    expect(infoCalls).toEqual([]);
  });
});
