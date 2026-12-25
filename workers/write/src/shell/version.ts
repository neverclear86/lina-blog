/** The version of the page that is open, or `null` when it was not built (`bun run dev:write`). */
export const pageVersion: string | null = (() => {
  const content = document.querySelector<HTMLMetaElement>(
    'meta[name="shell-version"]',
  )?.content;
  return content === undefined || content.startsWith("%") ? null : content;
})();

/** Starts keeping the page for use without a network. */
export async function registerShell(): Promise<void> {
  if (pageVersion === null || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
  } catch (error) {
    // The page works without it as long as there is a network.
    console.warn("The service worker could not be registered.", error);
  }
}

/**
 * Tells whether a newer version of the page has been deployed.
 *
 * @throws When the version cannot be read, such as without a network.
 */
export async function isOutdated(): Promise<boolean> {
  if (pageVersion === null) return false;
  const response = await fetch("/version.json", {
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`version.json: ${response.status}`);
  const { version } = (await response.json()) as { version: string };
  return version !== pageVersion;
}

/** Waits until a worker that is being installed is ready or has failed. */
function installed(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (worker.state !== "installing") resolve();
    };
    worker.addEventListener("statechange", check);
    check();
  });
}

/** Changes to the newest version and loads the page again. The text must be saved before. */
export async function loadNewest(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration !== undefined) {
    await registration.update();
    if (registration.installing !== null) {
      await installed(registration.installing);
    }
    const { waiting } = registration;
    if (waiting !== null) {
      const changed = new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          { once: true },
        );
      });
      waiting.postMessage("skip-waiting");
      // A window that no worker controls yet never gets the event.
      await Promise.race([
        changed,
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    }
  }
  location.reload();
}
