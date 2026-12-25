/**
 * The rules of the delivery to Nostr: what to send to which relay so that every relay that could
 * be read holds the public articles and nothing else of this site. Nothing here talks to a relay.
 */
import type { EventTemplate, NostrEvent } from "nostr-tools/pure";
import {
  buildArticleEvent,
  buildDeletionEvent,
  fitsBunkerRequest,
} from "../../src/lib/article/article-event";
import { articleUrl } from "../../src/lib/article/article-url";
import { convertToNostrMarkdown } from "../../src/lib/article/nostr-syntax";
import type { Article } from "./articles";

/** Kind of a long-form article (NIP-23). */
export const ARTICLE_KIND = 30023;
/** Kind of a deletion request (NIP-09). */
export const DELETION_KIND = 5;

/** What one relay returned: all events of the author of both kinds, already verified. */
export type RelayState = {
  relay: string;
  posts: readonly NostrEvent[];
  deletions: readonly NostrEvent[];
};

/** The post that a public article should have, without `created_at`. */
export type DesiredPost = { slug: string; tags: string[][]; content: string };

/**
 * One event for some relays: a signed `event` that another relay already has, or a `template` to
 * sign first.
 */
export type NostrSend = { slug: string; relays: string[] } & (
  | { type: "post"; event: NostrEvent }
  | { type: "post" | "deletion"; template: EventTemplate }
);

/** What {@link planNostr} decides. */
export type NostrPlan = {
  sends: NostrSend[];
  /** The public articles, with whether a relay already holds the post as it should be. */
  published: { slug: string; held: boolean }[];
  /** The slugs that `sends` asks relays to delete. */
  withdrawn: string[];
  /** Relays that return a post although they have a newer deletion request for it. */
  keepers: string[];
  /** Public articles that are not touched, because a post of another tool has the same `d`. */
  foreign: string[];
  /**
   * Withdrawn articles that some relays still return as a post of another tool, which is not
   * deleted, while others have the post of this site.
   */
  leftBehind: string[];
};

/** The state of a relay by slug. */
type Shelf = {
  relay: string;
  posts: Map<string, NostrEvent>;
  /** The newest `created_at` of the deletion requests for each slug. */
  deletedAt: Map<string, number>;
};

function tagValue(event: NostrEvent, name: string): string | undefined {
  return event.tags.find((tag) => tag[0] === name)?.[1];
}

/** Whether an event is a post of this site: its `r` is the URL of the article of its own `d`. */
function isOurs(event: NostrEvent): boolean {
  const url = articleUrl(tagValue(event, "d") ?? "");
  return event.tags.some((tag) => tag[0] === "r" && tag[1] === url);
}

function matches(event: NostrEvent | undefined, post: DesiredPost): boolean {
  return (
    event !== undefined &&
    event.content === post.content &&
    JSON.stringify(event.tags) === JSON.stringify(post.tags)
  );
}

/** Keeps the newest post of each `d`, and on the same second the one with the smallest ID. */
function shelve(state: RelayState, pubkey: string): Shelf {
  const posts = new Map<string, NostrEvent>();
  for (const event of state.posts) {
    const slug = tagValue(event, "d") ?? "";
    const other = posts.get(slug);
    if (
      other === undefined ||
      event.created_at > other.created_at ||
      (event.created_at === other.created_at && event.id < other.id)
    ) {
      posts.set(slug, event);
    }
  }
  const deletedAt = new Map<string, number>();
  const deleted = (slug: string, at: number) =>
    deletedAt.set(slug, Math.max(deletedAt.get(slug) ?? 0, at));
  const prefix = `${ARTICLE_KIND}:${pubkey}:`;
  const byId = new Map(state.posts.map((event) => [event.id, event]));
  for (const { created_at, tags } of state.deletions) {
    for (const [name, value = ""] of tags) {
      if (name === "a" && value.startsWith(prefix)) {
        deleted(value.slice(prefix.length), created_at);
      }
      // A request by ID covers that event whatever its time is.
      const event = name === "e" ? byId.get(value) : undefined;
      if (event !== undefined) {
        deleted(
          tagValue(event, "d") ?? "",
          Math.max(created_at, event.created_at),
        );
      }
    }
  }
  return { relay: state.relay, posts, deletedAt };
}

