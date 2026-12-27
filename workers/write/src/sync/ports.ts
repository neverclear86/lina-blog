/**
 * The four things outside that the sync talks to: GitHub, the storage of the device, the screen,
 * and the clock. The rules of the sync use only these types, so that the random test can run them
 * against stand-ins that fail, answer late and die at any step.
 */

/** Why a request to GitHub did not give an answer that can be used. */
export type GitHubFailure =
  /** No answer: there is no network, or it took too long. What was asked may still have happened. */
  | { kind: "unreachable" }
  /** 401: the token is wrong, or has been deleted. */
  | { kind: "key" }
  /** 403: the token may not do this. */
  | { kind: "permission" }
  /** Too many requests. `until` is when to try again, in milliseconds of the epoch. */
  | { kind: "limit"; until: number }
  /** 404 of the repository itself: it does not exist, or the token cannot see it. */
  | { kind: "repository" }
  /** 404 in a repository that can be seen: the commit, the tree or the blob is not there. */
  | { kind: "missing" }
  /** 422. It has several reasons, so the caller looks at `main` before it decides what it means. */
  | { kind: "refused"; message: string }
  /** Anything else, such as a 500 or an answer in another form. */
  | { kind: "other"; status: number | null; message: string };

/** The answer of GitHub. No function of {@link GitHub} throws. */
export type GitHubResult<T> =
  { ok: true; value: T } | { ok: false; failure: GitHubFailure };

/** A file in the tree of a commit. */
export type TreeFile = {
  /** The path from the root of the repository. */
  path: string;
  sha: string;
  /** Whether it is a regular file, and not a symbolic link or a submodule. */
  regular: boolean;
};

/** One file of a new tree: its text, the SHA of a blob, or `null` to delete the file. */
export type TreeChange =
  { path: string; text: string } | { path: string; sha: string | null };

/** How a commit stands to another one that it is compared with. */
export type CommitOrder = "same" | "ahead" | "behind" | "diverged";

export type ListedCommit = {
  sha: string;
  message: string;
  /** When it was committed, in milliseconds of the epoch. */
  date: number;
};

export type CommitStatus = {
  context: string;
  state: "pending" | "success" | "failure" | "error";
  description: string;
  /** When it was written, in milliseconds of the epoch. */
  date: number;
};

/** The repository of the articles, through the API of GitHub. */
export type GitHub = {
  /** The commit that `main` points to. The answer can be up to a minute old. */
  readMain(): Promise<GitHubResult<string>>;
  /** The tree of a commit. */
  readCommit(commit: string): Promise<GitHubResult<{ tree: string }>>;
  /** Every file under a tree. */
  readTree(tree: string): Promise<GitHubResult<TreeFile[]>>;
  /** A blob as text, or `null` when it is not UTF-8. */
  readText(blob: string): Promise<GitHubResult<string | null>>;
  readBytes(blob: string): Promise<GitHubResult<Uint8Array>>;
  /** Uploads a file. GitHub deletes a blob that no commit uses after a while. */
  createBlob(bytes: Uint8Array): Promise<GitHubResult<string>>;
  /** Makes a tree from `base`, whose other files stay as they are. */
  createTree(
    base: string,
    changes: readonly TreeChange[],
  ): Promise<GitHubResult<string>>;
  createCommit(commit: {
    message: string;
    tree: string;
    parent: string;
  }): Promise<GitHubResult<string>>;
  /** Moves `main` forward to a commit. A commit that does not follow `main` is `refused`. */
  moveMain(commit: string): Promise<GitHubResult<null>>;
  /** How `to` stands to `from`: `ahead` when it contains `from`. */
  compare(from: string, to: string): Promise<GitHubResult<CommitOrder>>;
  /** The commits that `from` contains, itself first, 100 on a page. Pages start at 1. */
  listCommits(
    from: string,
    page: number,
  ): Promise<GitHubResult<ListedCommit[]>>;
  /** The newest status of each context of a commit. */
  readStatuses(commit: string): Promise<GitHubResult<CommitStatus[]>>;
};

/** The three texts that bring an article forward when its new version is on GitHub. */
export type Forward = {
  /** The text of the device that the sync read, normalized. `null` when there was none. */
  read: string | null;
  /** What the sync made of `read`. */
  sent: string | null;
  /**
   * The text that is on GitHub now, which becomes the base. It differs from `sent` in a published
   * article, whose changes wait on the device for the button.
   */
  base: string | null;
};

/** An article as the device holds it. A record is never changed, only replaced. */
export type StoredArticle = {
  slug: string;
  /** The text, or `null` when it was deleted here and GitHub does not know it yet. */
  text: string | null;
  /**
   * The normalized text that this device last saw on GitHub, or `null` when it saw none. The text
   * and the base are always written together: with only the base moved forward, the next sync would
   * take what others wrote for something that was deleted here.
   */
  base: string | null;
  /** What waits for the end of a conversion of Japanese. The article is not sent until then. */
  held: Forward | null;
  /** The article that this one is a copy of, made because the two could not be merged. */
  copyOf: string | null;
};

/** What a commit does to one article of the device once `main` contains it. */
export type SentArticle = Forward & {
  slug: string;
  /** The copy that keeps the text of this device, when the two clashed. */
  copy: { slug: string; text: string } | null;
  /**
   * The slug that the article has from this commit on. The article under that slug is in the same
   * list, as if it were new. A version of this page that does not know this field takes the two for
   * one article that was deleted and one that came, which loses nothing.
   */
  renamedTo?: string;
};

/** What a button does to an article. An update of a published article is `publish` too. */
export type ReleaseKind = "publish" | "withdraw";

