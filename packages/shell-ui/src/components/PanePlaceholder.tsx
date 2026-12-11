import type { ReactNode } from "react";
import type { BrowserTabInfo } from "@pistachio/shell-contracts/ipc";
import { displayHost } from "../lib/url";
import { Favicon } from "./Favicon";

/**
 * What a pane shows until its page is on screen: the tab's favicon, large and
 * pulsing, stacked over a caption. The favicon and caption are one column that
 * is centered as a block — centering a caption on its own puts it inside the
 * favicon. Desktop shows it while a sleeping tab wakes; the web's panes show
 * it until their first paint, which covers the wake too.
 *
 * `unseen`: a live page's native view lies over it (a desk window at rest, its
 * page up), so no one sees it. Marked, so its endless pulse can be stopped
 * there (main/shell-perf-css.ts): an animation nobody sees still has the
 * window's compositor draw a frame on every refresh, the GPU process's and
 * WindowServer's work with it, for as long as the window is open.
 */
export function PanePlaceholder({ tab, children, unseen = false }: { tab: BrowserTabInfo; children: ReactNode; unseen?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <span className="animate-pulse-dot" data-unseen={unseen ? "" : undefined}>
        <Favicon
          src={tab.faviconUrl}
          seed={displayHost(tab.url) || tab.title || "•"}
          className="size-16 rounded-2xl text-[28px] shadow-menu"
        />
      </span>
      {children}
    </div>
  );
}
