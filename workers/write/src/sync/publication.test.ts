import { describe, expect, it, vi } from "vitest";
import { createDesk } from "./desk";
import { FakeGitHub } from "./fake-github";
import { FakeClock, FakeScreen } from "./fake-page";
import { FakeStorage } from "./fake-store";
import type { CommitStatus } from "./ports";
import {
  checkPublication,
  DESTINATIONS,
  type Destination,
} from "./publication";

const MINUTE = 60_000;

/** A device that is in line with `main`. */
async function open() {
  const hub = new FakeGitHub();
  const clock = new FakeClock();
  hub.now = () => clock.now();
  const github = hub.connect();
  const listCommits = vi.spyOn(github, "listCommits");
  const store = new FakeStorage().connect();
  const screen = new FakeScreen();
  const desk = createDesk({ store, screen, clock, changed: () => {} });
  await desk.take();
  const commit = (message: string) => hub.push([], message);
  const check = async () => {
    await desk.begin().settle(hub.main, []);
    return checkPublication({ github, desk, clock });
  };
  const setStatus = (
    sha: string,
    context: Destination,
    state: CommitStatus["state"],
    description = "",
  ) =>
    hub.setStatus(sha, {
      ...{ context, state, description },
      url: "https://example.com/run",
      date: clock.now(),
    });
  return { hub, clock, github, desk, listCommits, commit, check, setStatus };
}

describe("checkPublication", () => {
  it("揃えたことが無ければ、何も読まない", async () => {
    const { github, desk, clock, listCommits } = await open();
    expect(await checkPublication({ github, desk, clock })).toBeNull();
    expect(listCommits).not.toHaveBeenCalled();
  });

  it("[skip ci] の無い、いちばん新しいコミットの結果を読む", async () => {
    const { commit, check, setStatus } = await open();
    commit("old\n");
    const watched = commit("20261225-aaaaaa\n");
    for (let n = 0; n < 150; n++) commit("draft\n\n[skip ci]\n");
    for (const name of DESTINATIONS) setStatus(watched, name, "success", name);
    expect(await check()).toMatchObject({
      commit: watched,
      subject: "20261225-aaaaaa",
      state: "done",
      destinations: { zenn: { state: "done", description: "zenn" } },
    });
  });

  it("下書きが積まれても、前に見つけた所までしかさかのぼらない", async () => {
    const { commit, check, listCommits } = await open();
    const watched = commit("a\n");
    for (let n = 0; n < 250; n++) commit("draft\n\n[skip ci]\n");
    await check();
    expect(listCommits).toHaveBeenCalledTimes(3);
    await check();
    expect(listCommits).toHaveBeenCalledTimes(3);
    commit("draft\n\n[skip ci]\n");
    expect(await check()).toMatchObject({ commit: watched });
    expect(listCommits).toHaveBeenCalledTimes(4);
    const next = commit("b\n");
    expect(await check()).toMatchObject({ commit: next });
  });

  it("1 つでも失敗なら失敗、残りがあれば作業中", async () => {
    const { commit, check, setStatus } = await open();
    const watched = commit("a\n");
    expect(await check()).toMatchObject({ state: "working" });
    setStatus(watched, "site", "success");
    setStatus(watched, "nostr", "pending");
    expect(await check()).toMatchObject({
      state: "working",
      destinations: {
        site: { state: "done" },
        nostr: { state: "working" },
        zenn: { state: "working" },
      },
    });
    setStatus(watched, "nostr", "error", "リレーに届かない");
    expect(await check()).toMatchObject({
      state: "failed",
      destinations: {
        nostr: {
          state: "failed",
          description: "リレーに届かない",
          url: "https://example.com/run",
        },
      },
    });
  });

  it("30 分たっても結果が無ければ、失敗にする", async () => {
    const { clock, commit, check, setStatus } = await open();
    const watched = commit("a\n");
    await check();
    clock.time += 30 * MINUTE;
    setStatus(watched, "site", "pending");
    expect(await check()).toMatchObject({ state: "working" });
    clock.time += 1;
    expect(await check()).toMatchObject({
      state: "failed",
      destinations: {
        site: { state: "working" },
        nostr: { state: "failed", description: "" },
      },
    });
    clock.time += 30 * MINUTE;
    expect(await check()).toMatchObject({
      destinations: { site: { state: "failed" } },
    });
  });

  it("400 日より前のコミットは、記録なしにする", async () => {
    const { clock, commit, check } = await open();
    commit("a\n");
    clock.time += 401 * 24 * 60 * MINUTE;
    expect(await check()).toMatchObject({ state: "unknown" });
  });
});
