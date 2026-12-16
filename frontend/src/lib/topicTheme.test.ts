import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CANONICAL_TOPIC_THEMES,
  FALLBACK_TOPIC_THEME,
  getTopicTheme,
} from "./topicTheme.ts";

describe("getTopicTheme", () => {
  it("returns distinct pastel tokens for all 8 canonical topic slugs", () => {
    const slugs = [
      "nasional",
      "ekonomi",
      "teknologi",
      "internasional",
      "olahraga",
      "hiburan",
      "gaya-hidup",
      "otomotif",
    ] as const;

    assert.equal(Object.keys(CANONICAL_TOPIC_THEMES).length, 8);

    const surfaces = new Set<string>();
    for (const slug of slugs) {
      const theme = getTopicTheme(slug);
      assert.equal(theme.slug, slug);
      assert.ok(theme.surface.startsWith("#"));
      assert.ok(theme.border.startsWith("#"));
      assert.ok(theme.badgeBg.startsWith("#"));
      assert.ok(theme.badgeText.startsWith("#"));
      assert.ok(theme.dot.startsWith("#"));
      surfaces.add(theme.surface);
    }

    assert.equal(surfaces.size, 8);
  });

  it("normalizes whitespace and casing for canonical slugs", () => {
    assert.deepEqual(
      getTopicTheme("  TEKNOLOGI "),
      CANONICAL_TOPIC_THEMES.teknologi,
    );
    assert.deepEqual(
      getTopicTheme("Gaya-Hidup"),
      CANONICAL_TOPIC_THEMES["gaya-hidup"],
    );
  });

  it("falls back to warm pearl for null, undefined, empty, or unknown slugs", () => {
    assert.deepEqual(getTopicTheme(null), FALLBACK_TOPIC_THEME);
    assert.deepEqual(getTopicTheme(undefined), FALLBACK_TOPIC_THEME);
    assert.deepEqual(getTopicTheme("   "), FALLBACK_TOPIC_THEME);
    assert.deepEqual(getTopicTheme("kriminal"), FALLBACK_TOPIC_THEME);
  });
});
