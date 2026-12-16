# Story chat may search the web automatically through one tool

**Story** chat was grounded only in the **Story** and its **SourceArticle**s (ADR-0007). We now give the chat agent one tool, `web_search(query)`, that the model calls by itself when the **Story**'s sources cannot answer or the reader asks to verify something. Readers want to check claims beyond what our three **Publisher**s covered, and the configured models (`z-ai/glm-5.3-flash`, `openai/gpt-oss-120b`) support tool calling on OpenRouter. Retrieval runs in our code through Tavily, not inside the model, so web citations stay explicit and testable, and the same search adapter serves **FactCheck**.

Limits: at most 2 searches per **ChatMessage**, still 1 **DailyQuota** unit per question, and no arbitrary URL fetching, because a model-chosen fetch is an SSRF and cost risk. When `TAVILY_API_KEY` is unset, or the provider fails or runs out of credits, the tool is not offered or the answer falls back to the **Story**'s sources with a short notice.

## Considered Options

- **Archive-only chat (ADR-0007, kept until now)**: readers could not check anything our **Publisher**s had not covered.
- **Explicit "Cari di web" toggle**: predictable cost, but it pushes the decision onto the reader. We chose automatic because the models can decide reliably.
- **OpenRouter web plugin / `:online`**: runs inside the model call, so we cannot cap searches, share retrieval with **FactCheck**, or test it as a separate step.
