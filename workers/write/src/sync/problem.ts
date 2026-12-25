import type {
  GitHubFailure,
  GitHubResult,
  StoreFailure,
  StoreResult,
} from "./ports";

/** What stopped an operation: GitHub or the storage of the device. */
export type Problem =
  | { from: "github"; failure: GitHubFailure }
  | { from: "storage"; failure: StoreFailure };

/**
 * Ends an operation of many steps at the step that failed. It stays inside the sync: every function
 * that the screen calls catches it with {@link problemOf}.
 */
export class Interrupted extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(
      `The ${problem.from} failed: ${typeof problem.failure === "string" ? problem.failure : problem.failure.kind}`,
    );
    this.problem = problem;
  }
}

/** The value of an answer of GitHub. @throws {Interrupted} When it failed. */
export function answered<T>(result: GitHubResult<T>): T {
  if (result.ok) return result.value;
  throw new Interrupted({ from: "github", failure: result.failure });
}

/** The value of a transaction. @throws {Interrupted} When it failed. */
export function stored<T>(result: StoreResult<T>): T {
  if (result.ok) return result.value;
  throw new Interrupted({ from: "storage", failure: result.failure });
}

/** The problem that ended an operation. @throws `error` itself when it is something else. */
export function problemOf(error: unknown): Problem {
  if (error instanceof Interrupted) return error.problem;
  throw error;
}
