/**
 * Entry of `bun run deliver`: prints the result of `deliverCommand` as one line of JSON on
 * stdout and exits with its code. The log for people goes to stderr.
 */
import { deliverCommand } from "./run";

const { output, exitCode } = await deliverCommand(
  process.argv.slice(2),
  process.env,
);
// Exits here, because a relay that does not answer the closing of a connection would keep the
// process waiting.
process.stdout.write(output, () => process.exit(exitCode));
