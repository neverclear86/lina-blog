import { openDesk } from "./desk";
import { registerShell } from "./shell/version";
import { App } from "./ui/app";

/**
 * Fits the page to what the keyboard leaves. Chrome shrinks the page by itself
 * (`interactive-widget` in index.html); Safari only draws the keyboard over it.
 */
function fitAboveKeyboard(viewport: VisualViewport): void {
  // A page that is zoomed in shows less of itself, but it has not become smaller.
  if (viewport.scale !== 1) return;
  document.documentElement.style.setProperty(
    "--height",
    `${viewport.height}px`,
  );
  scrollTo(0, 0);
}

const viewport = window.visualViewport;
if (viewport !== null) {
  const fit = () => fitAboveKeyboard(viewport);
  viewport.addEventListener("resize", fit);
  viewport.addEventListener("scroll", fit);
}

const root = document.createElement("div");
root.className = "app";
document.body.append(root);

void new App(root, openDesk).start();
void registerShell();
