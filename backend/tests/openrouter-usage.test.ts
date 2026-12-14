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
  CHAT_SYSTEM_INSTRUCTION,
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
    vi.useRealTimers();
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
    expect(classifyCall.max_tokens).toBe(2_048);
    expect(classifyCall.provider).toEqual({
      require_parameters: true,
      allow_fallbacks: true,
    });
    expect(classifyCall.reasoning).toEqual({ effort: "low", exclude: true });
    expect(synthesizeCall.max_tokens).toBe(8_192);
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
        whatsNew: null,
        previousStory: null,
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
    expect(chatCall.max_tokens).toBe(2_048);
    expect(chatCall.stream_options).toEqual({ include_usage: true });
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
          webSearchCount: 0,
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
        whatsNew: null,
        previousStory: null,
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
    expect(thirdCall.max_tokens).toBe(8_192);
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

  it("serializes existingStories and adds nullable mergeIntoStoryId to the strict schema only when same-day Stories exist", async () => {
    for (let i = 0; i < 4; i += 1) {
      createCompletionMock.mockResolvedValueOnce({
        choices: [{ message: { content: JSON.stringify({ stories: [] }) } }],
      });
    }

    const synthesizer = createOpenRouterStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
    );
    const sampleArticle = {
      id: "a1",
      sourceName: "Detik" as const,
      title: "BI Tahan Suku Bunga",
      extractedText: "Isi berita.",
      publishedAt: new Date("2026-12-03T00:00:00.000Z"),
    };

    await synthesizer.synthesizeTopic("ekonomi", [sampleArticle]);
    await synthesizer.synthesizeTopic("ekonomi", [sampleArticle], {
      existingStories: [],
    });
    expect(createCompletionMock.mock.calls[1][0]).toEqual(
      createCompletionMock.mock.calls[0][0],
    );
    const baseProps =
      createCompletionMock.mock.calls[0][0].response_format.json_schema.schema
        .properties.stories.items.properties;
    expect(baseProps.mergeIntoStoryId).toBeUndefined();
    expect(
      JSON.parse(createCompletionMock.mock.calls[0][0].messages[1].content)
        .existingStories,
    ).toBeUndefined();

    const existingStories = [
      {
        id: "story-1",
        title: "BI Tahan Suku Bunga",
        summary: "BI menahan suku bunga.",
        keyPoints: ["Suku bunga tetap"],
        perspectiveComparison: [
          { sourceName: "CNN Indonesia", angle: "Fokus perbankan" },
        ],
        sourceNames: ["CNN Indonesia"],
      },
    ];
    await synthesizer.synthesizeTopic("ekonomi", [sampleArticle], {
      existingStories,
    });

    const mergeCall = createCompletionMock.mock.calls[2][0];
    expect(mergeCall.max_tokens).toBe(8_192);
    expect(JSON.parse(mergeCall.messages[1].content).existingStories).toEqual(
      existingStories,
    );
    expect(JSON.parse(mergeCall.messages[1].content).recentStories).toBe(
      undefined,
    );
    const mergeSystem = mergeCall.messages[0].content as string;
    expect(mergeSystem).toContain("mergeIntoStoryId");
    expect(mergeSystem).toContain("existingStories");
    const mergeItems =
      mergeCall.response_format.json_schema.schema.properties.stories.items;
    expect(mergeItems.properties.mergeIntoStoryId).toEqual({
      type: ["string", "null"],
    });
    expect(mergeItems.properties.continuesStoryId).toBeUndefined();
    expect(mergeItems.required).toContain("mergeIntoStoryId");
    expect(mergeItems.additionalProperties).toBe(false);

    const candidates = [
      {
        id: "prev-1",
        digestDate: "2026-12-02",
        title: "Kemarin",
        summary: "Ringkasan kemarin",
      },
    ];
    await synthesizer.synthesizeTopic("ekonomi", [sampleArticle], {
      candidates,
      existingStories,
    });
    const bothCall = createCompletionMock.mock.calls[3][0];
    const bothPayload = JSON.parse(bothCall.messages[1].content);
    expect(bothPayload.recentStories).toEqual(candidates);
    expect(bothPayload.existingStories).toEqual(existingStories);
    const bothItems =
      bothCall.response_format.json_schema.schema.properties.stories.items;
    for (const key of ["mergeIntoStoryId", "continuesStoryId", "whatsNew"]) {
      expect(bothItems.properties[key]).toEqual({ type: ["string", "null"] });
      expect(bothItems.required).toContain(key);
    }
    expect(bothItems.additionalProperties).toBe(false);
    expect(bothCall.messages[0].content).toContain("continuesStoryId");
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
        whatsNew: null,
        previousStory: null,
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
      { type: "citations", citations: [] },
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

  it("includes whatsNew, previousStory summary, and [1]/[2] indexed sourceArticles in the grounded system prompt", async () => {
    async function* fakeStream() {
      yield { choices: [{ delta: { content: "Perkembangan baru [1]." } }] };
    }
    createCompletionMock
      .mockResolvedValueOnce(fakeStream())
      .mockResolvedValueOnce(fakeStream());

    const agent = createOpenRouterStoryChatAgent(
      "test-key",
      "openai/gpt-oss-120b",
    );

    const baseArticles = [
      {
        id: "art-1",
        sourceName: "CNN Indonesia",
        title: "Berita Pertama",
        url: "https://cnn.example.com/1",
        extractedText: "Isi pertama",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T01:00:00.000Z"),
      },
      {
        id: "art-2",
        sourceName: "Detik",
        title: "Berita Kedua",
        url: "https://detik.example.com/2",
        extractedText: "Isi kedua",
        isExcerptOnly: true,
        publishedAt: new Date("2026-12-03T02:00:00.000Z"),
      },
    ];

    for await (const chunk of agent.streamReply({
      story: {
        id: "story-2",
        digestDate: "2026-12-03",
        topicSlug: "ekonomi",
        topicName: "Ekonomi",
        title: "Judul Lanjutan",
        summary: "Ringkasan hari ini",
        keyPoints: ["Poin 1"],
        perspectiveComparison: [],
        whatsNew: "Kemenkeu merilis aturan turunan baru.",
        previousStory: {
          digestDate: "2026-12-02",
          title: "Judul Kemarin",
          summary: "Ringkasan kemarin",
        },
        sourceArticles: baseArticles,
      },
      history: [],
      userMessage: "Apa yang baru dibanding kemarin?",
      systemInstruction: CHAT_SYSTEM_INSTRUCTION,
    })) {
      expect(chunk).toBeDefined();
    }

    for await (const chunk of agent.streamReply({
      story: {
        id: "story-3",
        digestDate: "2026-12-03",
        topicSlug: "ekonomi",
        topicName: "Ekonomi",
        title: "Judul Mandiri",
        summary: "Ringkasan mandiri",
        keyPoints: ["Poin 1"],
        perspectiveComparison: [],
        whatsNew: null,
        previousStory: null,
        sourceArticles: baseArticles,
      },
      history: [],
      userMessage: "Apa intinya?",
      systemInstruction: CHAT_SYSTEM_INSTRUCTION,
    })) {
      expect(chunk).toBeDefined();
    }

    const withStorylinePrompt = createCompletionMock.mock.calls[0][0]
      .messages[0].content as string;
    expect(withStorylinePrompt).toContain("[1]");
    expect(withStorylinePrompt).toContain("[2]");
    expect(withStorylinePrompt.toLowerCase()).toContain("tidak ditemukan");

    const marker = "Story Grounding Context (JSON):\n";
    const jsonWithStoryline = JSON.parse(
      withStorylinePrompt.slice(
        withStorylinePrompt.indexOf(marker) + marker.length,
      ),
    );
    expect(jsonWithStoryline.whatsNew).toBe(
      "Kemenkeu merilis aturan turunan baru.",
    );
    expect(jsonWithStoryline.previousStory).toEqual({
      digestDate: "2026-12-02",
      title: "Judul Kemarin",
      summary: "Ringkasan kemarin",
    });
    expect(jsonWithStoryline.sourceArticles[0].citation).toBe("[1]");
    expect(jsonWithStoryline.sourceArticles[1].citation).toBe("[2]");

    const withoutStorylinePrompt = createCompletionMock.mock.calls[1][0]
      .messages[0].content as string;
    const jsonWithoutStoryline = JSON.parse(
      withoutStorylinePrompt.slice(
        withoutStorylinePrompt.indexOf(marker) + marker.length,
      ),
    );
    expect(jsonWithoutStoryline.whatsNew).toBeNull();
    expect(jsonWithoutStoryline.previousStory).toBeNull();
  });

  it("extracts citations from [N] markers and verbatim URLs and returns [] on refusals or out-of-bounds markers", async () => {
    const articles = [
      {
        id: "art-1",
        sourceName: "CNN Indonesia",
        title: "Berita Satu",
        url: "https://cnn.example.com/1",
        extractedText: "Teks 1",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T01:00:00.000Z"),
      },
      {
        id: "art-2",
        sourceName: "Detik",
        title: "Berita Dua",
        url: "https://detik.example.com/2",
        extractedText: "Teks 2",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T02:00:00.000Z"),
      },
    ];

    async function collectCitationsForAnswer(answer: string) {
      async function* fakeStream() {
        yield { choices: [{ delta: { content: answer } }] };
      }
      createCompletionMock.mockResolvedValueOnce(fakeStream());
      const agent = createOpenRouterStoryChatAgent(
        "test-key",
        "openai/gpt-oss-120b",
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
          whatsNew: null,
          previousStory: null,
          sourceArticles: articles,
        },
        history: [],
        userMessage: "Tes",
        systemInstruction: CHAT_SYSTEM_INSTRUCTION,
      })) {
        chunks.push(chunk);
      }
      return chunks.find((c) => c.type === "citations");
    }

    expect(
      await collectCitationsForAnswer("Fakta menurut sumber [2]."),
    ).toEqual({
      type: "citations",
      citations: [
        { title: "Detik: Berita Dua", url: "https://detik.example.com/2" },
      ],
    });

    expect(
      await collectCitationsForAnswer("Didukung [1] dan [2], serta ulang [1]."),
    ).toEqual({
      type: "citations",
      citations: [
        {
          title: "CNN Indonesia: Berita Satu",
          url: "https://cnn.example.com/1",
        },
        { title: "Detik: Berita Dua", url: "https://detik.example.com/2" },
      ],
    });

    expect(
      await collectCitationsForAnswer(
        "Lihat [1] dan https://detik.example.com/2 serta https://cnn.example.com/1.",
      ),
    ).toEqual({
      type: "citations",
      citations: [
        {
          title: "CNN Indonesia: Berita Satu",
          url: "https://cnn.example.com/1",
        },
        { title: "Detik: Berita Dua", url: "https://detik.example.com/2" },
      ],
    });

    expect(
      await collectCitationsForAnswer(
        "Maaf, informasi tersebut tidak ditemukan dalam sumber berita yang tersedia.",
      ),
    ).toEqual({
      type: "citations",
      citations: [],
    });

    expect(
      await collectCitationsForAnswer("Marker tidak valid [0] atau [99]."),
    ).toEqual({
      type: "citations",
      citations: [],
    });
  });

  it("aborts hanging chat streams on 20s idle stall timeout, 60s total timeout, and caller abort", async () => {
    vi.useFakeTimers();

    const agent = createOpenRouterStoryChatAgent(
      "test-key",
      "openai/gpt-oss-120b",
    );
    const baseInput = {
      story: {
        id: "story-1",
        digestDate: "2026-12-03",
        topicSlug: "ekonomi",
        topicName: "Ekonomi",
        title: "Judul",
        summary: "Ringkasan",
        keyPoints: ["Poin"],
        perspectiveComparison: [],
        whatsNew: null,
        previousStory: null,
        sourceArticles: [],
      },
      history: [],
      userMessage: "Tes timeout",
      systemInstruction: CHAT_SYSTEM_INSTRUCTION,
    };

    // 1. 20s idle stall timeout
    let stallSignal: AbortSignal | undefined;
    createCompletionMock.mockImplementationOnce(
      (_params: unknown, opts?: { signal?: AbortSignal }) => {
        stallSignal = opts?.signal;
        return Promise.resolve({
          [Symbol.asyncIterator]() {
            let count = 0;
            return {
              next() {
                count += 1;
                if (count === 1) {
                  return Promise.resolve({
                    done: false,
                    value: { choices: [{ delta: { content: "Awal " } }] },
                  });
                }
                return new Promise(() => {});
              },
            };
          },
        });
      },
    );

    const stallChunks: StoryChatStreamChunk[] = [];
    const stallRun = (async () => {
      for await (const chunk of agent.streamReply(baseInput)) {
        stallChunks.push(chunk);
      }
    })();
    const stallRejection = expect(stallRun).rejects.toThrow();

    await vi.advanceTimersByTimeAsync(19_999);
    // Trailing horizontal space is held in lookahead in case the next chunk is a marker or punctuation.
    expect(stallChunks).toEqual([{ type: "delta", text: "Awal" }]);
    expect(stallSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await stallRejection;
    expect(stallSignal?.aborted).toBe(true);

    // 2. 60s total timeout even when chunks arrive every 15s (resetting stall timer)
    let totalSignal: AbortSignal | undefined;
    createCompletionMock.mockImplementationOnce(
      (_params: unknown, opts?: { signal?: AbortSignal }) => {
        totalSignal = opts?.signal;
        return Promise.resolve({
          [Symbol.asyncIterator]() {
            return {
              next() {
                return new Promise((resolve) => {
                  setTimeout(() => {
                    resolve({
                      done: false,
                      value: { choices: [{ delta: { content: "tick " } }] },
                    });
                  }, 15_000);
                });
              },
            };
          },
        });
      },
    );

    const totalChunks: StoryChatStreamChunk[] = [];
    const totalRun = (async () => {
      for await (const chunk of agent.streamReply(baseInput)) {
        totalChunks.push(chunk);
      }
    })();
    const totalRejection = expect(totalRun).rejects.toThrow();

    await vi.advanceTimersByTimeAsync(15_000);
    await vi.advanceTimersByTimeAsync(15_000);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(totalChunks).toHaveLength(3);
    expect(totalSignal?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(15_000);
    await totalRejection;
    expect(totalSignal?.aborted).toBe(true);

    // 3. Caller signal abort propagates immediately
    let callerAbortUpstreamSignal: AbortSignal | undefined;
    createCompletionMock.mockImplementationOnce(
      (_params: unknown, opts?: { signal?: AbortSignal }) => {
        callerAbortUpstreamSignal = opts?.signal;
        return Promise.resolve({
          [Symbol.asyncIterator]() {
            return {
              next() {
                return new Promise(() => {});
              },
            };
          },
        });
      },
    );

    const callerController = new AbortController();
    const callerRun = (async () => {
      for await (const chunk of agent.streamReply({
        ...baseInput,
        signal: callerController.signal,
      })) {
        expect(chunk).toBeDefined();
      }
    })();
    const callerRejection = expect(callerRun).rejects.toThrow();

    await vi.advanceTimersByTimeAsync(0);
    expect(callerAbortUpstreamSignal?.aborted).toBe(false);
    callerController.abort(new Error("Client disconnected"));
    await callerRejection;
    expect(callerAbortUpstreamSignal?.aborted).toBe(true);
  });

  it("enforces strict Editorial Brief JSON schema and modern editorial guidance in synthesizeTopic", async () => {
    createCompletionMock.mockResolvedValueOnce({
      choices: [{ message: { content: JSON.stringify({ stories: [] }) } }],
    });

    const synthesizer = createOpenRouterStorySynthesizer(
      "test-key",
      "openai/gpt-oss-120b",
    );
    await synthesizer.synthesizeTopic("nasional", [
      {
        id: "a1",
        sourceName: "CNN Indonesia",
        title: "Contoh Berita",
        extractedText: "Isi berita.",
        publishedAt: new Date("2026-12-03T00:00:00.000Z"),
      },
    ]);

    const call = createCompletionMock.mock.calls[0][0];
    const storySchema =
      call.response_format.json_schema.schema.properties.stories.items;
    expect(storySchema.required).toEqual(
      expect.arrayContaining([
        "title",
        "summary",
        "brief",
        "perspectiveComparison",
        "sourceArticleIds",
      ]),
    );
    expect(storySchema.properties.brief.additionalProperties).toBe(false);
    expect(storySchema.properties.brief.required).toEqual([
      "highlights",
      "whyItMatters",
      "suggestedQuestions",
    ]);
    expect(storySchema.properties.brief.properties.whyItMatters).toEqual({
      type: ["string", "null"],
    });
    expect(call.messages[0].content).toContain("brief.highlights");
    expect(call.messages[0].content).toContain("brief.whyItMatters");
  });

  it("strips chunk-split 【N†...】 and [N] markers, cleans punctuation spacing, preserves non-citation brackets, and recovers citations", async () => {
    const articles = [
      {
        id: "art-1",
        sourceName: "CNN Indonesia",
        title: "Berita Satu",
        url: "https://cnn.example.com/1",
        extractedText: "Teks 1",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T01:00:00.000Z"),
      },
      {
        id: "art-2",
        sourceName: "Detik",
        title: "Berita Dua",
        url: "https://detik.example.com/2",
        extractedText: "Teks 2",
        isExcerptOnly: false,
        publishedAt: new Date("2026-12-03T02:00:00.000Z"),
      },
    ];

    async function runStreamedChunks(rawChunks: string[]) {
      async function* fakeStream() {
        for (const text of rawChunks) {
          yield { choices: [{ delta: { content: text } }] };
        }
      }
      createCompletionMock.mockResolvedValueOnce(fakeStream());
      const agent = createOpenRouterStoryChatAgent(
        "test-key",
        "openai/gpt-oss-120b",
      );
      const deltas: string[] = [];
      let citations: Array<{ title: string; url: string }> = [];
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
          whatsNew: null,
          previousStory: null,
          sourceArticles: articles,
        },
        history: [],
        userMessage: "Tes",
        systemInstruction: CHAT_SYSTEM_INSTRUCTION,
      })) {
        if (chunk.type === "delta") {
          deltas.push(chunk.text);
        } else if (chunk.type === "citations") {
          citations = chunk.citations;
        }
      }
      return { deltas, text: deltas.join(""), citations };
    }

    // 1. Chunk-split 【2 + †L1-L4】 + . and [1 + ] + . stripping + citation recovery
    const splitRes = await runStreamedChunks([
      "BI menahan suku bunga 【2",
      "†L1-L4】",
      ". Inflasi tetap terkendali [1",
      "]",
      " .",
    ]);
    expect(splitRes.text).toBe(
      "BI menahan suku bunga. Inflasi tetap terkendali.",
    );
    expect(
      splitRes.deltas.every((d) => !d.includes("【") && !d.includes("[1")),
    ).toBe(true);
    expect(splitRes.citations).toEqual([
      { title: "CNN Indonesia: Berita Satu", url: "https://cnn.example.com/1" },
      { title: "Detik: Berita Dua", url: "https://detik.example.com/2" },
    ]);

    // 2. Comma-grouped [1, 2], range [1-2], and consecutive 【1†L4-L9】【1†L13-L16】 markers
    const groupedRes = await runStreamedChunks([
      "Fakta pertama [1, 2] , fakta kedua [1-2] ; fakta ketiga 【1†L4-L9】【1†L13-L16】 : ringkas ! Benar ?",
    ]);
    expect(groupedRes.text).toBe(
      "Fakta pertama, fakta kedua; fakta ketiga: ringkas! Benar?",
    );
    expect(groupedRes.citations).toEqual([
      { title: "CNN Indonesia: Berita Satu", url: "https://cnn.example.com/1" },
      { title: "Detik: Berita Dua", url: "https://detik.example.com/2" },
    ]);

    // 3. Preservation of [WIB], [Update], [1 Mei], markdown lists/bold, and unclosed trailing [ at EOF
    const preservedRes = await runStreamedChunks([
      "**Pukul 10.00 [WIB]** [Update] pada [1 Mei] [1].\n- Poin pertama [2]\nLihat [",
    ]);
    expect(preservedRes.text).toBe(
      "**Pukul 10.00 [WIB]** [Update] pada [1 Mei].\n- Poin pertama\nLihat [",
    );
    expect(preservedRes.citations).toEqual([
      { title: "CNN Indonesia: Berita Satu", url: "https://cnn.example.com/1" },
      { title: "Detik: Berita Dua", url: "https://detik.example.com/2" },
    ]);

    // 4. Marker-only stream yields zero deltas
    const markerOnlyRes = await runStreamedChunks(["【1†L1-L4】", " [2] "]);
    expect(markerOnlyRes.deltas).toEqual([]);
    expect(markerOnlyRes.text).toBe("");

    // 5. Refusal emits citations: []
    const refusalRes = await runStreamedChunks([
      "Informasi tersebut tidak ditemukan dalam sumber berita yang tersedia.",
    ]);
    expect(refusalRes.citations).toEqual([]);
  });

  it("sanitizes dirty legacy ASSISTANT history while keeping USER history verbatim and includes concise anti-internal-token prompt guidance", async () => {
    async function* fakeStream() {
      yield { choices: [{ delta: { content: "Jawaban bersih." } }] };
    }
    createCompletionMock.mockResolvedValueOnce(fakeStream());

    const agent = createOpenRouterStoryChatAgent(
      "test-key",
      "openai/gpt-oss-120b",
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
        whatsNew: null,
        previousStory: null,
        sourceArticles: [],
      },
      history: [
        { role: "USER", content: "Apa kata sumber [1] dan 【2†L1-L4】?" },
        {
          role: "ASSISTANT",
          content: "BI menahan bunga 【2†L1-L4】 . Inflasi aman [1] .",
        },
      ],
      userMessage: "Lanjutkan",
      systemInstruction: CHAT_SYSTEM_INSTRUCTION,
    })) {
      expect(chunk).toBeDefined();
    }

    const call = createCompletionMock.mock.calls[0][0];
    const systemPrompt = call.messages[0].content as string;
    expect(systemPrompt).toContain("cite");
    expect(systemPrompt).toContain("[1]");
    expect(systemPrompt).toContain("[2]");
    expect(systemPrompt.toLowerCase()).toContain(
      "informasi tersebut tidak ditemukan dalam sumber berita yang tersedia",
    );
    expect(systemPrompt).toContain("【");
    expect(systemPrompt).toContain("L1-L4");

    expect(call.messages[1]).toEqual({
      role: "user",
      content: "Apa kata sumber [1] dan 【2†L1-L4】?",
    });
    expect(call.messages[2]).toEqual({
      role: "assistant",
      content: "BI menahan bunga. Inflasi aman.",
    });
  });
});
