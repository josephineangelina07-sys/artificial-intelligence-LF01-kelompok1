import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createCompletionMock, openAIConstructorCalls } = vi.hoisted(() => ({
  createCompletionMock: vi.fn(),
  openAIConstructorCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock("openai", () => ({
  default: class MockOpenAI {
    constructor(options: Record<string, unknown>) {
      openAIConstructorCalls.push(options);
    }
    chat = {
      completions: {
        create: createCompletionMock,
      },
    };
  },
}));

import {
  createOpenRouterStoryChatAgent,
  type StoryChatStreamChunk,
} from "../src/lib/chat/openrouter.js";
import { createOpenRouterStorySynthesizer } from "../src/lib/ingest/openrouter.js";
import {
  DEFAULT_OPENROUTER_MODEL,
  OPENROUTER_APP_TITLE,
  OPENROUTER_BASE_URL,
  readOpenRouterConfigFromEnv,
  readOptionalOpenRouterConfigFromEnv,
} from "../src/lib/openrouter.js";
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

describe("OpenRouter client, routing, and token usage structured logging", () => {
  const originalApiKey = process.env["OPENROUTER_API_KEY"];
  const originalModel = process.env["OPENROUTER_MODEL"];

  beforeEach(() => {
    createCompletionMock.mockReset();
    openAIConstructorCalls.length = 0;
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env["OPENROUTER_API_KEY"];
    } else {
      process.env["OPENROUTER_API_KEY"] = originalApiKey;
    }

    if (originalModel === undefined) {
      delete process.env["OPENROUTER_MODEL"];
    } else {
      process.env["OPENROUTER_MODEL"] = originalModel;
    }
  });

  it("configures OpenAI SDK for OpenRouter with attribution header and maxRetries for ingest", () => {
    createOpenRouterStorySynthesizer("or-key-1", "openai/gpt-oss-120b");
    createOpenRouterStoryChatAgent("or-key-2", "openai/gpt-oss-120b");

    expect(openAIConstructorCalls).toEqual([
      {
        baseURL: OPENROUTER_BASE_URL,
        apiKey: "or-key-1",
        defaultHeaders: { "X-OpenRouter-Title": OPENROUTER_APP_TITLE },
        maxRetries: 4,
      },
      {
        baseURL: OPENROUTER_BASE_URL,
        apiKey: "or-key-2",
        defaultHeaders: { "X-OpenRouter-Title": OPENROUTER_APP_TITLE },
      },
    ]);
  });

  it("reads OPENROUTER_API_KEY and OPENROUTER_MODEL from env with default fallback", () => {
    delete process.env["OPENROUTER_API_KEY"];
    expect(readOptionalOpenRouterConfigFromEnv()).toBeNull();
    expect(() => readOpenRouterConfigFromEnv()).toThrow(
      "Missing OPENROUTER_API_KEY environment variable",
    );

    process.env["OPENROUTER_API_KEY"] = "   ";
    expect(readOptionalOpenRouterConfigFromEnv()).toBeNull();

    process.env["OPENROUTER_API_KEY"] = "  or-secret  ";
    delete process.env["OPENROUTER_MODEL"];
    expect(readOptionalOpenRouterConfigFromEnv()).toEqual({
      apiKey: "or-secret",
      model: DEFAULT_OPENROUTER_MODEL,
    });
    expect(readOpenRouterConfigFromEnv()).toEqual({
      apiKey: "or-secret",
      model: DEFAULT_OPENROUTER_MODEL,
    });

    process.env["OPENROUTER_MODEL"] = "openai/gpt-oss-120b:nitro";
    expect(readOpenRouterConfigFromEnv()).toEqual({
      apiKey: "or-secret",
      model: "openai/gpt-oss-120b:nitro",
    });
  });

  it("sends provider.require_parameters and reasoning.exclude on ingest and logs token usage + cost without article content", async () => {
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
          cost: 0.000012,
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

    const synthesizer = createOpenRouterStorySynthesizer(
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

    const classifyCall = createCompletionMock.mock.calls[0][0];
    const synthesizeCall = createCompletionMock.mock.calls[1][0];
    expect(classifyCall.provider).toEqual({
      require_parameters: true,
      allow_fallbacks: true,
    });
    expect(classifyCall.reasoning).toEqual({ effort: "low", exclude: true });
    expect(synthesizeCall.provider).toEqual({
      require_parameters: true,
      allow_fallbacks: true,
    });
    expect(synthesizeCall.reasoning).toEqual({ effort: "low", exclude: true });

    expect(infoCalls).toEqual([
      {
        message: "OpenRouter completion usage",
        context: {
          operation: "classifyTopics",
          model: "openai/gpt-oss-120b",
          articleCount: 1,
          promptTokens: 120,
          completionTokens: 25,
          totalTokens: 145,
          cost: 0.000012,
        },
      },
      {
        message: "OpenRouter completion usage",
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

  it("logs streaming chat token usage and cost from final chunk.usage without message content or PII", async () => {
    const { logger, infoCalls } = createRecordingLogger();

    async function* fakeStream() {
      yield { choices: [{ delta: { content: "Jawaban " } }] };
      yield { choices: [{ delta: { content: "singkat." } }] };
      yield {
        choices: [],
        usage: {
          prompt_tokens: 300,
          completion_tokens: 40,
          total_tokens: 340,
          cost: 0.000015,
        },
      };
    }

    createCompletionMock.mockResolvedValueOnce(fakeStream());

    const agent = createOpenRouterStoryChatAgent(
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

    const chatCall = createCompletionMock.mock.calls[0][0];
    expect(chatCall.stream).toBe(true);
    expect(chatCall.reasoning).toEqual({ effort: "low", exclude: true });
    expect(chatCall.provider).toBeUndefined();

    expect(chunks.some((c) => c.type === "delta")).toBe(true);
    expect(infoCalls).toEqual([
      {
        message: "OpenRouter completion usage",
        context: {
          operation: "storyChat",
          model: "openai/gpt-oss-120b",
          storyId: "story-123",
          promptTokens: 300,
          completionTokens: 40,
          totalTokens: 340,
          cost: 0.000015,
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

    const synthesizer = createOpenRouterStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );
    await synthesizer.synthesizeTopic("ekonomi", []);

    async function* emptyUsageStream() {
      yield { choices: [{ delta: { content: "Halo" } }] };
    }
    createCompletionMock.mockResolvedValueOnce(emptyUsageStream());

    const agent = createOpenRouterStoryChatAgent(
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

  it("keeps the synthesis prompt and schema unchanged when storyline candidates are omitted or empty, and includes recentStories + storyline fields when candidates exist", async () => {
    createCompletionMock
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ stories: [] }) } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ stories: [] }) } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ stories: [] }) } }],
      });

    const synthesizer = createOpenRouterStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
    );
    const sampleArticle = {
      id: "a1",
      sourceName: "CNN Indonesia" as const,
      title: "Sidang Lanjutan Kasus Korupsi",
      extractedText: "Isi berita sidang lanjutan.",
      publishedAt: new Date("2026-12-03T00:00:00.000Z"),
    };

    await synthesizer.synthesizeTopic("nasional", [sampleArticle]);
    await synthesizer.synthesizeTopic("nasional", [sampleArticle], {
      candidates: [],
    });

    const firstCall = createCompletionMock.mock.calls[0][0];
    const secondCall = createCompletionMock.mock.calls[1][0];
    expect(secondCall).toEqual(firstCall);

    const firstPayload = JSON.parse(firstCall.messages[1].content);
    expect(firstPayload.recentStories).toBeUndefined();
    const firstStoryProps =
      firstCall.response_format.json_schema.schema.properties.stories.items
        .properties;
    expect(firstStoryProps.continuesStoryId).toBeUndefined();
    expect(firstStoryProps.whatsNew).toBeUndefined();

    const candidates = [
      {
        id: "prev-story-1",
        digestDate: "2026-12-02",
        title: "Sidang Perdana Kasus Korupsi",
        summary: "Terdakwa menjalani sidang perdana di Tipikor.",
      },
    ];
    await synthesizer.synthesizeTopic("nasional", [sampleArticle], {
      candidates,
    });

    const thirdCall = createCompletionMock.mock.calls[2][0];
    const thirdPayload = JSON.parse(thirdCall.messages[1].content);
    expect(thirdPayload.recentStories).toEqual(candidates);
    expect(thirdCall.messages[0].content).toContain("continuesStoryId");
    expect(thirdCall.messages[0].content).toContain("whatsNew");

    const thirdStorySchema =
      thirdCall.response_format.json_schema.schema.properties.stories.items;
    expect(thirdStorySchema.properties.continuesStoryId).toEqual({
      type: ["string", "null"],
    });
    expect(thirdStorySchema.properties.whatsNew).toEqual({
      type: ["string", "null"],
    });
    expect(thirdStorySchema.required).toEqual(
      expect.arrayContaining(["continuesStoryId", "whatsNew"]),
    );
    expect(thirdStorySchema.additionalProperties).toBe(false);
  });

  it("handles partial or missing choices/delta/message frames without throwing", async () => {
    const { logger, infoCalls } = createRecordingLogger();

    async function* partialStream() {
      yield {
        usage: {
          prompt_tokens: 10,
          completion_tokens: 5,
          total_tokens: 15,
          cost: 0.000001,
        },
      };
      yield { choices: [{}] };
      yield { choices: [{ delta: { content: "Aman." } }] };
    }

    createCompletionMock
      .mockResolvedValueOnce(partialStream())
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ choices: [{}] });

    const agent = createOpenRouterStoryChatAgent(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );
    const chunks: StoryChatStreamChunk[] = [];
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
      userMessage: "Tes",
      systemInstruction: "System",
    })) {
      chunks.push(chunk);
    }

    expect(chunks).toEqual([
      { type: "delta", text: "Aman." },
      {
        type: "citations",
        citations: [
          { title: "Detik: Judul Artikel", url: "https://finance.detik.com/1" },
        ],
      },
    ]);
    expect(infoCalls).toHaveLength(1);

    const synthesizer = createOpenRouterStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
      logger,
    );
    await expect(synthesizer.classifyTopics([])).resolves.toBe("");
    await expect(synthesizer.synthesizeTopic("ekonomi", [])).resolves.toBe("");
  });
});
