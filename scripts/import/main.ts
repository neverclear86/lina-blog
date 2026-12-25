/**
 * Entry of `bun run import:articles`: prints the report as one line of JSON on stdout and what
 * happened with each article on stderr.
 *
 * It runs with Node.js, because Bun of the Nix shell cannot load sharp: it does not find
 * `libstdc++`. Node.js reads the TypeScript itself and needs `.ts` in every import of a file.
 */

import { fileURLToPath } from "node:url";
import { importCommand } from "./run.ts";

const { output, exitCode } = await importCommand(
  process.argv.slice(2),
  fileURLToPath(new URL("../../", import.meta.url)),
  (line) => process.stderr.write(`${line}\n`),
);
process.stdout.write(output);
process.exitCode = exitCode;
