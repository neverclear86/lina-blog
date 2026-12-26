import { describe, expect, it } from "vitest";
import { fitsNip46Request } from "./nip46-request";

describe("fitsNip46Request", () => {
  it("JSON が 65535 バイトちょうどなら真、1 バイト超えたら偽を返す", () => {
    const base = new TextEncoder().encode(
      JSON.stringify({ id: "7", method: "sign_event", params: [""] }),
    ).length;
    const of = (length: number) => ({
      id: "7",
      method: "sign_event",
      params: ["x".repeat(length)],
    });

    expect(fitsNip46Request(of(65535 - base))).toBe(true);
    expect(fitsNip46Request(of(65536 - base))).toBe(false);
  });
});
