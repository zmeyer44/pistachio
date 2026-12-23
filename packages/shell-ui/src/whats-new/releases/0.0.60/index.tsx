import { picture, scene, type WhatsNewRelease } from "../../types";
import { GlanceScene, KeptScene, QuickerScene } from "./scenes";

/**
 * 0.0.60: the release that made saving safe and slow pages harmless, and the
 * first to tell its own news. Three scenes (./scenes.tsx) and one pair of
 * pictures of the real update dialog, taken from the app in a light and a
 * dark window.
 */
const release: WhatsNewRelease = {
  version: "0.0.60",
  features: [
    {
      id: "kept",
      title: "Nothing open gets lost",
      body: "Your tabs, spaces and Profiles are now saved in full before the old copy is replaced, with a spare kept beside it. A crash in the middle of a save no longer costs you what you had open.",
      art: scene(KeptScene),
    },
    {
      id: "quicker",
      title: "Quicker when pages are slow",
      body: "The address bar opens at once, even over a page still waiting on its server. And while a crowd of tabs loads, the sidebar does about half the work it did.",
      art: scene(QuickerScene),
    },
    {
      id: "glance",
      title: "A Glance knows when it is a download",
      body: "A link that turns out to be a file no longer leaves an empty Glance behind: it closes itself and the file downloads. Downloads also work again in a window opened after the last one was closed.",
      art: scene(GlanceScene),
    },
    {
      id: "updates",
      title: "Updates say what they bring",
      body: "The update dialog now tells you in a sentence what a release brings before you install it. This page tells the rest afterwards, and you can find it again in Settings → About.",
      art: picture(new URL("./update-dialog.png", import.meta.url).href, "The update dialog, with a sentence under the version saying what the update brings.", {
        dark: new URL("./update-dialog-dark.png", import.meta.url).href,
      }),
    },
  ],
};

export default release;
