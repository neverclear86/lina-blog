import { readFileSync } from "node:fs";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { fetchNewestVideos, type NewestVideos } from "../youtube/newest-videos";
import api, { type ApiEnv } from "./api";

vi.mock("virtual:lina-stage", () => ({ glyphs: "動画" }));
vi.mock("../youtube/newest-videos", () => ({ fetchNewestVideos: vi.fn() }));

/**
 * Headers that `secureHeaders()` in `src/lib/server/api.ts` adds, keyed by lower-case name: Hono's
 * defaults, with `Referrer-Policy` and `X-Frame-Options` set to the values of `public/_headers`.
 */
const SECURITY_HEADERS = {
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "origin-agent-cluster": "?1",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=15552000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "x-dns-prefetch-control": "off",
  "x-download-options": "noopen",
  "x-frame-options": "DENY",
  "x-permitted-cross-domain-policies": "none",
  "x-xss-protection": "0",
};

/**
 * Returns an `ASSETS` binding that serves `files` by path, answers 404 for other paths, and
 * throws for the paths in `broken`.
 */
function assetsWith(
  files: Record<string, string>,
  broken: string[] = [],
): { fetch: Mock<(input: URL) => Promise<Response>> } {
  return {
    fetch: vi.fn(async (input: URL) => {
      if (broken.includes(input.pathname)) {
        throw new TypeError("fetch failed");
      }
      const body = files[input.pathname];
      return body === undefined
        ? new Response(null, { status: 404 })
        : new Response(body);
    }),
  };
}

/** Headers of the `/*` rule in `public/_headers`, keyed by lower-case name. */
function staticHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  let inRule = false;
  for (const line of readFileSync("public/_headers", "utf8").split("\n")) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      inRule = line.trim() === "/*";
      continue;
    }
    if (!inRule) continue;
    const colon = line.indexOf(":");
    headers[line.slice(0, colon).trim().toLowerCase()] = line
      .slice(colon + 1)
      .trim();
  }
  return headers;
}

