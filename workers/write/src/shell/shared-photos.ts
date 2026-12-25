/** Where the service worker (sw.ts) puts the photos that Android shares with the page. */
const SHARED_CACHE = "shared-photos";

/** Reads the photos that wait to be put into an article. */
export async function sharedPhotos(): Promise<File[]> {
  // Opening a cache makes it.
  if (!("caches" in globalThis) || !(await caches.has(SHARED_CACHE))) return [];
  const cache = await caches.open(SHARED_CACHE);
  const photos: File[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (response === undefined) continue;
    const blob = await response.blob();
    const name = decodeURIComponent(response.headers.get("X-Name") ?? "");
    photos.push(new File([blob], name || "写真", { type: blob.type }));
  }
  return photos;
}

/** Forgets the shared photos, once they are in an article or the author does not want them. */
export async function clearSharedPhotos(): Promise<void> {
  await caches.delete(SHARED_CACHE);
}
