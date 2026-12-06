// GTM reads an `arguments` object pushed to the dataLayer, which lint (`prefer-rest-params`) keeps out
// of a module. The consent-default inline script (`tag-manager-scripts.tsx`) defines `window.gtag` with
// that one line, so this calls it. Absent in preview mode, where no `dataLayer` exists on purpose (#3619).
export const updateConsentState = (analyticsGranted: boolean): void => {
  window.gtag?.("consent", "update", {
    analytics_storage: analyticsGranted ? "granted" : "denied",
  });
};
