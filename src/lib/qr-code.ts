import { encode } from "uqr";

/** The blank modules around a QR code, which its standard asks for. */
const QUIET_ZONE = 4;

/** A QR code to draw in an SVG whose `viewBox` is `0 0 <size> <size>`. */
export interface QrCode {
  /** Modules on a side, with the blank ones around the code. */
  size: number;
  /** The `d` of one `<path>` that fills the dark modules, one rectangle for each run in a row. */
  path: string;
}

/** Returns the QR code of `text`, at the error correction level M. */
export function qrCode(text: string): QrCode {
  const { size, data } = encode(text, { ecc: "M", border: QUIET_ZONE });
  const path = data
    .flatMap((row, y) => {
      const modules = row.map((dark) => (dark ? "1" : "0")).join("");
      return [...modules.matchAll(/1+/g)].map(
        ({ index, 0: { length } }) => `M${index} ${y}h${length}v1h-${length}z`,
      );
    })
    .join("");
  return { size, path };
}
