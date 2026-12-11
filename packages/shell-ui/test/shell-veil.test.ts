/**
 * What veils the chrome's own native views (ShellState.veiled, chrome/shell-host.tsx): a surface of the shell's over
 * the whole window. Main keeps the find bar, a floating video, the parked windows and the desk's nub out from over it
 * — they are views of their own, above everything the shell draws.
 */

import { afterEach, describe, expect, it } from "vitest";
import { shellStateOf, veiledOf } from "../src/chrome/shell-host";
import { useAppStore } from "../src/store";

const initial = useAppStore.getState();

afterEach(() => {
  useAppStore.setState(initial, true);
});

describe("veiledOf", () => {
  it("is down over the browser as it stands", () => {
    expect(veiledOf(useAppStore.getState())).toBe(false);
  });

  it("is up under the walkthrough and the sign-in screen, which take the whole window", () => {
    useAppStore.setState({ onboardingOpen: true });
    expect(veiledOf(useAppStore.getState())).toBe(true);
    // (What main is told.)
    expect(shellStateOf(useAppStore.getState()).veiled).toBe(true);
    useAppStore.setState({ onboardingOpen: false });
    expect(veiledOf(useAppStore.getState())).toBe(false);
  });
});
