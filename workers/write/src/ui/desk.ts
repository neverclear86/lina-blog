/**
 * What the screens show and ask for. The part that saves and syncs is behind {@link Desk}, so that
 * the screens know nothing of GitHub or of the storage of the browser.
 */

import type { LateRelease } from "../sync/sync";

/** One article in the list. */
export type ArticleRow = {
  slug: string;
  /** Empty when the article has no title yet. */
  title: string;
  /** Whether the frontmatter cannot be read. The title is then the line as it is written. */
  broken: boolean;
  /** Whether the version on GitHub is public. The buttons go by this, not by the text on screen. */
  published: boolean;
  /** Public, with changes on this device that are not out yet. */
  changed: boolean;
  /** A draft with changes that are not on GitHub yet. */
  unsent: boolean;
  /** A button was pressed and its answer did not arrive. It is asked for in the next sync. */
  checking: boolean;
  /** The series that it is a part of, or empty. */
  series: string;
  /** The date of publishing, or the day in the slug. */
  date: Date | null;
};

/** Why nothing can be saved or sent at the moment. */
export type Trouble =
  /** Another window of this device was opened later. Only one may save. */
  | { kind: "elsewhere" }
  /** The browser has no room left. What is typed now is only on the screen. */
  | { kind: "full" }
  /** The browser cannot save at all, for example in a private window. */
  | { kind: "broken" }
  /** The key does not work any more. */
  | { kind: "key" }
  /** The key may not do what is needed. */
  | { kind: "permission" }
  /** The repository is not visible with this key. */
  | { kind: "repository" }
  /** The commit that was last seen is gone, so the repository was made anew. */
  | { kind: "rebuilt" }
  /** GitHub asks to wait. */
  | { kind: "limit"; until: Date }
  | { kind: "offline" }
  | { kind: "other"; message: string };

/** The result of the last publishing for one of the places. */
export type PlaceResult = {
  place: "site" | "nostr" | "zenn";
  state: "working" | "done" | "failed" | "unknown";
  message: string;
};

export type DeskState = {
  /** Whether there is a key for GitHub on this device. */
  connected: boolean;
  syncing: boolean;
  /** How many articles are not on GitHub as they are here, without the changes to public ones. */
  unsent: number;
  trouble: Trouble | null;
  /** The last publishing, or `null` when nothing was ever published. */
  publication: Publication | null;
  /**
   * What became of a button whose answer had not arrived, as found out by the last sync. The same
   * object until the next sync.
   */
  late: LateRelease | null;
};

export type Publication = {
  /** Another one for every publishing. */
  id: string;
  results: PlaceResult[];
};

export type ButtonKind = "publish" | "update" | "withdraw";

/** What goes out, as it was checked last. */
export type Checked = {
  /** The slug under which it goes out. The day in it can still change until it is confirmed. */
  slug: string;
  text: string;
  /** The text that is out now. Empty when the article is a draft. */
  publicText: string;
  /** Why it cannot go out as it is. */
  problems: string[];
  /** Things to know that do not stop it. */
  notes: string[];
};

/**
 * What is to be confirmed before a button takes effect. Nothing is synced until it is confirmed or
 * cancelled, one of which has to happen.
 */
export type Proposal = {
  checked: Checked;
  /** Checks the article on the screen again, after a field of it was changed in the dialog. */
  recheck(): Checked;
  confirm(): Promise<Outcome>;
  /** Does nothing after `confirm`. */
  cancel(): void;
};

export type Preparation =
  { ok: true; proposal: Proposal } | { ok: false; reasons: string[] };

/** What came of a button after it was confirmed. */
export type Outcome =
  | {
      state: "sent";
      /** The slug that the article has now, when it got another one. */
      renamedTo?: string;
    }
  /** The answer did not arrive. The next sync finds out. */
  | { state: "checking" }
  | { state: "stopped"; reasons: string[] };

export type Desk = {
  rows(): ArticleRow[];
  state(): DeskState;
  /** Calls back after rows or state have changed. */
  subscribe(listener: () => void): () => void;

  /**
   * Saves the open article and shows another one, or none.
   *
   * @returns Whether it was shown. It is not when there is no such article.
   */
  open(slug: string | null): Promise<boolean>;
  /** Makes an article and shows it. */
  create(): Promise<boolean>;
  /**
   * Removes the open article, which is not out, and closes it.
   *
   * @param seen Its text when the author was asked. Nothing is done when it has changed since.
   * @returns Why it could not be done, or `null`.
   */
  remove(slug: string, seen: string): Promise<string | null>;
  /** The text on the screen has changed. The desk reads it from the screen when it saves. */
  typed(): void;
  /** A conversion of Japanese is over. */
  compositionEnded(): void;
  /** Saves what is on the screen now. */
  save(): Promise<void>;

  addPhoto(photo: Blob): Promise<string>;
  loadPhoto(slug: string, name: string): Promise<Blob | null>;

  /**
   * Syncs and checks the open article before a button takes effect. It stops when `slug` is not the
   * open one any more, or when it has been published or withdrawn since the button was shown.
   */
  prepare(slug: string, kind: ButtonKind): Promise<Preparation>;
  /**
   * Drops the changes of this device to the open article, which is out.
   *
   * @param seen Its text when the author was asked. Nothing is done when it has changed since.
   * @returns Why it could not be done, or `null`.
   */
  revert(slug: string, seen: string): Promise<string | null>;
  /** Runs the publishing again without a change. */
  retry(): Promise<Outcome>;

  syncNow(): void;
  /**
   * Makes this window the one that saves. It is called before anything else, and when the author
   * wants to go on here after another window was opened.
   */
  takeOver(): Promise<void>;
  /** Answers {@link Trouble} `rebuilt`: send what is on this device, or take what is on GitHub. */
  resolveRebuilt(keep: "device" | "github"): Promise<void>;

  /** Tries a key and keeps it when it can do everything. */
  connect(repository: string, key: string): Promise<ConnectResult>;
  repository(): string;
  /** Whether the browser promises not to clear the storage by itself. */
  persisted(): Promise<boolean>;
};

export type ConnectResult = { ok: true } | { ok: false; reasons: string[] };
