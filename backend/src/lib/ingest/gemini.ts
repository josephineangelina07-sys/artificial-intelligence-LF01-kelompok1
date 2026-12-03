import { GoogleGenAI, Type } from "@google/genai";
import {
  CANONICAL_TOPIC_SLUGS,
  type CanonicalTopicSlug,
} from "../../db/seedTopics.js";
import type { PublisherName } from "./feeds.js";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const DEFAULT_CLASSIFY_EXCERPT_CHARS = 500;

export interface SynthesisArticleInput {
  id: string;
  sourceName: PublisherName;
  title: string;
  extractedText: string | null;
  publishedAt: Date;
}

export interface StorySynthesizer {
  classifyTopics(
    articles: readonly SynthesisArticleInput[],
    options?: { signal?: AbortSignal },
  ): Promise<string>;
  synthesizeTopic(
    topicSlug: CanonicalTopicSlug,
    articles: readonly SynthesisArticleInput[],
    options?: { signal?: AbortSignal },
  ): Promise<string>;
}

const CLASSIFICATION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    classifications: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          articleId: { type: Type.STRING },
          topicSlug: {
            type: Type.STRING,
            enum: [...CANONICAL_TOPIC_SLUGS],
          },
        },
        required: ["articleId", "topicSlug"],
        propertyOrdering: ["articleId", "topicSlug"],
      },
    },
  },
  required: ["classifications"],
  propertyOrdering: ["classifications"],
};

const TOPIC_SYNTHESIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    stories: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          keyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          perspectiveComparison: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sourceName: { type: Type.STRING },
                angle: { type: Type.STRING },
              },
              required: ["sourceName", "angle"],
              propertyOrdering: ["sourceName", "angle"],
            },
          },
          sourceArticleIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          "title",
          "summary",
          "keyPoints",
          "perspectiveComparison",
          "sourceArticleIds",
        ],
        propertyOrdering: [
          "title",
          "summary",
          "keyPoints",
          "perspectiveComparison",
          "sourceArticleIds",
        ],
      },
    },
  },
  required: ["stories"],
  propertyOrdering: ["stories"],
};

const CLASSIFY_SYSTEM_INSTRUCTION = `You are a strict Indonesian news topic classifier.
Assign each input article to exactly one canonical topicSlug from: ${CANONICAL_TOPIC_SLUGS.join(", ")}.
Use the exact articleId provided in the input. Do not invent IDs or omit articles.`;

const SYNTHESIS_SYSTEM_INSTRUCTION = `You are NewsBit's Indonesian news editor.
Given SourceArticle items within a single canonical Topic:
1. Cluster articles that report the same underlying news event into a single Story. Keep distinct events as separate Stories.
2. Each input article id may appear in at most one Story's sourceArticleIds array. Copy each sourceArticleIds value verbatim from the input id field; never invent IDs.
3. Write title, summary, keyPoints, and perspectiveComparison in clear, neutral Indonesian.
4. Keep summary concise so a reader grasps the core event in under 15 seconds (2-3 sentences).
5. keyPoints must be 1 to 5 factual bullet points grounded strictly in the provided articles.
6. perspectiveComparison must compare how each included publisher frames the event ({ sourceName, angle }), grounded only in the provided articles. Do not fabricate facts or quotes.`;

export function createGeminiStorySynthesizer(
  apiKey: string,
  model: string = DEFAULT_GEMINI_MODEL,
): StorySynthesizer {
  const ai = new GoogleGenAI({ apiKey });

  return {
    async classifyTopics(
      articles: readonly SynthesisArticleInput[],
      options?: { signal?: AbortSignal },
    ): Promise<string> {
      const payload = {
        articles: articles.map((article) => ({
          articleId: article.id,
          sourceName: article.sourceName,
          title: article.title,
          excerpt: (article.extractedText ?? "").slice(
            0,
            DEFAULT_CLASSIFY_EXCERPT_CHARS,
          ),
        })),
      };

      const response = await ai.models.generateContent({
        model,
        contents: JSON.stringify(payload),
        config: {
          systemInstruction: CLASSIFY_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseJsonSchema: CLASSIFICATION_RESPONSE_SCHEMA,
          abortSignal: options?.signal,
        },
      });

      return response.text ?? "";
    },

    async synthesizeTopic(
      topicSlug: CanonicalTopicSlug,
      articles: readonly SynthesisArticleInput[],
      options?: { signal?: AbortSignal },
    ): Promise<string> {
      const payload = {
        topicSlug,
        articles: articles.map((article) => ({
          id: article.id,
          sourceName: article.sourceName,
          title: article.title,
          publishedAt: article.publishedAt.toISOString(),
          text: article.extractedText ?? article.title,
        })),
      };

      const response = await ai.models.generateContent({
        model,
        contents: JSON.stringify(payload),
        config: {
          systemInstruction: SYNTHESIS_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseJsonSchema: TOPIC_SYNTHESIS_RESPONSE_SCHEMA,
          abortSignal: options?.signal,
        },
      });

      return response.text ?? "";
    },
  };
}

export function createDefaultStorySynthesizer(): StorySynthesizer {
  let cached: StorySynthesizer | null = null;

  function getSynthesizer(): StorySynthesizer {
    if (!cached) {
      const apiKey = process.env["GEMINI_API_KEY"];
      if (!apiKey || apiKey.trim() === "") {
        throw new Error("Missing GEMINI_API_KEY environment variable");
      }
      const model =
        process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
      cached = createGeminiStorySynthesizer(apiKey, model);
    }
    return cached;
  }

  return {
    classifyTopics(articles, options) {
      return getSynthesizer().classifyTopics(articles, options);
    },
    synthesizeTopic(topicSlug, articles, options) {
      return getSynthesizer().synthesizeTopic(topicSlug, articles, options);
    },
  };
}
