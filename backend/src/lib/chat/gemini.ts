import { GoogleGenAI } from "@google/genai";
import { DEFAULT_GEMINI_MODEL } from "../ingest/gemini.js";

export const MAX_ARTICLE_CONTEXT_CHARS = 3_000;
export const MAX_TOTAL_ARTICLES_CONTEXT_CHARS = 12_000;
export const MAX_CHAT_HISTORY_MESSAGES = 10;

export const CHAT_SYSTEM_INSTRUCTION = `You are NewsBit's grounded Indonesian news Q&A assistant.
Answer the user's question using ONLY:
1. The provided Story summary, keyPoints, perspectiveComparison, and linked SourceArticle contents.
2. The recent ChatMessage history for conversational continuity.
3. Google Search Grounding results when additional verification or context is needed.

Strict rules:
- Always cite your sources clearly (referencing the publisher/title or grounded web source).
- Never fabricate facts, numbers, quotes, dates, or URLs.
- If the answer is not supported by the provided Story, SourceArticle texts, or Google Search Grounding, explicitly state in clear Indonesian that informasi tersebut tidak ditemukan dalam sumber berita maupun hasil penelusuran yang tersedia, and refuse to speculate.`;

export interface ChatCitation {
  title: string;
  url: string;
}

export interface ChatStorySourceContext {
  id: string;
  sourceName: string;
  title: string;
  url: string;
  extractedText: string | null;
  isExcerptOnly: boolean;
  publishedAt: Date;
}

export interface ChatStoryContext {
  id: string;
  digestDate: string;
  topicSlug: string;
  topicName: string;
  title: string;
  summary: string;
  keyPoints: string[];
  perspectiveComparison: Array<{ sourceName: string; angle: string }>;
  sourceArticles: ChatStorySourceContext[];
}

export interface ChatHistoryMessage {
  role: "USER" | "ASSISTANT";
  content: string;
}

export interface StoryChatStreamInput {
  story: ChatStoryContext;
  history: readonly ChatHistoryMessage[];
  userMessage: string;
  systemInstruction: string;
  enableGoogleSearchGrounding: true;
  signal?: AbortSignal;
}

export type StoryChatStreamChunk =
  | { type: "delta"; text: string }
  | { type: "citations"; citations: ChatCitation[] };

export interface StoryChatAgent {
  streamReply(input: StoryChatStreamInput): AsyncIterable<StoryChatStreamChunk>;
}

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeCitations(
  raw: readonly ChatCitation[],
): ChatCitation[] {
  const seen = new Set<string>();
  const normalized: ChatCitation[] = [];

  for (const item of raw) {
    const url = item.url.trim();
    if (!url || !isValidHttpUrl(url) || seen.has(url)) {
      continue;
    }
    seen.add(url);

    const title = item.title.trim() || url;
    normalized.push({ title, url });
  }

  return normalized;
}

export function capSourceArticlesForContext(
  articles: readonly ChatStorySourceContext[],
  perArticleLimit: number = MAX_ARTICLE_CONTEXT_CHARS,
  totalLimit: number = MAX_TOTAL_ARTICLES_CONTEXT_CHARS,
): ChatStorySourceContext[] {
  let remainingBudget = Math.max(0, totalLimit);

  return articles.map((article) => {
    if (article.extractedText === null) {
      return { ...article };
    }

    const allowedChars = Math.min(perArticleLimit, remainingBudget);
    const cappedText = article.extractedText.slice(0, allowedChars);
    remainingBudget -= cappedText.length;

    return {
      ...article,
      extractedText: cappedText,
    };
  });
}

function buildGroundedSystemInstruction(input: StoryChatStreamInput): string {
  const storyContextPayload = {
    digestDate: input.story.digestDate,
    topic: {
      slug: input.story.topicSlug,
      name: input.story.topicName,
    },
    title: input.story.title,
    summary: input.story.summary,
    keyPoints: input.story.keyPoints,
    perspectiveComparison: input.story.perspectiveComparison,
    sourceArticles: input.story.sourceArticles.map((article) => ({
      sourceName: article.sourceName,
      title: article.title,
      url: article.url,
      isExcerptOnly: article.isExcerptOnly,
      publishedAt: article.publishedAt.toISOString(),
      extractedText: article.extractedText,
    })),
  };

  return `${input.systemInstruction}\n\nStory Grounding Context (JSON):\n${JSON.stringify(storyContextPayload)}`;
}

export function createGeminiStoryChatAgent(
  apiKey: string,
  model: string = DEFAULT_GEMINI_MODEL,
): StoryChatAgent {
  const ai = new GoogleGenAI({ apiKey });

  return {
    async *streamReply(
      input: StoryChatStreamInput,
    ): AsyncIterable<StoryChatStreamChunk> {
      const contents = [
        ...input.history.map((msg) => ({
          role: msg.role === "ASSISTANT" ? ("model" as const) : ("user" as const),
          parts: [{ text: msg.content }],
        })),
        {
          role: "user" as const,
          parts: [{ text: input.userMessage }],
        },
      ];

      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: buildGroundedSystemInstruction(input),
          tools: input.enableGoogleSearchGrounding
            ? [{ googleSearch: {} }]
            : undefined,
          abortSignal: input.signal,
        },
      });

      const collectedCitations: ChatCitation[] = [];
      let accumulatedText = "";

      for await (const chunk of stream) {
        const text = chunk.text;
        if (typeof text === "string" && text.length > 0) {
          accumulatedText += text;
          yield { type: "delta", text };
        }

        const groundingChunks =
          chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(groundingChunks)) {
          for (const gc of groundingChunks) {
            const uri = gc.web?.uri;
            if (typeof uri === "string" && uri.trim().length > 0) {
              collectedCitations.push({
                title: gc.web?.title?.trim() || uri.trim(),
                url: uri.trim(),
              });
            }
          }
        }
      }

      for (const article of input.story.sourceArticles) {
        if (accumulatedText.includes(article.url)) {
          collectedCitations.push({
            title: `${article.sourceName}: ${article.title}`,
            url: article.url,
          });
        }
      }

      const normalized = normalizeCitations(collectedCitations);
      if (normalized.length > 0) {
        yield { type: "citations", citations: normalized };
      }
    },
  };
}

export function createDefaultStoryChatAgent(): StoryChatAgent {
  let cached: StoryChatAgent | null = null;

  function getAgent(): StoryChatAgent {
    if (!cached) {
      const apiKey = process.env["GEMINI_API_KEY"];
      if (!apiKey || apiKey.trim() === "") {
        throw new Error("Missing GEMINI_API_KEY environment variable");
      }
      const model =
        process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
      cached = createGeminiStoryChatAgent(apiKey, model);
    }
    return cached;
  }

  return {
    streamReply(input) {
      return getAgent().streamReply(input);
    },
  };
}
