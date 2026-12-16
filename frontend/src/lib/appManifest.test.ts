import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appManifest } from "./appManifest.ts";

// Chromium only shows its install button when the manifest meets these
// requirements, so a failing test here means the button would disappear.
describe("appManifest", () => {
  it("has a name and a short_name that launchers won't cut off", () => {
    assert.ok(appManifest.name && appManifest.name.length > 0);
    assert.ok(appManifest.short_name && appManifest.short_name.length > 0);
    assert.ok(appManifest.short_name.length <= 12);
  });

  it("opens in its own standalone window", () => {
    assert.equal(appManifest.display, "standalone");
  });

  it("starts inside its scope", () => {
    const base = "https://newsbit.site";
    const start = new URL(appManifest.start_url ?? "", base).pathname;
    const scope = new URL(appManifest.scope ?? "/", base).pathname;
    assert.ok(start.startsWith(scope), `${start} is outside ${scope}`);
  });

  it("has 192 and 512 standard icons and a 512 maskable icon, all PNG", () => {
    const icons = appManifest.icons ?? [];
    const has = (sizes: string, purpose: "any" | "maskable") =>
      icons.some(
        (icon) =>
          icon.sizes === sizes &&
          (icon.purpose ?? "any").split(" ").includes(purpose),
      );
    assert.ok(has("192x192", "any"), "missing 192x192 any icon");
    assert.ok(has("512x512", "any"), "missing 512x512 any icon");
    assert.ok(has("512x512", "maskable"), "missing 512x512 maskable icon");
    for (const icon of icons) assert.equal(icon.type, "image/png");
  });

  it("uses the paper color for the title bar and splash screen", () => {
    assert.equal(appManifest.theme_color, "#f5f0e6");
    assert.equal(appManifest.background_color, "#f5f0e6");
  });

  it("is in Indonesian", () => {
    assert.equal(appManifest.lang, "id");
  });
});
