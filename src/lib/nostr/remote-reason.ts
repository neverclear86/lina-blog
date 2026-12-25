/**
 * Returns the machine-readable word at the start of a reason that a relay or a remote signer
 * gave, such as `rate-limited` of `rate-limited: slow down` (NIP-01).
 *
 * The rest of the reason is dropped, because the other side writes it and may repeat what it was
 * sent, which must not reach logs.
 *
 * @param reason The reason as received.
 * @returns The word, or `no reason` when `reason` does not start with one.
 */
export function remoteReason(reason: string): string {
  return /^([a-z][a-z-]{0,29}):/.exec(reason)?.[1] ?? "no reason";
}
