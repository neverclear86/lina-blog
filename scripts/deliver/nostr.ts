/**
 * Reading the author's write relays, and carrying out the plan of `nostr-plan.ts`: signing
 * through the bunker and sending to the relays.
 */
import type { NostrEvent } from "nostr-tools/pure";
import type { BunkerUrlResult } from "../../src/lib/nostr/bunker-url";
import { openBunkerClient } from "../../src/lib/nostr/nip46-client";
import type { Nip46Session } from "../../src/lib/nostr/nip46-message";
import { fetchWriteRelays } from "../../src/lib/nostr/nostr-relays";
import type { ConversationLimits } from "../../src/lib/nostr/relay-conversation";
import { queryAllEvents } from "../../src/lib/nostr/relay-query";
import { sendEvents } from "../../src/lib/nostr/relay-send";
import {
  ARTICLE_KIND,
  DELETION_KIND,
  judgeNostr,
  type NostrPlan,
  type NostrSend,
  type RelayState,
} from "./nostr-plan";
import { describe, type Report, relayName } from "./report";

/**
 * What `connect` asks the bunker for. A signer keeps the permissions of a client's first
 * `connect`, so both are always asked.
 */
const PERMISSIONS = `sign_event:${ARTICLE_KIND},sign_event:${DELETION_KIND}`;

/** The remote signer to ask. */
export type Signer = {
  session: Nip46Session;
  bunker: Extract<BunkerUrlResult, { ok: true }>;
};

/** Time limits, which tests shorten. */
export type NostrLimits = {
  /** Of reading the relay list and of each answer of the bunker, in milliseconds. */
  timeoutMs?: number;
  /** Of reading from and sending to a relay. */
  relay?: ConversationLimits;
};

/** Result of {@link readNostr}. `unread` has the relays that could not be read. */
export type NostrRead =
  | { ok: true; states: RelayState[]; unread: string[] }
  | { ok: false; description: string };

/**
 * Reads the articles and the deletion requests of the author from every write relay in the
 * author's relay list (kind 10002).
 *
 * @param options.pubkey The author's public key in lowercase hex.
 * @param options.indexRelays Relays to read the relay list from.
 * @param options.log Takes a line for the person who reads the log.
 * @returns What each relay holds, or a failure when there is no write relay or none could be
 *   read. A relay of which one of the two kinds could not be read is not read. It never throws.
 */
export async function readNostr(options: {
  pubkey: string;
  indexRelays: string[];
  limits?: NostrLimits;
  log: (line: string) => void;
}): Promise<NostrRead> {
  const { pubkey, indexRelays, limits, log } = options;
  const listed = await fetchWriteRelays(pubkey, indexRelays, limits?.timeoutMs);
  if (!listed.ok) {
    log(listed.message);
    return { ok: false, description: "リレーの一覧（kind 10002）が読めません" };
  }
  if (listed.relays.length === 0) {
    return {
      ok: false,
      description: "リレーの一覧（kind 10002）に書き込み先がありません",
    };
  }
  const read = await Promise.all(
    listed.relays.map(async (relay) => {
      const events: NostrEvent[][] = [];
      for (const kind of [ARTICLE_KIND, DELETION_KIND]) {
        const result = await queryAllEvents(
          relay,
          { pubkey, kind },
          limits?.relay,
        );
        if (!result.ok) {
          log(`${relayName(relay)}: 読めません: ${result.message}`);
          return { relay, state: undefined };
        }
        events.push(result.events);
      }
      const [posts, deletions] = events;
      log(
        `${relayName(relay)}: kind 30023 が ${posts.length} 件、kind 5 が ${deletions.length} 件`,
      );
      return { relay, state: { relay, posts, deletions } };
    }),
  );
  const states = read.flatMap(({ state }) => (state ? [state] : []));
  const unread = read.filter(({ state }) => !state).map(({ relay }) => relay);
  if (states.length === 0) {
    return {
      ok: false,
      description: describe([
        { label: "どのリレーも読めません", items: unread.map(relayName) },
      ]),
    };
  }
  return { ok: true, states, unread };
}

