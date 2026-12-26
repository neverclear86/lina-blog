/**
 * A request of NIP-46 (Nostr Connect) as text, and whether it is short enough to be sent. It is apart
 * from `nip46-message.ts`, so that a page that only asks for the length does not load the
 * cryptography.
 */

/**
 * The longest plaintext in bytes that NIP-44 allows, because its length prefix is 2 bytes.
 * The nostr-no-su bunker drops a request longer than 65536 bytes without an answer.
 */
export const MAX_PLAINTEXT_BYTES = 65535;

/** A NIP-46 request. `id` pairs it with its response. */
export type Nip46Request = {
  id: string;
  method: string;
  params: string[];
};

/** The JSON of a request, as the bunker decrypts it. */
export function requestPlaintext(request: Nip46Request): string {
  return JSON.stringify({
    id: request.id,
    method: request.method,
    params: request.params,
  });
}

/**
 * Tells whether a request fits in one NIP-46 request: whether its JSON is at most 65535 bytes,
 * the limit that `buildNip46Request` fails beyond.
 */
export function fitsNip46Request(request: Nip46Request): boolean {
  return (
    new TextEncoder().encode(requestPlaintext(request)).length <=
    MAX_PLAINTEXT_BYTES
  );
}
