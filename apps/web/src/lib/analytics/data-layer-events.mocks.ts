/**
 * The `window.dataLayer` entries a test cares about: `trackEvent` pushes a
 * reset function in front of every event, so drop the functions and keep the
 * events themselves. `track-event.test.ts` asserts the reset sequence itself.
 */
export const dataLayerEvents = () =>
  (window.dataLayer ?? []).filter((e) => typeof e !== "function");

/** `dataLayerEvents()` narrowed to the events of one name, in push order. */
export const dataLayerEventsNamed = (name: string) =>
  dataLayerEvents().filter(
    (e): e is Record<string, unknown> =>
      (e as Record<string, unknown>).event === name,
  );

/**
 * Stands in for `window.gtag`: the inline script of `tag-manager-scripts.tsx`
 * defines the real one, and this one pushes the same arguments onto
 * `dataLayer` (as an array, since an ES module may not read `arguments`).
 * A test deletes `window.gtag` afterwards.
 */
export const installGtag = () => {
  window.gtag = (...args) => {
    window.dataLayer?.push(args as unknown as IArguments);
  };
};