/**
 * Builds the post that each article should have. Its `r` tag, the URL of the article, is how the
 * post is later known to be of this site.
 *
 * @param articles The public articles.
 * @returns The posts, and the slugs of the articles that do not fit in one request to the bunker.
 */
export function desiredPosts(articles: readonly Article[]): {
  posts: DesiredPost[];
  failed: string[];
} {
  const posts: DesiredPost[] = [];
  const failed: string[] = [];
  for (const { slug, frontmatter, body } of articles) {
    const event = buildArticleEvent({
      frontmatter,
      body: convertToNostrMarkdown(body),
      publishedDate: frontmatter.date.toISOString(),
      now: new Date(),
    });
    if (fitsBunkerRequest(event)) {
      posts.push({ slug, tags: event.tags, content: event.content });
    } else {
      failed.push(slug);
    }
  }
  return { posts, failed };
}

/**
 * Decides what to send to each relay.
 *
 * - A relay whose newest post of an article differs from the one it should have, or that has
 *   none, is sent the post. A signed post of the same content from another relay is used again
 *   when it is newer than the post that the relay has and than every deletion request read for
 *   the article; otherwise the relay would refuse it. If there is none, a new one is made.
 * - A relay that has a post of an article that is not public is sent a deletion request, unless
 *   it has one that is as new as the post. The request names the article and the IDs of all its
 *   posts of this site that were read, because some relays look only at the IDs.
 * - A new event is newer than every post and request read for its article, and no two new events
 *   have the same second, because many of one second could not be read again in parts.
 * - Only posts of this site are touched. When any relay has a post of another tool under the `d`
 *   of a public article, nothing is sent for it. An article that is not public is still withdrawn
 *   from the relays that have the post of this site, and the relays with the other post get nothing.
 *
 * @param options.pubkey The author's public key in lowercase hex.
 * @param options.posts From {@link desiredPosts}.
 * @param options.failed The public articles that have no post to send; they are left as they are.
 * @param options.states The relays that could be read. The others get nothing.
 * @param options.now The current time.
 */
