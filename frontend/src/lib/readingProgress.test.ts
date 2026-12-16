import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateReadingProgress } from "./readingProgress.ts";

describe("calculateReadingProgress", () => {
  it("returns 0 when scrollY is above the Story start", () => {
    const progress = calculateReadingProgress({
      scrollY: 0,
      elementTop: 300,
      elementHeight: 2000,
      viewportHeight: 900,
    });
    assert.equal(progress, 0);
  });

  it("computes rounded proportional mid-story progress", () => {
    assert.equal(
      calculateReadingProgress({
        scrollY: 735,
        elementTop: 200,
        elementHeight: 2000,
        viewportHeight: 1000,
      }),
      50,
    );
    assert.equal(
      calculateReadingProgress({
        scrollY: 510,
        elementTop: 200,
        elementHeight: 2000,
        viewportHeight: 1000,
      }),
      33,
    );
    assert.equal(
      calculateReadingProgress({
        scrollY: 875,
        elementTop: 200,
        elementHeight: 2000,
        viewportHeight: 1000,
        offsetPx: 0,
      }),
      50,
    );
  });

  it("clamps to 100 when scrolled past the Story bottom", () => {
    const progress = calculateReadingProgress({
      scrollY: 5000,
      elementTop: 200,
      elementHeight: 2000,
      viewportHeight: 1000,
    });
    assert.equal(progress, 100);
  });

  it("handles short Stories and non-positive or non-finite dimensions safely", () => {
    assert.equal(
      calculateReadingProgress({
        scrollY: 500,
        elementTop: 200,
        elementHeight: 0,
        viewportHeight: 900,
      }),
      0,
    );
    assert.equal(
      calculateReadingProgress({
        scrollY: 500,
        elementTop: 200,
        elementHeight: 2000,
        viewportHeight: 0,
      }),
      0,
    );
    assert.equal(
      calculateReadingProgress({
        scrollY: Number.NaN,
        elementTop: 200,
        elementHeight: 2000,
        viewportHeight: 900,
      }),
      0,
    );
    assert.equal(
      calculateReadingProgress({
        scrollY: 0,
        elementTop: 200,
        elementHeight: 400,
        viewportHeight: 900,
      }),
      0,
    );
    assert.equal(
      calculateReadingProgress({
        scrollY: 200,
        elementTop: 200,
        elementHeight: 400,
        viewportHeight: 900,
      }),
      100,
    );
  });
});