describe("api", () => {
  it("GET /api/health は 200 と { ok: true } を返す", async () => {
    const res = await api.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("GET /api/videos は、ページの書体にある文字を渡して最新の動画を引き、そのまま返す", async () => {
    const newest: NewestVideos = {
      videos: [{ id: "aaaaaaaaaaa", title: "動画", mark: "NEW" }],
      large: true,
      fonts: [],
    };
    vi.mocked(fetchNewestVideos).mockResolvedValueOnce(newest);
    const res = await api.request("/api/videos");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(newest);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, max-age=60, s-maxage=300",
    );
    expect(fetchNewestVideos).toHaveBeenCalledWith("動画");
  });

  it("GET /api/videos は、動画が引けなければ 503 を返し、保存させない", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetchNewestVideos).mockResolvedValueOnce(null);
    const res = await api.request("/api/videos");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBeNull();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("定義していないパスは 404 を返す", async () => {
    const res = await api.request("/api/unknown");
    expect(res.status).toBe(404);
  });

  it("GET / は Accept-Language が en なら /en/ にリダイレクトする", async () => {
    const res = await api.request("/", {
      headers: { "Accept-Language": "en" },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/en/");
    expect(res.headers.get("Vary")).toBe("User-Agent, Accept-Language");
  });

  it("GET / は Accept-Language が無ければ /ja/ にリダイレクトする", async () => {
    const res = await api.request("/");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/ja/");
    expect(res.headers.get("Vary")).toBe("User-Agent, Accept-Language");
  });

  it("GET / はブラウザの User-Agent なら Accept-Language の言語にリダイレクトする", async () => {
    const res = await api.request("/", {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
        "Accept-Language": "en",
      },
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/en/");
    expect(res.headers.get("Vary")).toBe("User-Agent, Accept-Language");
  });

  it.each([
    ["ja", "/ja/"],
    ["en", "/en/"],
  ])(
    "GET / は Accept-Language が %s のリダイレクトにもセキュリティヘッダーを付ける",
    async (lang, location) => {
      const res = await api.request("/", {
        headers: { "Accept-Language": lang },
      });
      expect(res.headers.get("Location")).toBe(location);
      expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY_HEADERS);
    },
  );

  it("/api/* の応答にもセキュリティヘッダーを付ける", async () => {
    const res = await api.request("/api/health");
    expect(Object.fromEntries(res.headers)).toMatchObject(SECURITY_HEADERS);
  });

  it("public/_headers の /* は 6 つのセキュリティヘッダーだけを付け、Cache-Control を付けない", () => {
    expect(staticHeaders()).toEqual({
      "content-security-policy": "frame-ancestors 'none'",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
      "permissions-policy":
        "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
      "strict-transport-security": "max-age=15552000; includeSubDomains",
    });
  });

  it.each<[string, string, RequestInit]>([
    ["GET /", "/", {}],
    ["GET / (curl)", "/", { headers: { "User-Agent": "curl/8.22.0" } }],
    ["GET /api/health", "/api/health", {}],
    ["GET /api/unknown", "/api/unknown", {}],
    ["POST /api/unknown", "/api/unknown", { method: "POST" }],
  ])(
    "%s の応答は public/_headers の /* と同じ値を付ける",
    async (_name, path, init) => {
      const res = await api.request(path, init, {
        ASSETS: assetsWith({ "/text/ja.txt": "x" }),
      });
      const headers = Object.fromEntries(res.headers);
      for (const [name, value] of Object.entries(staticHeaders())) {
        expect(headers[name], name).toBe(value);
      }
    },
  );
});

describe("GET / のコマンドラインのクライアント向けの応答", () => {
  const FILES: Record<string, string> = {
    "/ansi/color.txt": "ART\n",
    "/text/ja.txt": "日本語\n",
    "/text/en.txt": "English\n",
  };

  async function get(
    assets: ApiEnv["Bindings"]["ASSETS"],
    lang?: string,
  ): Promise<Response> {
    const headers: Record<string, string> = { "User-Agent": "curl/8.22.0" };
    if (lang !== undefined) {
      headers["Accept-Language"] = lang;
    }
    return await api.request("/", { headers }, { ASSETS: assets });
  }

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("ANSI アート、空行、テキスト版の順に text/plain の 200 で返す", async () => {
    const res = await get(assetsWith(FILES), "ja");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")?.toLowerCase()).toBe(
      "text/plain; charset=utf-8",
    );
    expect(res.headers.get("Vary")).toBe("User-Agent, Accept-Language");
    expect(await res.text()).toBe("ART\n\n日本語\n");
  });

  it("Accept-Language が無ければ日本語のテキスト版を返す", async () => {
    const res = await get(assetsWith(FILES));
    expect(await res.text()).toBe("ART\n\n日本語\n");
  });

  it("Accept-Language が en なら英語のテキスト版を返す", async () => {
    const res = await get(assetsWith(FILES), "en-US,en;q=0.9");
    expect(await res.text()).toBe("ART\n\nEnglish\n");
  });

  it("アセットは要求と同じオリジンから取得する", async () => {
    const assets = assetsWith(FILES);
    await get(assets, "en");
    expect(assets.fetch.mock.calls.map(([input]) => input.href)).toEqual([
      "http://localhost/ansi/color.txt",
      "http://localhost/text/en.txt",
    ]);
  });

  it("ANSI アートが 404 ならテキスト版だけを 200 で返す", async () => {
    const { "/ansi/color.txt": _, ...texts } = FILES;
    const res = await get(assetsWith(texts), "ja");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("日本語\n");
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ["root: /ansi/color.txt answered 404"],
    ]);
  });

  it("ANSI アートの取得が例外ならテキスト版だけを 200 で返す", async () => {
    const res = await get(assetsWith(FILES, ["/ansi/color.txt"]), "ja");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("日本語\n");
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ["root: /ansi/color.txt failed (TypeError)"],
    ]);
  });

  it("テキスト版が 404 なら 503 でブラウザで開く案内を返す", async () => {
    const { "/text/ja.txt": _, ...rest } = FILES;
    const res = await get(assetsWith(rest), "ja");
    expect(res.status).toBe(503);
    expect(await res.text()).toBe(
      "ikili.pro\nテキスト版を表示できませんでした。ブラウザで http://localhost/ja/ を開いてください。\n",
    );
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ["root: /text/ja.txt answered 404"],
    ]);
  });

  it("英語のテキスト版の取得が例外なら 503 で英語の案内を返す", async () => {
    const res = await get(assetsWith(FILES, ["/text/en.txt"]), "en");
    expect(res.status).toBe(503);
    expect(res.headers.get("Vary")).toBe("User-Agent, Accept-Language");
    expect(await res.text()).toBe(
      "ikili.pro\nThe text version is unavailable. Open http://localhost/en/ in a browser.\n",
    );
    expect(vi.mocked(console.error).mock.calls).toEqual([
      ["root: /text/en.txt failed (TypeError)"],
    ]);
  });
});
