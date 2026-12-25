import type { Desk } from "./desk";
import type {
  Clock,
  CommitStatus,
  GitHub,
  ListedCommit,
  Watched,
} from "./ports";
import { answered, stored } from "./problem";

/** A run that has given no result after this time has failed. It is stopped after 10 minutes. */
const RESULT_WITHIN_MS = 30 * 60_000;
/** How long GitHub keeps the statuses, as the setup of the repository sets it. */
const STATUSES_KEPT_MS = 400 * 24 * 60 * 60_000;

/** GitHub starts no workflow for a push whose last commit has this in its message. */
const SKIP = "[skip ci]";
const PAGE = 100;

export const DESTINATIONS = ["site", "nostr", "zenn"] as const;
export type Destination = (typeof DESTINATIONS)[number];

/**
 * How it went at one destination.
 *
 * - `working`: the workflow is running or about to start.
 * - `done`: it is out. `description` can have something the author should know.
 * - `failed`: `description` says why, or is empty when there was no answer in time.
 * - `unknown`: the commit is older than the statuses that GitHub keeps.
 */
export type Delivery = {
  state: "working" | "done" | "failed" | "unknown";
  description: string;
  /** The page of the run on GitHub. */
  url: string | null;
};

/** How the last publication went. */
export type Publication = {
  commit: string;
  /** The first line of its message: the slug, when the editor made it. */
  subject: string;
  /** `failed` when one failed, or else `working` when one is running. */
  state: Delivery["state"];
  destinations: Record<Destination, Delivery>;
};

function judge(
  status: CommitStatus | undefined,
  watched: Watched,
  now: number,
): Delivery {
  if (status === undefined) {
    // The time of the commit does not tell when the workflow was started: it can be a commit of
    // yesterday that was pushed just now.
    const late = now - watched.seenAt > RESULT_WITHIN_MS;
    const old = now - watched.date > STATUSES_KEPT_MS;
    const state = old ? "unknown" : late ? "failed" : "working";
    return { state, description: "", url: null };
  }
  const { description, url, date } = status;
  if (status.state === "success") return { state: "done", description, url };
  if (status.state !== "pending") return { state: "failed", description, url };
  return now - date > RESULT_WITHIN_MS
    ? { state: "failed", description: "", url }
    : { state: "working", description, url };
}

/** Puts the statuses of a commit together. */
export function readPublication(
  watched: Watched,
  statuses: readonly CommitStatus[],
  now: number,
): Publication {
  const at = (context: Destination) =>
    judge(
      statuses.find((status) => status.context === context),
      watched,
      now,
    );
  const destinations = {
    site: at("site"),
    nostr: at("nostr"),
    zenn: at("zenn"),
  };
  const states = DESTINATIONS.map((name) => destinations[name].state);
  const order = ["failed", "working", "unknown", "done"] as const;
  return {
    commit: watched.sha,
    subject: watched.message.split("\n")[0] ?? "",
    state: order.find((state) => states.includes(state)) ?? "done",
    destinations,
  };
}

/**
 * Finds the commit that the workflow writes its statuses to: the newest without `[skip ci]`. Drafts
 * are saved on top of it all the time, so the newest commit is not the one.
 */
async function findWatched(
  github: GitHub,
  from: string,
  known: Watched | null,
  now: number,
): Promise<Watched | null> {
  const watch = ({ sha, message, date }: ListedCommit): Watched => ({
    sha,
    message,
    date,
    seenAt: now,
    from,
  });
  for (let page = 1; ; page++) {
    const commits = answered(await github.listCommits(from, page));
    for (const commit of commits) {
      // What lies before was looked through the last time.
      if (known && (commit.sha === known.from || commit.sha === known.sha)) {
        return { ...known, from };
      }
      if (!commit.message.includes(SKIP)) return watch(commit);
    }
    if (commits.length < PAGE) return null;
  }
}

/**
 * Reads how the last publication went.
 *
 * @returns `null` when nothing has been published yet, or nothing has been synced.
 * @throws {Interrupted}
 */
export async function checkPublication(options: {
  github: GitHub;
  desk: Desk;
  clock: Clock;
}): Promise<Publication | null> {
  const { github, desk, clock } = options;
  const device = stored(
    await desk.update([], ({ at, watched }) => ({ at, watched })),
  );
  // The commit of the last sync, because `main` may be answered from a minute ago.
  if (device.at === null) return null;
  let { watched } = device;
  if (watched?.from !== device.at) {
    watched = await findWatched(github, device.at, watched, clock.now());
    stored(
      await desk.update([], (state) => {
        state.watched = watched;
      }),
    );
  }
  if (watched === null) return null;
  const statuses = answered(await github.readStatuses(watched.sha));
  return readPublication(watched, statuses, clock.now());
}
