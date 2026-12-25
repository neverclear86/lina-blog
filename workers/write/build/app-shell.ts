import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

/** What `index.html` has in the place of the version. */
const VERSION_MARK = "%SHELL_VERSION%";

/** Files of `public/` that the host reads and does not serve. */
const NOT_SERVED = new Set(["_headers"]);

/**
 * Lets the page open without a network. It gives the service worker (`src/shell/sw.ts`) the list of
 * the files to keep, and writes the version of the page into `index.html`, `sw.js` and
 * `version.json`.
 *
 * The version is a hash of the files. With a time or a commit it would change on every deploy, and
 * the author would have to load the page again before publishing although nothing is different.
 */
export function appShell(): Plugin {
  let publicDir = "";
  return {
    name: "lina-app-shell",
    apply: "build",
    enforce: "post",
    applyToEnvironment: (environment) => environment.name === "client",
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const files = new Map<string, string | Uint8Array>();
        for (const entry of readdirSync(publicDir, {
          recursive: true,
          withFileTypes: true,
        })) {
          if (!entry.isFile()) continue;
          const path = join(entry.parentPath, entry.name);
          files.set(
            path.slice(publicDir.length + 1).replaceAll("\\", "/"),
            readFileSync(path),
          );
        }
        for (const [name, output] of Object.entries(bundle)) {
          files.set(
            name,
            output.type === "chunk" ? output.code : output.source,
          );
        }

        const hash = createHash("sha256");
        for (const name of [...files.keys()].sort()) {
          hash.update(`${name}\0`).update(files.get(name) ?? "");
        }
        const version = hash.digest("hex").slice(0, 12);

        const page = bundle["index.html"];
        const worker = bundle["sw.js"];
        if (page?.type !== "asset" || worker?.type !== "chunk") {
          this.error("index.html or sw.js is missing in the build.");
        }
        if (worker.imports.length > 0 || worker.dynamicImports.length > 0) {
          this.error("src/shell/sw.ts must not share a module with the page.");
        }
        const html = String(page.source);
        if (!html.includes(VERSION_MARK)) {
          this.error(`index.html has no ${VERSION_MARK}.`);
        }
        page.source = html.replace(VERSION_MARK, version);

        const kept = [...files.keys()]
          .filter((name) => name !== "sw.js" && !NOT_SERVED.has(name))
          // The host redirects /index.html to /.
          .map((name) => (name === "index.html" ? "/" : `/${name}`))
          .sort();
        const shell = JSON.stringify({ version, files: kept });
        worker.code = `self.SHELL=${shell};${worker.code}`;
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: `${JSON.stringify({ version })}\n`,
        });
      },
    },
  };
}
