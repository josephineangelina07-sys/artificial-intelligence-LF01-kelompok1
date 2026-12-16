import OpenAI from "openai";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const OPENROUTER_APP_TITLE = "NewsBit";
export const DEFAULT_OPENROUTER_MODEL = "openai/gpt-oss-120b";

export interface OpenRouterReasoningConfig {
  effort: "low" | "medium" | "high";
  exclude?: boolean;
}

export const DEFAULT_OPENROUTER_REASONING: OpenRouterReasoningConfig = {
  effort: "low",
  exclude: true,
};

export interface OpenRouterCompletionUsage
  extends OpenAI.Completions.CompletionUsage {
  cost?: number;
}

export interface OpenRouterConfig {
  apiKey: string;
  model: string;
}

export function createOpenRouterClient(
  apiKey: string,
  options?: { maxRetries?: number },
): OpenAI {
  return new OpenAI({
    baseURL: OPENROUTER_BASE_URL,
    apiKey,
    defaultHeaders: {
      "X-OpenRouter-Title": OPENROUTER_APP_TITLE,
    },
    ...(options?.maxRetries !== undefined
      ? { maxRetries: options.maxRetries }
      : {}),
  });
}

export function extractOpenRouterUsageFields(
  usage: OpenRouterCompletionUsage,
): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cost?: number;
} {
  return {
    promptTokens: usage.prompt_tokens,
    completionTokens: usage.completion_tokens,
    totalTokens: usage.total_tokens,
    ...(typeof usage.cost === "number" ? { cost: usage.cost } : {}),
  };
}

// OpenAI SDK types mark `choices`, `delta`, and `message` as required, but
// OpenRouter can emit non-standard SSE records (e.g. usage-only frames) that
// pass through without them. Narrow defensively without tripping
// `@typescript-eslint/no-unnecessary-condition`.
export function extractChatDeltaContent(chunk: {
  choices?: ReadonlyArray<{ delta?: { content?: string | null } }>;
}): string | null {
  const text = chunk.choices?.at(0)?.delta?.content;
  return typeof text === "string" && text.length > 0 ? text : null;
}

export function extractChatMessageContent(response: {
  choices?: ReadonlyArray<{ message?: { content?: string | null } }>;
}): string {
  const text = response.choices?.at(0)?.message?.content;
  return typeof text === "string" ? text : "";
}

/**
 * The upstream provider OpenRouter routed a completion to (for example
 * "DeepInfra"). OpenRouter adds it as a top-level `provider` field that the
 * OpenAI types do not declare, so it is read defensively.
 */
export function extractOpenRouterProvider(response: object): string | null {
  if (!("provider" in response)) {
    return null;
  }
  const { provider } = response;
  return typeof provider === "string" && provider.length > 0 ? provider : null;
}

export function readOptionalOpenRouterConfigFromEnv(): OpenRouterConfig | null {
  const apiKey = process.env["OPENROUTER_API_KEY"]?.trim();
  if (!apiKey) {
    return null;
  }
  const model =
    process.env["OPENROUTER_MODEL"]?.trim() || DEFAULT_OPENROUTER_MODEL;
  return { apiKey, model };
}

export function readOpenRouterConfigFromEnv(): OpenRouterConfig {
  const config = readOptionalOpenRouterConfigFromEnv();
  if (!config) {
    throw new Error("Missing OPENROUTER_API_KEY environment variable");
  }
  return config;
}
