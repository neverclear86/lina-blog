import { describe, expect, it, vi } from "vitest";
import worker from "./worker";

vi.mock("virtual:lina-stage", () => ({ glyphs: "" }));

/**
 * Stands in for the ASSETS binding with an answer of `fetch`, whose headers cannot be changed, as
 * those of the binding cannot.
 */
const ASSETS = {
  fetch: vi.fn(async (_input: URL) => fetch("data:text/html,404 page")),
};

/** Sends a request to the Worker of a build. */
const send = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(`https://ikili.pro${path}`, init), { ASSETS });

describe("build の Worker", () => {
  it("api の経路に答える", async () => {
    expect(await (await send("/api/health")).json()).toEqual({ ok: true });
  });

  it.each([
    ["/api/nope", undefined],
    ["/api/health", { method: "POST" }],
    ["/", { method: "POST" }],
  ])(
    "経路に無い %s には、静的アセットの 404 のページに安全のヘッダーを足して返す",
    async (path, init) => {
      const res = await send(path, init);
      expect(await res.text()).toBe("404 page");
      expect(res.headers.get("Content-Type")).toBe("text/html");
      expect(res.headers.get("X-Frame-Options")).toBe("DENY");
      expect(ASSETS.fetch.mock.lastCall?.[0].pathname).toBe(path);
    },
  );
});
