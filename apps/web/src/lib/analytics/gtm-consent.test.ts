import { describe, it, expect, beforeEach, vi } from "vitest";

// Fresh import per test to avoid module caching issues
const consent = {} as {
  updateConsentState: typeof import("./gtm-consent").updateConsentState;
};

beforeEach(async () => {
  window.dataLayer = [];
  // The inline script of `tag-manager-scripts.tsx` defines the real one; this one pushes the same
  // arguments (as an array, since an ES module may not read `arguments`).
  window.gtag = (...args) => {
    window.dataLayer?.push(args as unknown as IArguments);
  };
  vi.resetModules();
  const mod = await import("./gtm-consent");
  consent.updateConsentState = mod.updateConsentState;
});

describe("updateConsentState", () => {
  it("pushes consent update with analytics_storage granted when true", () => {
    consent.updateConsentState(true);

    const pushed = window.dataLayer![0] as unknown as IArguments;
    expect(pushed[0]).toBe("consent");
    expect(pushed[1]).toBe("update");
    expect(pushed[2]).toEqual(
      expect.objectContaining({ analytics_storage: "granted" }),
    );
  });

  it("pushes consent update with analytics_storage denied when false", () => {
    consent.updateConsentState(false);

    const pushed = window.dataLayer![0] as unknown as IArguments;
    expect(pushed[0]).toBe("consent");
    expect(pushed[1]).toBe("update");
    expect(pushed[2]).toEqual(
      expect.objectContaining({ analytics_storage: "denied" }),
    );
  });

  it("does nothing, and creates no dataLayer, when the tag manager is absent", () => {
    delete window.dataLayer;
    delete window.gtag;

    consent.updateConsentState(true);

    expect(window.dataLayer).toBeUndefined();
  });
});
