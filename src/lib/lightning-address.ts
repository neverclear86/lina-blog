import { bech32 } from "@scure/base";

/** The user of a Lightning address: the characters of LUD-16, and `+`, which it allows for tags. */
const USER = /^[a-z0-9._+-]+$/;

/** One part of a host name between the dots. */
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/** Longest host name in characters. */
const MAX_HOST_LENGTH = 253;

/**
 * Returns whether `host` is a host name on the public internet: two labels or more, the last of which
 * is not a number, so that an IP address is not one.
 */
function isHostName(host: string): boolean {
  const labels = host.split(".");
  return (
    host.length <= MAX_HOST_LENGTH &&
    labels.length >= 2 &&
    labels.every((label) => HOST_LABEL.test(label)) &&
    !/^\d+$/.test(labels.at(-1) ?? "")
  );
}

/**
 * Returns the link that opens a wallet to pay a Lightning address: `lightning:` and the LNURL
 * (LUD-01), which is the address of the payment service of LUD-16,
 * `https://<domain>/.well-known/lnurlp/<user>`, in bech32. An LNURL may be longer than the 90
 * characters of bech32.
 *
 * @param address The Lightning address, `user@domain`.
 * @returns The link in lowercase, `lightning:lnurl1…`.
 * @throws RangeError `Invalid Lightning address: <address>` when the user has a character that LUD-16
 *   does not allow, or the domain is not a host name.
 */
export function lightningUri(address: string): string {
  const [user = "", domain = "", ...rest] = address.split("@");
  if (rest.length > 0 || !USER.test(user) || !isHostName(domain)) {
    throw new RangeError(`Invalid Lightning address: ${address}`);
  }
  const url = `https://${domain.toLowerCase()}/.well-known/lnurlp/${user}`;
  const words = bech32.toWords(new TextEncoder().encode(url));
  return `lightning:${bech32.encode("lnurl", words, false)}`;
}

/**
 * Returns the text of the QR code of a Lightning address: {@link lightningUri} in uppercase, as LUD-01
 * recommends, which a QR code stores in its smaller alphanumeric mode.
 *
 * @throws RangeError The error of {@link lightningUri}.
 */
export function lightningQrText(address: string): string {
  return lightningUri(address).toUpperCase();
}
