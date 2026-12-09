"use server";

import { Effect, Schema as S } from "effect";
import { runPromise } from "@/lib/effect/runtime";
import { clampListingWindow } from "@/lib/utils/pagination";
import { loadGalleriesWindow, type GalleriesWindow } from "./loader";

const GalleriesParams = S.Struct({ offset: S.Number, limit: S.Number });
const decodeGalleriesParams = S.decodeUnknownSync(GalleriesParams);

/**
 * One page of `/galerij`, on the same 24 + 12 contract as `/nieuws` (#2569).
 *
 * A Sanity failure is converted to a defect on purpose (`Effect.orDie`) and
 * left to throw: on the ISR path a throw serves the last good render, where a
 * caught empty list would be cached as if it were the truth (#2433). On the
 * load-more path the client catches it and offers a retry.
 */
export const fetchGalleriesAction = async (params: {
  offset: number;
  limit: number;
}): Promise<GalleriesWindow> => {
  const range = clampListingWindow(decodeGalleriesParams(params));

  return runPromise(
    loadGalleriesWindow(range).pipe(
      // The window is what the visitor asked for: a failed read rejects, so
      // the client offers a retry instead of reading "no more galleries".
      Effect.orDie,
    ),
  );
};
