/**
 * What a failure says on screen (store.ts's failureWords): main's own words. A rejection that crossed IPC arrives
 * as "Error invoking remote method '<channel>': Error: <what main said>", and the first part is the plumbing's.
 */

import { describe, expect, it } from "vitest";
import { setShellApi, type ShellApiBridge } from "../src/api";
import { failureWords, useAppStore } from "../src/store";

const UNREACHABLE = "control plane unreachable at https://api.example.test (fetch failed)";
const CROSSED = `Error invoking remote method 'pistachio:account-sign-in': Error: ${UNREACHABLE}`;

describe("failureWords", () => {
  it("keeps what main said and drops Electron's name for the call", () => {
    expect(failureWords(new Error(CROSSED))).toBe(UNREACHABLE);
    // (A rejection that was not an Error on main's side carries no "Error: ".)
    expect(failureWords(new Error("Error invoking remote method 'pistachio:tab-close': no such tab"))).toBe("no such tab");
  });

  it("leaves a failure of the shell's own as it is", () => {
    expect(failureWords(new Error("The two passwords do not match."))).toBe("The two passwords do not match.");
    expect(failureWords("offline")).toBe("offline");
    // Only at the start: a message that quotes the wrapper further in is somebody's own sentence.
    expect(failureWords(new Error(`Could not sign in (${CROSSED})`))).toBe(`Could not sign in (${CROSSED})`);
  });

  it("is what the sign-in screen is given when main cannot reach the account service", async () => {
    setShellApi({ signIn: () => Promise.reject(new Error(CROSSED)) } as unknown as ShellApiBridge);
    expect(await useAppStore.getState().signIn("ada@example.test", "correct horse battery")).toEqual({ ok: false, error: UNREACHABLE });
  });
});
