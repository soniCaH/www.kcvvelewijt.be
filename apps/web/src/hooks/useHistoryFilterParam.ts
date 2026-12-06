import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  narrowParam,
  readParam,
  writeHistoryFilterParam,
  type SetFilterParam,
} from "./filterParam";

export interface UseHistoryFilterParamOptions<T extends string> {
  /** The value that means "no filter" — deleted from the querystring rather
   *  than round-tripped as an explicit param, and this hook's return value
   *  whenever the param is absent or fails to narrow against `values`. */
  fallback: T;
  /** Pathname this hook reads/writes, e.g. `"/evenementen"`. */
  route: string;
  /** Hash appended on every write, unless a call to the setter overrides it. */
  hash?: string;
  /** The value to render on the FIRST render, before the mount effect has read
   *  the URL — for a `force-dynamic` route whose server already knows the
   *  query string, so a deep link does not paint `fallback` and then flip.
   *  Narrowed against `values` (it comes from an untrusted query string);
   *  anything unrecognised falls back to `fallback`. */
  initial?: string;
}

/**
 * `useHistoryFilterParam` — one `[value, setValue]` pair for a single-select
 * filter chip row whose active facet lives in a `?<name>=` URL param,
 * written via `window.history.pushState` + a `popstate` listener instead of
 * the router (#2779, split from `useFilterParam` per #2783 review finding 2).
 *
 * Never calls `useSearchParams()` — merely calling that hook, whether or not
 * its value is read, opts the WHOLE subtree into client-side rendering,
 * throwing away prerendered HTML for every visitor (#2564 finding 1). This
 * is the mode a static/ISR route that must stay prerendered needs
 * (`/evenementen`, `/hulp`). It is also the right mode for a `force-dynamic`
 * route (`/kalender`, #3382): a router write re-renders the server page on
 * every tap, while a history write costs no request at all when the data is
 * already a client prop. It is the only filter-param hook.
 *
 * `value` is local state, seeded once on mount from the live URL (a
 * one-time deep-link restore that costs one extra render only for a visitor
 * who arrives on one, never for anyone else — the seed is a no-op guard, not
 * an unconditional write) and re-synced whenever the URL moves under it
 * (back/forward, or a same-route `<Link>`). A route that knows the query
 * string on the server passes it as `initial`, so even the deep-linked
 * visitor's first render is already right.
 *
 * A caller whose own async orchestration already owns the read side (e.g.
 * `NewsListingClient`'s fetch-then-write `applyCategory`) should call
 * `writeHistoryFilterParam` directly instead of this hook — routing a
 * discarded read through this hook's state/mount effect/`popstate` listener
 * for a value nothing renders with was exactly the redundant-work bug
 * #2783's review flagged (finding 5).
 */
export const useHistoryFilterParam = <T extends string>(
  name: string,
  values: readonly T[],
  options: UseHistoryFilterParamOptions<T>,
): [T, SetFilterParam<T>] => {
  const { fallback, route, hash, initial } = options;
  const seed = narrowParam(initial ?? null, values, fallback);
  const [value, setLocalValue] = useState<T>(seed);

  // Deep-link restore on first mount: a read of the URL (an external system) that wins over the
  // seeded value, taken only once the first commit is in. Not during render: on a client-side
  // navigation Next moves the address bar in an insertion effect, so a render still sees the
  // previous page's URL and would overwrite `initial` with the wrong facet. Not in an effect that
  // sets state either (`react-hooks/set-state-in-effect`): the store opens when React subscribes
  // after commit, and React then re-reads the snapshot and re-renders if the URL implies another
  // facet than the seeded one. A visitor who did NOT arrive on a deep link reads the seed twice and
  // costs nothing beyond the initial render (#2783 review finding 8).
  const committedRef = useRef(false);
  const urlValue = useSyncExternalStore(
    (notify) => {
      committedRef.current = true;
      notify();
      return () => {};
    },
    () =>
      committedRef.current
        ? narrowParam(readParam(name), values, fallback)
        : seed,
    () => seed,
  );
  const [seenUrlValue, setSeenUrlValue] = useState<T>(seed);
  if (seenUrlValue !== urlValue) {
    setSeenUrlValue(urlValue);
    setLocalValue(urlValue);
  }

  // Re-read the URL, WITHOUT writing it again, whenever it moves under us:
  // browser back/forward (`popstate`), and a Next `<Link>` to this same route
  // (the header's "Hulp" while already on `/hulp?categorie=…`). Next keeps the
  // page mounted for that one and fires no `popstate`, so only the Navigation
  // API's `currententrychange` sees it; where that API is missing, the facet
  // stays stale until the next write, as it did before.
  useEffect(() => {
    const resync = () => {
      setLocalValue(narrowParam(readParam(name), values, fallback));
    };
    window.addEventListener("popstate", resync);
    window.navigation?.addEventListener("currententrychange", resync);
    return () => {
      window.removeEventListener("popstate", resync);
      window.navigation?.removeEventListener("currententrychange", resync);
    };
  }, [name, values, fallback]);

  const setValue = useCallback<SetFilterParam<T>>(
    (next, overrides) => {
      if (next === value) return; // dedup guard
      setLocalValue(next);
      writeHistoryFilterParam(name, next, fallback, {
        route,
        hash: overrides?.hash ?? hash,
        replace: overrides?.replace,
      });
    },
    [value, name, fallback, route, hash],
  );

  return [value, setValue];
};
