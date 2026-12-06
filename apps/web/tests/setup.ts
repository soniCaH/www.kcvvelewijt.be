import "@testing-library/jest-dom";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// Mock next/font/google — font loaders are build-time only, not available in Vitest
vi.mock("next/font/google", () => ({
  Montserrat: () => ({ variable: "--font-montserrat" }),
  IBM_Plex_Mono: () => ({ variable: "--font-ibm-plex-mono" }),
}));

// `draftMode()` throws outside a Next request scope, which is where every unit
// test runs. Default it to "preview off" so any test that reaches `fetchGroq`
// reads the published perspective; a test of preview mode mocks it itself.
vi.mock("next/headers", () => ({
  draftMode: async () => ({ isEnabled: false }),
}));

// `trackEvent` pushes only onto an existing `window.dataLayer`. Every test gets
// a fresh one, so a test reads what the real `trackEvent` pushed through
// `dataLayerEvents()` (#3944 rule 1) and an event never leaks to the next test.
beforeEach(() => {
  if (typeof window !== "undefined") window.dataLayer = [];
});

// Cleanup after each test
afterEach(() => {
  cleanup();
});

// Mock environment variables for tests
process.env.NEXT_PUBLIC_TYPEKIT_ID = "cvo5raz";
process.env.KCVV_API_URL = "http://localhost:8787";
process.env.BFF_SHARED_SECRET = "test-bff-shared-secret";
process.env.NEXT_PUBLIC_SANITY_PROJECT_ID = "test-project";
process.env.NEXT_PUBLIC_SANITY_DATASET = "production";
