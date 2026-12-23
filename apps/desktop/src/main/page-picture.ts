import type { NativeImage, Rectangle, WebContents } from "electron";

/**
 * How long a picture of a page is waited for where somebody is waiting on it
 * — the address bar, a menu, the tab switcher, a Glance closing: a page in
 * view answers in a few tens of milliseconds, a busy one in a few hundred,
 * and one that has not by now (it has stopped painting) is drawn as its
 * background instead. (A second, not less: what comes up over a page whose
 * picture was given up on comes up over a blank, and a page slow to draw is
 * commoner than one that never does.)
 */
export const PAGE_PICTURE_WAIT_MS = 1_000;
/** The same where nobody is: the desk's stills, a screenshot, what the agent looks at. */
export const PAGE_PICTURE_PATIENT_MS = 2_000;

/**
 * Whether a page has a document. Its address is empty until its first load
 * commits one: a page, or the error page of a load that failed. A load that
 * became a download, was answered with nothing (a 204) or went to another
 * app commits none, and one still waiting on its server has none yet — the
 * view then has no frame to take, and nothing asked of the page is answered
 * (capturePage and executeJavaScript never settle there). Whether there is
 * anything to show in it is another question (ManagedGlance's `shows`).
 */
export function hasDocument(contents: WebContents): boolean {
  return contents.getURL() !== "";
}

export interface PagePictureOptions {
  /** The part of the page to take, in its own coordinates; all of it by default. */
  rect?: Rectangle;
  /** Drawn for the picture without the page being told it is visible (no visibilitychange, no resumed video). */
  stayHidden?: boolean;
  /** How long the page has to answer (PAGE_PICTURE_WAIT_MS by default). */
  within?: number;
}

/**
 * A picture of a page as it is now, or null when there is none to have: the
 * page is gone, has no document, has nothing drawn, or did not answer in time.
 *
 * Every picture main takes of a page is taken here, because Electron's
 * capturePage is not to be awaited bare: on a page with no document it never
 * settles, and whatever waited on it — the address bar, which shows only once
 * the pages beneath it are pictured — then never happened, with nothing to
 * say why. (Until 2026-12-22 only a Glance's closing frame was bounded: ⌘L
 * over a tab still waiting on its server did nothing.)
 */
export async function pictureOf(contents: WebContents | undefined, options: PagePictureOptions = {}): Promise<NativeImage | null> {
  const taken = await pictureOrLate(contents, options);
  return taken === PICTURE_LATE ? null : taken;
}

/** What `pictureOrLate` answers for a page that has a document and did not hand over a picture in time. */
export const PICTURE_LATE = "late";

/**
 * `pictureOf`, for whoever has to tell a page that has nothing to show from
 * one that is showing something and did not say what in time: a screenshot,
 * where the first leaves what is beneath it in view and the second must not.
 */
export async function pictureOrLate(contents: WebContents | undefined, options: PagePictureOptions = {}): Promise<NativeImage | typeof PICTURE_LATE | null> {
  if (contents === undefined || contents.isDestroyed() || !hasDocument(contents)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const image = await Promise.race([
      contents.capturePage(options.rect, options.stayHidden === true ? { stayHidden: true } : undefined),
      new Promise<typeof PICTURE_LATE>((resolve) => {
        timer = setTimeout(() => resolve(PICTURE_LATE), options.within ?? PAGE_PICTURE_WAIT_MS);
      }),
    ]);
    if (image === PICTURE_LATE) return PICTURE_LATE;
    return image.isEmpty() ? null : image;
  } catch {
    // A view with no frame yet, a crashed page, no GPU: no picture.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