export function planNostr(options: {
  pubkey: string;
  posts: readonly DesiredPost[];
  failed: readonly string[];
  states: readonly RelayState[];
  now: Date;
}): NostrPlan {
  const { pubkey, states } = options;
  const shelves = states.map((state) => shelve(state, pubkey));
  const desired = new Map(options.posts.map((post) => [post.slug, post]));
  const failed = new Set(options.failed);
  const now = Math.floor(options.now.getTime() / 1000);
  const usedSeconds = new Set<number>();
  const plan: NostrPlan = {
    sends: [],
    published: [],
    withdrawn: [],
    keepers: [],
    foreign: [],
    leftBehind: [],
  };
  const keepers = new Set<string>();

  const slugs = new Set([
    ...desired.keys(),
    ...shelves.flatMap((shelf) => [...shelf.posts.keys()]),
  ]);
  for (const slug of [...slugs].sort()) {
    const here = shelves.map((shelf) => ({
      relay: shelf.relay,
      post: shelf.posts.get(slug),
      deletedAt: shelf.deletedAt.get(slug) ?? 0,
    }));
    const post = desired.get(slug);
    const held =
      post !== undefined && here.some((shelf) => matches(shelf.post, post));
    if (post !== undefined) plan.published.push({ slug, held });

    const ours = here.filter((shelf) => shelf.post && isOurs(shelf.post));
    if (ours.length < holders(here)) {
      if (post !== undefined || failed.has(slug)) {
        if (post !== undefined || ours.length > 0) plan.foreign.push(slug);
        continue;
      }
      if (ours.length > 0) plan.leftBehind.push(slug);
    }
    for (const shelf of ours) {
      if (shelf.post && shelf.deletedAt >= shelf.post.created_at) {
        keepers.add(shelf.relay);
      }
    }
    if (failed.has(slug)) continue;

    const deletedAt = Math.max(0, ...here.map((shelf) => shelf.deletedAt));
    const freshTime = () => {
      const newest = Math.max(
        deletedAt,
        ...here.map((shelf) => shelf.post?.created_at ?? 0),
      );
      let at = Math.max(now, newest + 1);
      while (usedSeconds.has(at)) at += 1;
      usedSeconds.add(at);
      return at;
    };

    if (post === undefined) {
      const relays = ours
        .filter(
          (shelf) => shelf.post && shelf.deletedAt < shelf.post.created_at,
        )
        .map((shelf) => shelf.relay);
      if (relays.length === 0) continue;
      const template = buildDeletionEvent({
        pubkey,
        slug,
        ids: postIds(states, slug),
        now: new Date(freshTime() * 1000),
      });
      plan.withdrawn.push(slug);
      plan.sends.push({ type: "deletion", slug, relays, template });
      continue;
    }

    const lacking = here.filter((shelf) => !matches(shelf.post, post));
    const signed = here
      .flatMap((shelf) => (matches(shelf.post, post) ? [shelf.post] : []))
      .filter((event) => event !== undefined)
      .sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1))[0];
    const again: string[] = [];
    const anew: string[] = [];
    for (const shelf of lacking) {
      const limit = Math.max(shelf.post?.created_at ?? 0, deletedAt);
      const fits = signed !== undefined && signed.created_at > limit;
      (fits ? again : anew).push(shelf.relay);
    }
    if (signed !== undefined && again.length > 0) {
      plan.sends.push({ type: "post", slug, relays: again, event: signed });
    }
    if (anew.length > 0) {
      const template: EventTemplate = {
        kind: ARTICLE_KIND,
        created_at: freshTime(),
        tags: post.tags,
        content: post.content,
      };
      plan.sends.push({ type: "post", slug, relays: anew, template });
    }
  }
  plan.keepers = [...keepers];
  return plan;
}

/** The IDs of every version of this site's post of a slug that any relay returned. */
function postIds(states: readonly RelayState[], slug: string): string[] {
  const ids = states
    .flatMap((state) => state.posts)
    .filter((event) => tagValue(event, "d") === slug && isOurs(event))
    .map((event) => event.id);
  return [...new Set(ids)].sort();
}

/** How many relays have a post of the slug. */
function holders(here: readonly { post: NostrEvent | undefined }[]): number {
  return here.filter((shelf) => shelf.post !== undefined).length;
}

/** What {@link judgeNostr} finds. */
export type NostrOutcome = {
  /** Public articles that no relay holds as they should be. */
  missing: string[];
  /** Withdrawn articles that a relay still returns without having taken the request. */
  remaining: string[];
};

/**
 * Judges the delivery from what the relays held and what they accepted. A public article needs
 * one relay with the right post; a withdrawn one needs every relay that has it to have taken the
 * deletion request, whether the relay then deletes the post or not (NIP-09 does not force it).
 *
 * @param plan From {@link planNostr}.
 * @param accepted Tells whether a relay accepted a send of the plan.
 */
export function judgeNostr(
  plan: NostrPlan,
  accepted: (send: NostrSend, relay: string) => boolean,
): NostrOutcome {
  const taken = new Set(
    plan.sends
      .filter((send) => send.type === "post")
      .filter((send) => send.relays.some((relay) => accepted(send, relay)))
      .map((send) => send.slug),
  );
  return {
    missing: plan.published
      .filter(({ slug, held }) => !held && !taken.has(slug))
      .map(({ slug }) => slug),
    remaining: plan.sends
      .filter((send) => send.type === "deletion")
      .filter((send) => !send.relays.every((relay) => accepted(send, relay)))
      .map((send) => send.slug),
  };
}
