/**
 * The backend contract, run against the in-memory fake: proves the suite
 * itself — its fixture, its expected inspection, its interaction cases —
 * before the desktop and the cloud browser run it against real pages.
 */

import { browserBackendContract } from "../src/testing/browser-backend-contract.js";
import { FakeBrowserBackend } from "./fake-backend.js";

const FIXTURE_URL = "http://fixture.test/backend.html";

browserBackendContract("in-memory fake", async () => new FakeBrowserBackend(), FIXTURE_URL);