/** A commit that `main` may or may not contain already. */
export type Sending = {
  commit: string;
  articles: SentArticle[];
  /** Set when a button made it, and not the sync. */
  release: {
    /** The slug that the article had when the button was pressed. */
    slug: string;
    kind: ReleaseKind;
  } | null;
};

/** The commit whose statuses tell how the last publication went. */
export type Watched = ListedCommit & {
  /** When this device first saw it, in milliseconds of the epoch. */
  seenAt: number;
  /** The commit from which it was looked for. */
  from: string;
};

/** What one transaction sees and changes. */
export type DeviceState = {
  articles: Map<string, StoredArticle>;
  /** The commit that the articles were last brought in line with. */
  at: string | null;
  sending: Sending | null;
  watched: Watched | null;
};

/** An image on the device. */
export type StoredImage = {
  /** Its name when it was added here, or the SHA of its blob when it was read from GitHub. */
  key: string;
  /** The SHA of its blob, or `null` when it has not been uploaded yet. */
  sha: string | null;
  /** Whether `main` contains it. Only then may the device drop it. */
  inMain: boolean;
};

/** The images that the device knows. */
export type ImageIndex = {
  /** The SHAs of the files next to each article, by slug and name, also of those deleted since. */
  files: Map<string, ReadonlyMap<string, string>>;
  images: Map<string, StoredImage>;
};

/**
 * Why nothing was written: another screen has become the one that writes, there is no room left, or
 * the storage does not work.
 */
export type StoreFailure = "not_owner" | "full" | "broken";

export type StoreResult<T> =
  { ok: true; value: T } | { ok: false; failure: StoreFailure };

/**
 * The storage of the device, which all its screens share. Only the screen that was opened last
 * writes: every function with an `owner` compares it, in the same transaction, with the number in
 * the storage, and writes nothing when they differ. A screen that only remembered being the owner
 * would, after being frozen for a while, write its old text over a newer one.
 *
 * No function throws.
 */
export type Store = {
  /**
   * Makes `owner` the screen that writes, and changes the articles in the same transaction.
   *
   * @param change Gets the previous owner too. See {@link Store.update}.
   */
  take<T>(
    owner: string,
    change: (state: DeviceState, previous: string | null) => T,
  ): Promise<StoreResult<T>>;
  /**
   * Reads articles, changes them and writes them in one transaction.
   *
   * @param slugs The articles that `change` needs. It can add others.
   * @param change Changes the maps and the fields of `state`. It is synchronous, because a
   *   transaction of IndexedDB ends as soon as something else is awaited. It is called at most
   *   once, and only by the owner; the transaction can still fail after it.
   */
  update<T>(
    owner: string,
    slugs: readonly string[] | "all",
    change: (state: DeviceState) => T,
  ): Promise<StoreResult<T>>;
  /**
   * Adds an article, whoever the owner is: a screen that has lost the storage saves what it has
   * not written yet in this way. An article that exists is never written over.
   */
  add(article: StoredArticle): Promise<StoreResult<null>>;

  /** The texts read from GitHub, by the SHA of their blobs. `null` is a file that is not UTF-8. */
  readTexts(): Promise<StoreResult<Map<string, string | null>>>;
  /** Adds texts, and drops those that `used` does not have. */
  writeTexts(
    owner: string,
    texts: ReadonlyMap<string, string | null>,
    used: ReadonlySet<string>,
  ): Promise<StoreResult<null>>;

  readImages(): Promise<StoreResult<ImageIndex>>;
  readImageBytes(key: string): Promise<StoreResult<Uint8Array | null>>;
  /** Adds an image, or changes what is known about it when `bytes` is `null`. */
  writeImage(
    owner: string,
    image: StoredImage,
    bytes: Uint8Array | null,
  ): Promise<StoreResult<null>>;
  /**
   * Adds the files that are next to the articles in `main`, and marks the images of this device
   * that are among them.
   */
  writeFiles(
    owner: string,
    files: ReadonlyMap<string, ReadonlyMap<string, string>>,
  ): Promise<StoreResult<null>>;
};

export type OpenArticle = { slug: string; text: string };

/**
 * Why another article takes the place of the open one.
 *
 * - `opened`: the author asked for it, or closed the article.
 * - `copied`: the text on the screen lives on as a copy. The body is the same, so that the cursor
 *   and a conversion go on; only the title and `published` differ.
 * - `renamed`: the same article with the same text has another slug now.
 * - `deleted`: the article was deleted on GitHub.
 * - `restored`: the storage refused a change that the screen had already shown.
 */
export type ShowReason =
  "opened" | "copied" | "renamed" | "deleted" | "restored";

/**
 * The screen. Its functions are called inside transactions, so they do their work at once. After
 * `replace` and `show`, `read` gives exactly the text that was passed.
 */
export type Screen = {
  /** The open article with the text as it is now, saved or not, or `null` when none is open. */
  read(): OpenArticle | null;
  /** Whether a conversion of Japanese is going on. The body is not touched until it is over. */
  isComposing(): boolean;
  /**
   * Replaces the text of the open article.
   *
   * @param part `fields` when only the frontmatter differs and the body is the one on the screen
   *   to the last character. `all` when the body differs too, or the frontmatter is broken.
   */
  replace(text: string, part: "fields" | "all"): void;
  /** Shows another article, or none. */
  show(article: OpenArticle | null, reason: ShowReason): void;
};

/** The clock and the dice. */
export type Clock = {
  /** Milliseconds of the epoch. */
  now(): number;
  /** Calls `callback` once after `ms`. Returns a function that cancels it. */
  after(ms: number, callback: () => void): () => void;
  /** A number that no other screen has. */
  newId(): string;
  /** A slug for a new article: the date in Japan and 6 random letters or digits. */
  newSlug(): string;
};
