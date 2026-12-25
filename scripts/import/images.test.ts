import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { toSiteImage } from "./images";

/** A plain image of the given size. */
function plain(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: "#e8731a" },
  });
}

/** An animated image of two frames of different colors, 40 × 30 each unless a size is given. */
async function twoFrames(format: "gif" | "webp", width = 40, height = 30) {
  const frames = await Promise.all(
    ["#ff0000", "#0000ff"].map((background) =>
      sharp({ create: { width, height, channels: 3, background } })
        .png()
        .toBuffer(),
    ),
  );
  return sharp(frames, { join: { animated: true } })
    .toFormat(format)
    .toBuffer();
}

const LOCATION = {
  IFD0: { ImageDescription: "secret place" },
  IFD3: { GPSLatitudeRef: "N", GPSLatitude: "35/1 40/1 0/1" },
};

describe("toSiteImage", () => {
  it.each(["jpeg", "png", "avif"] as const)(
    "%s を WebP にする",
    async (format) => {
      const result = await toSiteImage(
        await plain(80, 60).toFormat(format).toBuffer(),
      );

      expect(await sharp(result).metadata()).toMatchObject({
        format: "webp",
        width: 80,
        height: 60,
      });
    },
  );

  it.each([
    ["横長", 3200, 800, 1600, 400],
    ["縦長", 800, 3200, 400, 1600],
  ])(
    "%s の大きな画像を、長辺 1600 px に縮める",
    async (_name, w, h, width, height) => {
      const result = await toSiteImage(await plain(w, h).png().toBuffer());

      expect(await sharp(result).metadata()).toMatchObject({ width, height });
    },
  );

  it("位置情報を含む EXIF を消し、向きを直す", async () => {
    const source = await plain(80, 60)
      .withExif(LOCATION)
      .withMetadata({ orientation: 6, exif: LOCATION })
      .jpeg()
      .toBuffer();
    expect((await sharp(source).metadata()).exif).toBeDefined();

    const result = await toSiteImage(source);

    const metadata = await sharp(result).metadata();
    expect(metadata).toMatchObject({ width: 60, height: 80 });
    expect(metadata.exif).toBeUndefined();
    expect(Buffer.from(result).includes("secret place")).toBe(false);
  });

  it("EXIF のある WebP も、作り直して EXIF を消す", async () => {
    const source = await plain(80, 60).withExif(LOCATION).webp().toBuffer();

    const result = await toSiteImage(source);

    expect((await sharp(source).metadata()).exif).toBeDefined();
    expect((await sharp(result).metadata()).exif).toBeUndefined();
  });

  it("もう縮めてある WebP は、同じバイト列のまま返す", async () => {
    const source = await plain(1600, 900).webp().toBuffer();

    expect(await toSiteImage(source)).toBe(source);
  });

  it.each(["gif", "webp"] as const)("動く %s の動きを残す", async (format) => {
    const result = await toSiteImage(await twoFrames(format));

    expect(await sharp(result, { animated: true }).metadata()).toMatchObject({
      format: "webp",
      pages: 2,
      pageHeight: 30,
    });
  });

  it("動く大きな GIF は、1 コマの長辺を 1600 px にする", async () => {
    const result = await toSiteImage(await twoFrames("gif", 2000, 1000));

    expect(await sharp(result, { animated: true }).metadata()).toMatchObject({
      pages: 2,
      width: 1600,
      pageHeight: 800,
    });
  });

  it.each([
    ["画像でないもの", async () => Buffer.from("not an image")],
    [
      "途中で切れた WebP",
      async () => {
        const noise = await sharp({
          create: {
            width: 300,
            height: 300,
            channels: 3,
            background: "#000000",
            noise: { type: "gaussian", mean: 128, sigma: 60 },
          },
        })
          .webp()
          .toBuffer();
        return noise.subarray(0, noise.length / 2);
      },
    ],
  ])("%s は失敗にする", async (_name, source) => {
    await expect(toSiteImage(await source())).rejects.toThrow();
  });
});
