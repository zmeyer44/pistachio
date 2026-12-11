import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import { chromeViewFromHash, type ChromeViewId } from "@pistachio/shell-contracts/chrome";
import type { LiveHostApi } from "@pistachio/shell-contracts/live-share";
import { App as ShellApp, setShellApi, SurfaceProvider, ThemeRuntime } from "@pistachio/shell-ui";
import { shellPerf } from "@pistachio/shell-ui/lib/perf.js";
import { liveHostBridge } from "./live-host-bridge";
import "./styles.css";

const view = chromeViewFromHash(window.location.hash);

// The desktop's entry (docs/web-browser-design.md §3.2): it names the bridge
// and the surface, and the shell itself lives in @pistachio/shell-ui, where
// the web app mounts the same tree over streamed panes. The live share's
// room window has a preload of its own, the room's members alone.
setShellApi(view === "live-host" ? liveHostBridge(window.pistachio as unknown as LiveHostApi) : window.pistachio);

// The same bundle serves the shell window and the utility chrome views above
// its native tab views: drag capture, find-in-page, the bookmark card, the
// notice stack, and the desk's notch and shelf over a live page (main/chrome-view.ts).
// Each loads this page with the hash that names it (@pistachio/shell-contracts/chrome).
// Each view is its own lazy chunk, so a utility page never evaluates the
// shell's code (the store, the console, settings, onboarding) and the shell
// never evaluates theirs. React itself is the shared vendor chunk
// (electron.vite.config.ts).
const App = React.lazy(() =>
  import("@pistachio/shell-ui/App.js").then((module) => ({ default: module.App })),
);
const BookmarkToastApp = React.lazy(() =>
  import("@pistachio/shell-ui/BookmarkToastApp.js").then((module) => ({
    default: module.BookmarkToastApp,
  })),
);
const NoticeApp = React.lazy(() =>
  import("@pistachio/shell-ui/NoticeApp.js").then((module) => ({ default: module.NoticeApp })),
);
const NotchApp = React.lazy(() =>
  import("@pistachio/shell-ui/NotchApp.js").then((module) => ({ default: module.NotchApp })),
);
const ShelfApp = React.lazy(() =>
  import("@pistachio/shell-ui/ShelfApp.js").then((module) => ({ default: module.ShelfApp })),
);
const PipApp = React.lazy(() =>
  import("@pistachio/shell-ui/PipApp.js").then((module) => ({ default: module.PipApp })),
);
const DragApp = React.lazy(() =>
  import("@pistachio/shell-ui/DragApp.js").then((module) => ({ default: module.DragApp })),
);
const FindApp = React.lazy(() =>
  import("@pistachio/shell-ui/FindApp.js").then((module) => ({ default: module.FindApp })),
);
// The live share's room, in a window of its own over the browser's (main/live/live-host-window.ts).
const LiveHostApp = React.lazy(() =>
  import("@pistachio/shell-ui/LiveHostApp.js").then((module) => ({ default: module.LiveHostApp })),
);

if (view !== null) document.body.dataset["chromeView"] = view;

// The shell itself, mounted as it is rather than through React.lazy (perfFlag "shell-direct-mount"): this entry has
// already evaluated it (the index above names App), but a lazy root under the <Suspense> below first commits the empty
// fallback, and React 19 then holds the content back until 300 ms after that fallback (FALLBACK_THROTTLE_MS, so that
// reveals do not flash): measured 2026-12-09, the shell's main thread sat idle ~280 ms at every launch and reload, the
// window up and empty, before the chrome's first commit.
const directMount = view === null && shellPerf("shell-direct-mount", true);

function Root({ view }: { view: ChromeViewId | null }) {
  switch (view) {
    case "drag":
      return <DragApp />;
    case "find":
      return <FindApp />;
    case "bookmark":
      return <BookmarkToastApp />;
    case "notice":
      return <NoticeApp />;
    case "notch":
      return <NotchApp />;
    case "notch-fan":
      return <NotchApp fan />;
    case "notch-picture":
      return <NotchApp picture />;
    case "notch-buttons":
      return <NotchApp buttons />;
    case "shelf":
      return <ShelfApp />;
    case "pip":
      return <PipApp />;
    case "live-host":
      return <LiveHostApp />;
    case null:
      return directMount ? <ShellApp /> : <App />;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <SurfaceProvider value={{ kind: "native" }}>
      <ThemeRuntime />
      <Suspense fallback={null}>
        <Root view={view} />
      </Suspense>
    </SurfaceProvider>
  </React.StrictMode>,
);
