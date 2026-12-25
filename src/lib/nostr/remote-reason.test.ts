import { describe, expect, it } from "vitest";
import { remoteReason } from "./remote-reason";

describe("remoteReason", () => {
  it("理由の先頭の語だけを返し、後ろの文は捨てる", () => {
    expect(remoteReason("rate-limited: 本文の写し")).toBe("rate-limited");
  });

  it.each(["", "本文の写し", "a message without a word", "Bad: x"])(
    "決まった形の語で始まらない %j は no reason にする",
    (reason) => {
      expect(remoteReason(reason)).toBe("no reason");
    },
  );
});
