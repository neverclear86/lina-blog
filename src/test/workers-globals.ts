import { vi } from "vitest";

/**
 * Puts stand-ins for the globals of the Workers runtime (`src/types/workers-globals.d.ts`) in
 * place, because the tests run in Node. `vi.unstubAllGlobals()` takes them away again.
 */
export function stubWorkersGlobals(): void {
  vi.stubGlobal("IdentityTransformStream", TransformStream);
  vi.stubGlobal("scheduler", {
    wait: (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
}
