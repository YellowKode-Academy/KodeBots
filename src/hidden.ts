// What a job waits for on the stage. The browser stops animations while the window is minimised or
// covered, so a job that waited for a walk to end would stay unfinished until somebody looked at it:
// its bot busy, its requests to the owner unsaid.

type Page = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>;

/** Waits for a scene to play out, or for nobody to be watching it, whichever comes first. */
export function played(scene: Promise<unknown>, page: Page = document): Promise<void> {
  if (page.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    const end = () => {
      page.removeEventListener('visibilitychange', look);
      resolve();
    };
    const look = () => void (page.hidden && end());
    page.addEventListener('visibilitychange', look);
    scene.then(end, end);
  });
}