/** Signs the templates of a plan; `events` has the event of each send that has one. */
async function signAll(
  sends: readonly NostrSend[],
  options: {
    pubkey: string;
    signer: Signer;
    now: () => Date;
    timeoutMs: number | undefined;
    log: (line: string) => void;
  },
): Promise<{
  events: Map<NostrSend, NostrEvent>;
  problem?: string;
  wrongKey?: boolean;
}> {
  const { pubkey, signer, now, timeoutMs, log } = options;
  const events = new Map<NostrSend, NostrEvent>();
  for (const send of sends) if ("event" in send) events.set(send, send.event);
  if (events.size === sends.length) return { events };

  const client = openBunkerClient({
    session: signer.session,
    relays: signer.bunker.relays,
    secret: signer.bunker.secret,
    perms: PERMISSIONS,
    now,
    timeoutMs,
  });
  try {
    const author = await client.getPublicKey();
    if (!author.ok) {
      log(`署名役: ${author.message}`);
      return { events, problem: "署名役に署名を頼めません" };
    }
    if (author.pubkey !== pubkey) {
      return {
        events,
        problem: "署名役の公開鍵が、サイトの npub と違います",
        wrongKey: true,
      };
    }
    let problem: string | undefined;
    for (const send of sends) {
      if ("event" in send) continue;
      const signed = await client.signEvent(send.template);
      if (signed.ok) {
        events.set(send, signed.event);
      } else {
        problem = "署名できなかったものがあります";
        log(`${send.slug}: 署名できません: ${signed.message}`);
      }
    }
    return { events, problem };
  } finally {
    client.close();
  }
}

/**
 * Carries out a plan: signs what has to be signed over one connection to the bunker, then sends
 * to each relay over one connection. The bunker is not asked when there is nothing to sign.
 *
 * @param options.pubkey The author's public key, which the key of the bunker must equal.
 * @param options.failed The articles that have no post to send.
 * @param options.unread The relays that could not be read.
 * @param options.now Tells the current time.
 * @returns The result. It never throws.
 */
export async function deliverNostr(options: {
  pubkey: string;
  signer: Signer;
  plan: NostrPlan;
  failed: readonly string[];
  unread: readonly string[];
  limits?: NostrLimits;
  now: () => Date;
  log: (line: string) => void;
}): Promise<Report> {
  const { plan, failed, unread, limits, log } = options;
  const { events, problem, wrongKey } = await signAll(plan.sends, {
    pubkey: options.pubkey,
    signer: options.signer,
    now: options.now,
    timeoutMs: limits?.timeoutMs,
    log,
  });

  const byRelay = new Map<string, NostrSend[]>();
  for (const send of plan.sends) {
    if (!events.has(send)) continue;
    for (const relay of send.relays) {
      byRelay.set(relay, [...(byRelay.get(relay) ?? []), send]);
    }
  }
  const accepted = new Map<NostrSend, Set<string>>();
  const refusing = new Set<string>();
  await Promise.all(
    [...byRelay].map(async ([relay, sends]) => {
      const results = await sendEvents(
        relay,
        sends.flatMap((send) => events.get(send) ?? []),
        limits?.relay,
      );
      for (const [i, result] of results.entries()) {
        const send = sends[i];
        const what = send.type === "post" ? "記事" : "削除の依頼";
        if (result.accepted) {
          accepted.set(send, (accepted.get(send) ?? new Set()).add(relay));
          log(`${relayName(relay)}: ${send.slug}: ${what}を送りました`);
        } else {
          refusing.add(relay);
          log(
            `${relayName(relay)}: ${send.slug}: ${what}を送れません: ${result.message}`,
          );
        }
      }
    }),
  );

  const { missing, remaining } = judgeNostr(
    plan,
    (send, relay) => accepted.get(send)?.has(relay) ?? false,
  );
  const ok =
    !wrongKey &&
    missing.length === 0 &&
    remaining.length === 0 &&
    failed.length === 0;
  const names = (relays: Iterable<string>) => [...relays].map(relayName);
  const sent = [...accepted.values()].reduce((sum, to) => sum + to.size, 0);
  return {
    ok,
    description: describe([
      ...(problem === undefined ? [] : [problem]),
      { label: "Nostr の形にできない記事", items: failed },
      { label: "どのリレーにも出せていない記事", items: missing },
      { label: "消す依頼が届いていない記事", items: remaining },
      { label: "ほかの道具の投稿と重なった記事", items: plan.foreign },
      {
        label: "取り下げた後も、ほかの道具の投稿が残る記事",
        items: plan.leftBehind,
      },
      { label: "読めなかったリレー", items: names(unread) },
      { label: "断ったリレー", items: names(refusing) },
      { label: "消さないリレー", items: names(plan.keepers) },
      ...(ok
        ? [sent > 0 ? `${sent} 件を送りました` : "変わりはありません"]
        : []),
    ]),
  };
}
