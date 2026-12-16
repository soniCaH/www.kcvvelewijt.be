type TurnstileApi = NonNullable<Window["turnstile"]>;
type RenderOpts = Parameters<TurnstileApi["render"]>[1];

/**
 * Fakes Cloudflare's Turnstile script (`window.turnstile`), the third-party
 * edge under our real `TurnstileWidget`. With `autoToken` a render hands over
 * `token-0` and each reset a fresh single-use `token-<n>`, as the real widget
 * does once its challenge passes. Off, no token comes by itself: the test
 * hands one over with `token()` or fails the widget with `fail()`. The widget
 * only loads the script when `window.turnstile` is missing, so no `<script>`
 * is injected. A test pairs it with a site key (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`)
 * and deletes `window.turnstile` afterwards.
 */
export const installFakeTurnstile = ({ autoToken = true } = {}) => {
  const state: { opts: RenderOpts | undefined; resets: number } = {
    opts: undefined,
    resets: 0,
  };
  const rendered = (): RenderOpts => {
    if (!state.opts) throw new Error("The Turnstile widget is not rendered.");
    return state.opts;
  };
  window.turnstile = {
    render: (_el, opts) => {
      state.opts = opts;
      if (autoToken) opts.callback("token-0");
      return "widget-1";
    },
    remove: () => {
      state.opts = undefined;
    },
    reset: () => {
      state.resets += 1;
      if (autoToken) rendered().callback(`token-${state.resets}`);
    },
  };
  return {
    /** The widget passes its challenge with this token. */
    token: (token: string) => rendered().callback(token),
    /** The widget errors (Cloudflare's `error-callback`). */
    fail: () => rendered()["error-callback"]?.(),
    /** How often the form asked the widget for a fresh token. */
    resets: () => state.resets,
  };
};
