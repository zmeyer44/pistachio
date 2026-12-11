import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import { chromeViewFromHash, type ChromeViewId } from "@pistachio/shell-contracts/chrome";
// (Each from its own module, not @pistachio/shell-ui's index: the index names App, and with it the whole shell — the
// store, the console, settings, onboarding — which a view over the pages would then evaluate to draw a handful of
// elements: 17 MB of JS heap in every one of them, measured 2026-12-09.)
import { setShellApi } from "@pistachio/shell-ui/api.js";
import { SurfaceProvider } from "@pistachio/shell-ui/surface.js";
import { ThemeRuntime } from "@pistachio/shell-ui/theme/ThemeRuntime.js";
import "./styles.css";

// The utility chrome views' own entry (chrome.html; main loads it under the `overlay-slim-entry` switch, and
// index.html — main.tsx, which mounts the same views for these hashes — without it). Each view is its own lazy chunk,
// so a view evaluates its own code alone.
const view = chromeViewFromHash(window.location.hash);
setShellApi(window.pistachio);

const BookmarkToastApp = React.lazy(() =>
  import("@pistachio/shell-ui/BookmarkToastApp.js").then((module) => ({ default: module.BookmarkToastApp })),
);
const NoticeApp = React.lazy(() => import("@pistachio/shell-ui/NoticeApp.js").then((module) => ({ default: module.NoticeApp })));
const NotchApp = React.lazy(() => import("@pistachio/shell-ui/NotchApp.js").then((module) => ({ default: module.NotchApp })));
const ShelfApp = React.lazy(() => import("@pistachio/shell-ui/ShelfApp.js").then((module) => ({ default: module.ShelfApp })));
const PipApp = React.lazy(() => import("@pistachio/shell-ui/PipApp.js").then((module) => ({ default: module.PipApp })));
const DragApp = React.lazy(() => import("@pistachio/shell-ui/DragApp.js").then((module) => ({ default: module.DragApp })));
const FindApp = React.lazy(() => import("@pistachio/shell-ui/FindApp.js").then((module) => ({ default: module.FindApp })));

if (view !== null) document.body.dataset["chromeView"] = view;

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
    // (The shell and the live share's room are index.html's and live-host.html's.)
    case "live-host":
    case null:
      return null;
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
