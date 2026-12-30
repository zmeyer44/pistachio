import { describe, expect, it } from "vitest";
import { featuresIn, SIDEBAR_REGIONS } from "../src/chrome/manifest";

describe("chrome manifest", () => {
  it("puts each region's features where the sidebar draws them", () => {
    expect(featuresIn("toolbar").map((feature) => feature.id)).toEqual(["navigation", "sidebarPin"]);
    expect(featuresIn("address").map((feature) => feature.id)).toEqual(["address"]);
    expect(featuresIn("favorites").map((feature) => feature.id)).toEqual(["favorites"]);
    expect(featuresIn("tabs").map((feature) => feature.id)).toEqual(["tabs"]);
    // A screen share's card sits at the foot of the dock, under the media
    // stack, so the stack's fan-out never covers it.
    expect(featuresIn("media").map((feature) => feature.id)).toEqual(["media", "screenShare"]);
    // The footer: the menu (the Profile's avatar) at its start — a region of
    // its own, the double sidebar's rail foot — then the pills: the sync pill
    // (empty unless sync is stuck or a cloud run is on), the downloads chip
    // (empty until something is downloaded), then the update pill (empty
    // until a release is available).
    expect(featuresIn("profile").map((feature) => feature.id)).toEqual(["menu"]);
    expect(featuresIn("footer").map((feature) => feature.id)).toEqual(["sync", "downloads", "update"]);
  });

  it("gives each feature an order unique within its region", () => {
    for (const region of SIDEBAR_REGIONS) {
      const orders = featuresIn(region).map((feature) => feature.order);
      expect(new Set(orders).size).toBe(orders.length);
    }
  });
});
