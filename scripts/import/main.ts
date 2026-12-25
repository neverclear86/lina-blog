/**
 * Entry of `bun run import:articles`: prints the report as one line of JSON on stdout and what
 * happened with each article on stderr.
 */

import { fileURLToPath } from "node:url";
import { importCommand } from "./run";

const { output, exitCode } = await importCommand(
  process.argv.slice(2),
  fileURLToPath(new URL("../../", import.meta.url)),
  (line) => process.stderr.write(`${line}\n`),
);
process.stdout.write(output);
process.exitCode = exitCode;
