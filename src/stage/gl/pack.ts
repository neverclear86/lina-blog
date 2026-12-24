// Fetches and opens an asset file (header length as u32, gzipped header JSON, data).

/**
 * A transfer is cut when nothing arrives for this long (ms), so that a stuck one is not waited on
 * forever and is fetched again the next time it is needed.
 */
const STALL = 15000;

export const inflate = (b: Uint8Array<ArrayBuffer>) =>
  new Response(
    new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();

/**
 * urgent marks what the screen needs now. Prefetches are fetched at low priority so that they do
 * not overtake what is needed.
 */
export async function open<T>(
  url: string,
  urgent = false,
  signal?: AbortSignal,
) {
  const cut = new AbortController();
  let timer = 0;
  const alive = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => cut.abort(), STALL);
  };
  if (signal?.aborted) cut.abort();
  signal?.addEventListener("abort", () => cut.abort(), { once: true });
  alive();
  try {
    const r = await fetch(url, {
      signal: cut.signal,
      priority: urgent ? "high" : "low",
    });
    if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
    const parts: Uint8Array[] = [];
    let size = 0;
    for (const reader = r.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      parts.push(value);
      size += value.length;
    }
    const b = new Uint8Array(size);
    let o = 0;
    for (const p of parts) {
      b.set(p, o);
      o += p.length;
    }
    const n = new DataView(b.buffer).getUint32(0, true),
      head = b.subarray(4, 4 + n);
    return {
      head: JSON.parse(new TextDecoder().decode(await inflate(head))) as T,
      body: b.subarray(4 + n),
    };
  } finally {
    clearTimeout(timer);
  }
}
