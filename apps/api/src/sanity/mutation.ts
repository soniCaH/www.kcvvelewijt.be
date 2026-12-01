import { Context, Effect, Result, Layer, Schema as S } from "effect";
import { dieOnConfigError, psdImageBaseUrl } from "../config";
import { PsdGateService } from "../psd/gate";
import { parseErrorPaths } from "../parse-error-paths";
import { makeSanityClient, sanityClientConfig } from "./config";

/**
 * SHA-1 (hex, lowercase, 40 chars) of PSD's "no image available" placeholder
 * image bytes. Sanity asset _ids embed this same SHA-1 — the placeholder
 * asset currently uploaded to staging is
 * `image-6607821528ffa87bb0d39b159a7a4aa81dc78683-350x350-jpg` and
 * production carries the same bytes → same hash, so the constant works for
 * both datasets.
 *
 * Used by `uploadPlayerImage` to skip the placeholder during sync (#1895)
 * so the Phase 6.A `<PlayerHero>` illustration fallback fires correctly.
 */
export const PSD_PLACEHOLDER_IMAGE_SHA1 =
  "6607821528ffa87bb0d39b159a7a4aa81dc78683";

/**
 * PSD id out of a `<type>-psd-<id>` reference.
 *
 * This is the identity a team's array entries are matched on. The reference is
 * the reliable half: the sync writes the psd id as `_key` too, but Studio
 * assigns its own random key to a row an editor adds, so `_key` alone does not
 * identify a member (#2892 review). Returns "" for anything that is not a
 * psd-shaped reference, which `mergePreservingOrder` then ignores.
 */
const refSuffix = (ref: string | undefined): string => {
  return ref?.split("-psd-")[1] ?? "";
};

/**
 * Order a team's `staff[]` / `players[]` so that the editor's arrangement
 * survives a sync.
 *
 * The order in these arrays is editorial data, not PSD data: it is the only
 * way to say "T1 first, then T2" or "defenders, midfield, attackers". Rebuilding
 * them from PSD's own order silently undid that on every nightly run (#2892).
 *
 * Members PSD still reports keep the position they already had; members PSD has
 * added are appended in PSD's order, so a new signing appears rather than
 * vanishing; members PSD no longer reports drop out without shifting the rest.
 * An empty `existingKeys` — a team being created — yields PSD's order, because
 * there is no editorial arrangement to protect yet.
 *
 * ponytail: O(n) with two sets; a squad is ~25 entries.
 */
const mergePreservingOrder = (
  existingKeys: readonly string[],
  psdIds: readonly string[],
): string[] => {
  const wanted = new Set(psdIds);
  const kept = existingKeys.filter((k) => k !== "" && wanted.has(k));
  const keptSet = new Set(kept);
  return [...kept, ...psdIds.filter((id) => !keptSet.has(id))];
};

/** Sanity's answer to an asset upload: only the new asset's id is read. */
const UploadResponse = S.Struct({
  document: S.Struct({ _id: S.NonEmptyString }),
});

/**
 * Deep equality as Sanity stores data: a field written as `null` comes back
 * with no key at all, so `null` and `undefined` are the same value. Arrays
 * compare in order; object keys in any order.
 */
const sameValue = (a: unknown, b: unknown): boolean => {
  if ((a ?? null) === (b ?? null)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, i) => sameValue(item, b[i]))
    );
  }
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  return [...new Set([...Object.keys(ra), ...Object.keys(rb)])].every((k) =>
    sameValue(ra[k], rb[k]),
  );
};

/**
 * True when the stored document already holds every field the sync would
 * `set`. Such a patch changes nothing (Sanity keeps `_updatedAt`), but it still
 * fires the revalidate webhook, which busts a whole cache tag (#3709).
 */
const alreadyStored = (
  stored: Record<string, unknown> | null | undefined,
  fields: Record<string, unknown>,
): boolean =>
  stored != null &&
  Object.entries(fields).every(([k, v]) => sameValue(stored[k], v));

// ─── Document shapes written to Sanity ───────────────────────────────────────

export interface SanityPlayerDoc {
  psdId: string;
  firstName: string | null;
  lastName: string | null;
  birthDate: string | null; // "YYYY-MM-DD" (time component stripped from PSD)
  keeper: boolean;
  positionPsd: string | null; // from PSD bestPosition — null until KCVV populates
}

export interface SanityTeamDoc {
  psdId: string;
  name: string;
  slug: string;
  age: string; // "A", "U17", etc.
  gender: string;
  footbelId: number | null;
  playerPsdIds: string[];
  staffPsdIds: string[];
}

export interface SanityStaffDoc {
  psdId: string;
  firstName: string | null;
  lastName: string | null;
  birthDate: string | null; // "YYYY-MM-DD" (time component stripped from PSD) — read by the birthday post (#3570)
  functionTitle: string | null; // from PSD functionTitle; null clears the stored value
}

/** Public membership-intake submission, persisted before email dispatch. */
export interface SanityMembershipApplicationDoc {
  role: string;
  firstName: string;
  lastName: string;
  birthDate: string; // "YYYY-MM-DD"
  gender?: string;
  municipality?: string;
  email: string;
  priorClub?: string;
  remark?: string;
  isMinor: boolean;
  parentEmail?: string;
  parentalConsent: boolean;
  medicalCertAcknowledged: boolean;
  privacyAccepted: boolean;
  submittedAt: string; // ISO timestamp set by the BFF
}

/** Public EK Darts signup (#3812), persisted before email dispatch. */
export interface SanityDartsSignupDoc {
  teamName: string;
  captainName: string;
  captainEmail: string;
  captainPhone: string;
  remark?: string;
  waitlist: boolean;
  submittedAt: string; // ISO timestamp set by the BFF
}

// ─── Error ────────────────────────────────────────────────────────────────────

export class SanityMutationError extends Error {
  readonly _tag = "SanityMutationError" as const;
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "SanityMutationError";
  }
}

// ─── Service ──────────────────────────────────────────────────────────────────

export type { PlayerImageState } from "./types";

export interface SanityMutationInterface {
  readonly upsertPlayer: (
    doc: SanityPlayerDoc,
  ) => Effect.Effect<void, SanityMutationError>;
  readonly upsertTeam: (
    doc: SanityTeamDoc,
  ) => Effect.Effect<void, SanityMutationError>;
  readonly upsertStaff: (
    doc: SanityStaffDoc,
  ) => Effect.Effect<void, SanityMutationError>;
  /** Set archived: true on players with these PSD IDs. */
  readonly archivePlayers: (
    psdIds: string[],
  ) => Effect.Effect<void, SanityMutationError>;
  /** Set archived: true on staff members with these PSD IDs. */
  readonly archiveStaff: (
    psdIds: string[],
  ) => Effect.Effect<void, SanityMutationError>;
  /** Set archived: true on teams with these PSD IDs. */
  readonly archiveTeams: (
    psdIds: string[],
  ) => Effect.Effect<void, SanityMutationError>;
  /** Download image from fetchUrl and upload to Sanity, patching psdImage + psdImageUrl.
   * stableUrl is persisted as psdImageUrl for dedup on future syncs — must match
   * the value produced by transformMember._psdImageUrl (includes ?v=N if present). */
  readonly uploadPlayerImage: (
    psdId: string,
    fetchUrl: string,
    stableUrl: string,
  ) => Effect.Effect<void, SanityMutationError>;
  /** Same contract as uploadPlayerImage, for staffMember documents (#2895).
   * stableUrl must match transformStaff._psdImageUrl. Never writes the
   * editorial `photo` field. */
  readonly uploadStaffImage: (
    psdId: string,
    fetchUrl: string,
    stableUrl: string,
  ) => Effect.Effect<void, SanityMutationError>;
  /** Remove the stored PSD portrait (`psdImage` + `psdImageUrl`) of a player /
   * staff member PSD no longer has a portrait for, then delete the asset if
   * no document references it any more (#3469). A no-op when the document
   * has no stored portrait. A failed asset delete is logged, never raised. */
  readonly unsetPlayerImage: (
    psdId: string,
  ) => Effect.Effect<void, SanityMutationError>;
  readonly unsetStaffImage: (
    psdId: string,
  ) => Effect.Effect<void, SanityMutationError>;
  /** Create a membershipApplication document (status defaults to "new"). */
  readonly writeMembershipApplication: (
    doc: SanityMembershipApplicationDoc,
  ) => Effect.Effect<void, SanityMutationError>;
  /** Create a dartsSignup document: not paid, no payment mail sent yet. */
  readonly writeDartsSignup: (
    doc: SanityDartsSignupDoc,
  ) => Effect.Effect<void, SanityMutationError>;
}

export class SanityMutation extends Context.Service<
  SanityMutation,
  SanityMutationInterface
>()("SanityMutation") {}

// ─── Live layer ───────────────────────────────────────────────────────────────

/**
 * Upsert strategy: createIfNotExists sets the document skeleton on first run.
 * patch().set() overwrites only PSD-sourced fields — never touches editorial
 * fields (transparentImage, celebrationImage, position, bio).
 *
 * Team membership is sync-owned — PSD decides who is on a team. Team *order* is
 * not: `staff[]` is editable in Studio and its order is the only way to say
 * "T1 first, then T2", so `upsertTeam` preserves it (#2892). `players[]` is
 * `readOnly: true` in the schema, so no editor sets its order today; it is
 * preserved on the same code path anyway, so a PSD reshuffle does not churn the
 * document.
 */
export const SanityMutationLive = Layer.effect(
  SanityMutation,
  Effect.gen(function* () {
    // Portrait downloads are PSD calls: they take a gate token like every
    // other one (#3469), or they run outside the ≤5/s worldwide budget.
    const gate = yield* PsdGateService;
    const sanityClient = yield* makeSanityClient;

    const docId = (type: string, psdId: string) => `${type}-psd-${psdId}`;

    const archiveByPsdIds = (type: string, psdIds: string[]) =>
      Effect.tryPromise({
        try: async () => {
          if (psdIds.length === 0) return;
          await psdIds
            .reduce(
              (tx, psdId) =>
                tx.patch(docId(type, psdId), (p) => p.set({ archived: true })),
              sanityClient().transaction(),
            )
            .commit();
        },
        catch: (cause) =>
          new SanityMutationError(`Failed to archive ${type} documents`, cause),
      }).pipe(Effect.asVoid);

    const upsert = <T extends Record<string, unknown>>(
      type: string,
      psdId: string,
      psdFields: T,
    ) =>
      Effect.tryPromise({
        try: async () => {
          const id = docId(type, psdId);
          const stored = await sanityClient().getDocument(id);
          if (alreadyStored(stored, psdFields)) return;
          await sanityClient()
            .transaction()
            .createIfNotExists({ _id: id, _type: type, psdId })
            .patch(id, (p) => p.set(psdFields))
            .commit();
        },
        catch: (cause) =>
          new SanityMutationError(`Failed to upsert ${type} ${psdId}`, cause),
      });

    /** Stored portrait of a member doc: the dedup url and the asset it points at. */
    const readStoredImage = (entityType: string, psdId: string) =>
      Effect.tryPromise({
        try: async () => {
          const doc = (await sanityClient().getDocument(
            docId(entityType, psdId),
          )) as {
            psdImageUrl?: string;
            psdImage?: { asset?: { _ref?: string } };
          } | null;
          return {
            url: doc?.psdImageUrl ?? null,
            assetId: doc?.psdImage?.asset?._ref ?? null,
          };
        },
        catch: (cause) =>
          new SanityMutationError(
            `Failed to read stored image of ${entityType} ${psdId}`,
            cause,
          ),
      });

    /**
     * Delete a superseded portrait asset unless a document still references it
     * (#3469). Never fails: the member's sync already succeeded, and a leftover
     * asset is what the sanity-ops cleanup script sweeps.
     */
    const deleteAssetIfUnreferenced = (assetId: string) =>
      Effect.tryPromise({
        try: async () => {
          // `raw`: the client's `published` perspective (#3477) would not count
          // a reference held only by an open draft.
          const refs = await sanityClient().fetch<number>(
            "count(*[references($assetId)])",
            { assetId },
            { perspective: "raw" },
          );
          if (refs === 0) await sanityClient().delete(assetId);
        },
        catch: (cause) => cause,
      }).pipe(
        Effect.catch((cause) =>
          Effect.logWarning(
            `[deleteAssetIfUnreferenced] ${assetId} not deleted — ${String(cause)}`,
          ),
        ),
      );

    /** Unset the stored portrait (when there is one), then drop its asset. */
    const unsetMemberImage =
      (entityType: "player" | "staffMember") => (psdId: string) =>
        Effect.gen(function* () {
          const stored = yield* readStoredImage(entityType, psdId);
          if (!stored.url && !stored.assetId) return;
          yield* Effect.tryPromise({
            try: () =>
              sanityClient()
                .patch(docId(entityType, psdId))
                .unset(["psdImage", "psdImageUrl"])
                .commit(),
            catch: (cause) =>
              new SanityMutationError(
                `Failed to unset image of ${entityType} ${psdId}`,
                cause,
              ),
          });
          if (stored.assetId) yield* deleteAssetIfUnreferenced(stored.assetId);
        });

    /**
     * Shared body behind uploadPlayerImage / uploadStaffImage (#2895) — the
     * player path already solves the four hard parts (host allowlist, the
     * PSD placeholder SHA-1 skip, Workers-safe REST upload, stable-URL patch
     * for dedup) and staff needs exactly the same ones. `entityType` picks
     * the doc id / asset filename prefix, `entityLabel` + `logName` keep the
     * player's existing log lines byte-identical (scripts/trigger-psd-sync.sh
     * greps them by exact text), and `placeholderFallbackNote` names what
     * fires once the upload is skipped — the PlayerHero illustration for
     * players, the name/initial fallback for staff.
     */
    const uploadMemberImage =
      (params: {
        entityType: "player" | "staffMember";
        entityLabel: "player" | "staff";
        logName: "uploadPlayerImage" | "uploadStaffImage";
        placeholderFallbackNote: string;
      }) =>
      (psdId: string, imageUrl: string, stableUrl: string) => {
        const { entityType, entityLabel, logName, placeholderFallbackNote } =
          params;
        return Effect.gen(function* () {
          // Validate imageUrl before attaching PSD credentials
          const parsedUrl = yield* Effect.try({
            try: () => new URL(imageUrl),
            catch: () =>
              new SanityMutationError(`Invalid image URL: ${imageUrl}`),
          });
          const expectedHost = new URL(
            yield* psdImageBaseUrl.pipe(dieOnConfigError),
          ).hostname;
          if (
            parsedUrl.protocol !== "https:" ||
            parsedUrl.hostname !== expectedHost
          ) {
            return yield* Effect.fail(
              new SanityMutationError(
                `Image URL host not allowed: ${parsedUrl.hostname}`,
              ),
            );
          }

          // Fetch image from PSD with timeout. Image downloads use fetch()
          // directly, so they take the gate token themselves, as in every PSD
          // client (#3469) — the grant is what counts the call (#3490).
          yield* gate.acquireToken;
          const psdAbort = new AbortController();
          // The timer runs from the request until the body is read, not just
          // until the headers arrive: a stalled body fails after 10 s (#3884).
          const download = yield* Effect.acquireUseRelease(
            Effect.sync(() => setTimeout(() => psdAbort.abort(), 10_000)),
            () =>
              Effect.gen(function* () {
                const response = yield* Effect.tryPromise({
                  // The profilePictureURL already embeds a per-member profileAccessKey
                  // query param that IS the auth token for this endpoint.
                  // Sending the regular PSD API headers (x-api-key / Authorization)
                  // alongside it causes a 404 — the image endpoint uses key-based auth
                  // only, not the REST API credentials.
                  try: () =>
                    fetch(imageUrl, {
                      signal: psdAbort.signal,
                      redirect: "follow",
                    }),
                  catch: (cause) =>
                    new SanityMutationError(
                      `Failed to download PSD image for ${entityLabel} ${psdId}`,
                      cause,
                    ),
                });

                yield* Effect.log(
                  `[${logName}] ${entityLabel}=${psdId} psd_status=${response.status} content-type=${response.headers.get("content-type") ?? "(none)"} url=${imageUrl.split("?")[0]}`,
                );

                if (!response.ok) {
                  // Free the connection: a Worker holds only a few at a time.
                  yield* Effect.ignore(
                    Effect.tryPromise(
                      async () => await response.body?.cancel(),
                    ),
                  );
                  // 404 = no photo in PSD for this member — skip silently
                  if (response.status === 404) return undefined;
                  return yield* Effect.fail(
                    new SanityMutationError(
                      `PSD image fetch failed: ${response.status} ${response.statusText}`,
                    ),
                  );
                }

                const arrayBuffer = yield* Effect.tryPromise({
                  try: () => response.arrayBuffer(),
                  catch: (cause) =>
                    new SanityMutationError(
                      `Failed to download PSD image for ${entityLabel} ${psdId}`,
                      cause,
                    ),
                });
                return {
                  arrayBuffer,
                  contentType:
                    response.headers.get("content-type") ?? "image/jpeg",
                };
              }),
            (timeout) => Effect.sync(() => clearTimeout(timeout)),
          );
          if (download === undefined) return;
          const { arrayBuffer, contentType } = download;

          yield* Effect.log(
            `[${logName}] ${entityLabel}=${psdId} body_bytes=${arrayBuffer.byteLength} content-type=${contentType}`,
          );

          // PSD's "no image available" placeholder slips through this code
          // path: PSD returns it as a real image (HTTP 200, valid JPEG bytes)
          // for any member that lacks a real photo, so the earlier 404 guard
          // doesn't catch it. Sanity's asset deduplication means every
          // placeholder upload across syncs lands on the same asset ref —
          // every affected member ends up sharing one common
          // `image-<sha1>-...` id. We detect by computing SHA-1 of the bytes
          // and matching against the known placeholder hash, so the upload
          // is skipped and the fallback named in placeholderFallbackNote
          // fires instead of the silhouette.
          //
          // Issue #1895 / originating screenshot: Memphis Vercammen.
          const sha1Buffer = yield* Effect.tryPromise({
            try: () => crypto.subtle.digest("SHA-1", arrayBuffer),
            catch: (cause) =>
              new SanityMutationError(
                `Failed to hash image bytes for ${entityLabel} ${psdId}`,
                cause,
              ),
          });
          const sha1Hex = Array.from(new Uint8Array(sha1Buffer))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
          if (sha1Hex === PSD_PLACEHOLDER_IMAGE_SHA1) {
            yield* Effect.log(
              `[${logName}] ${entityLabel}=${psdId} bytes match PSD "no image available" placeholder (sha1=${sha1Hex}) — ${placeholderFallbackNote}`,
            );
            // The placeholder is "no portrait": a stored real one goes (#3469).
            yield* unsetMemberImage(entityType)(psdId);
            return;
          }

          // Use REST API directly — client.assets.upload() uses Node.js internals
          // incompatible with Cloudflare Workers runtime.
          const sanity = yield* sanityClientConfig.pipe(dieOnConfigError);
          const uploadUrl = `https://${sanity.projectId}.api.sanity.io/v2024-01-01/assets/images/${sanity.dataset}?filename=${entityType}-psd-${psdId}.jpg`;
          const asset = yield* Effect.tryPromise({
            try: async () => {
              const sanityAbort = new AbortController();
              const sanityTimeout = setTimeout(
                () => sanityAbort.abort(),
                10_000,
              );
              // The timer runs until the body is read, not just the headers:
              // a stalled body fails after 10 s instead of hanging (#3884).
              try {
                const uploadRes = await fetch(uploadUrl, {
                  signal: sanityAbort.signal,
                  method: "POST",
                  headers: {
                    Authorization: `Bearer ${sanity.token ?? ""}`,
                    "Content-Type": contentType,
                  },
                  body: arrayBuffer,
                });
                if (!uploadRes.ok) {
                  const text = await uploadRes.text();
                  throw new Error(
                    `Sanity upload failed: ${uploadRes.status} ${text}`,
                  );
                }
                const decoded = S.decodeUnknownResult(UploadResponse)(
                  await uploadRes.json(),
                );
                if (Result.isFailure(decoded)) {
                  throw new Error(
                    `Sanity upload response invalid at: ${parseErrorPaths(decoded.failure)}`,
                  );
                }
                return decoded.success.document;
              } finally {
                clearTimeout(sanityTimeout);
              }
            },
            catch: (cause) =>
              new SanityMutationError(
                `Failed to upload image for ${entityLabel} ${psdId}`,
                cause,
              ),
          });

          yield* Effect.log(
            `[${logName}] ${entityLabel}=${psdId} sanity_asset_id=${asset._id}`,
          );

          const previous = yield* readStoredImage(entityType, psdId);

          yield* Effect.tryPromise({
            try: () =>
              sanityClient()
                .patch(docId(entityType, psdId))
                .set({
                  psdImage: {
                    _type: "image",
                    asset: { _type: "reference", _ref: asset._id },
                  },
                  // Store stable URL (path + ?v=N) for dedup comparison on future syncs.
                  // Must equal transformMember._psdImageUrl / transformStaff._psdImageUrl
                  // so needsUpload stabilizes.
                  psdImageUrl: stableUrl,
                })
                .commit(),
            catch: (cause) =>
              new SanityMutationError(
                `Failed to patch ${entityLabel} ${psdId} with image`,
                cause,
              ),
          });

          yield* Effect.log(
            `[${logName}] ${entityLabel}=${psdId} patch committed — image upload complete`,
          );

          // Identical bytes dedup to the same asset id — never delete that one.
          if (previous.assetId && previous.assetId !== asset._id) {
            yield* deleteAssetIfUnreferenced(previous.assetId);
          }
        }).pipe(Effect.asVoid);
      };

    const uploadPlayerImageImpl = uploadMemberImage({
      entityType: "player",
      entityLabel: "player",
      logName: "uploadPlayerImage",
      placeholderFallbackNote:
        "skipping upload and patch so PlayerHero illustration fallback fires",
    });

    const uploadStaffImageImpl = uploadMemberImage({
      entityType: "staffMember",
      entityLabel: "staff",
      logName: "uploadStaffImage",
      placeholderFallbackNote:
        "skipping upload and patch so the name fallback renders",
    });

    return {
      upsertPlayer: (doc) =>
        upsert("player", doc.psdId, {
          psdId: doc.psdId,
          firstName: doc.firstName,
          lastName: doc.lastName,
          birthDate: doc.birthDate,
          keeper: doc.keeper,
          positionPsd: doc.positionPsd,
          archived: false,
        }),

      uploadPlayerImage: uploadPlayerImageImpl,

      uploadStaffImage: uploadStaffImageImpl,

      unsetPlayerImage: unsetMemberImage("player"),

      unsetStaffImage: unsetMemberImage("staffMember"),

      archivePlayers: (psdIds) => archiveByPsdIds("player", psdIds),

      upsertTeam: (doc) =>
        Effect.gen(function* () {
          const id = docId("team", doc.psdId);

          // Read existing doc to preserve editorial `role` values and capture _rev for conflict detection
          const existing = yield* Effect.tryPromise({
            try: () => sanityClient().getDocument(id),
            catch: (cause) =>
              new SanityMutationError(
                `Failed to read existing team ${doc.psdId}`,
                cause,
              ),
          });

          const existingStaff =
            (existing?.staff as
              | Array<{
                  _key?: string;
                  member?: { _ref?: string };
                  role?: string;
                }>
              | undefined) ?? [];
          const existingPlayers =
            (existing?.players as
              Array<{ _key?: string; _ref?: string }> | undefined) ?? [];
          const existingRev = existing?._rev as string | undefined;

          // Build a lookup from staff member ref → existing role
          const existingRoleByRef = new Map<string, string>();
          for (const entry of existingStaff) {
            if (entry.member?._ref && entry.role) {
              existingRoleByRef.set(entry.member._ref, entry.role);
            }
          }

          // The REFERENCE is the identity, not the `_key`. A row the sync wrote
          // carries the psd id as its key, but a row an editor adds in Studio
          // gets a Sanity-random key — so keying off `_key` first would read an
          // editor-added staff member as unknown and append it last on the next
          // sync. That is the very regression this fixes, in the workflow where
          // an editor is most likely to be the one acting (#2892 review).
          const staffOrder = mergePreservingOrder(
            existingStaff.map(
              (e) => refSuffix(e.member?._ref) || (e._key ?? ""),
            ),
            doc.staffPsdIds,
          );
          const playerOrder = mergePreservingOrder(
            existingPlayers.map((e) => refSuffix(e._ref) || (e._key ?? "")),
            doc.playerPsdIds,
          );

          const staffArray = staffOrder.map((id) => {
            const ref = `staffMember-psd-${id}`;
            const existingRole = existingRoleByRef.get(ref);
            return {
              _key: id,
              _type: "object",
              member: {
                _type: "reference",
                _ref: ref,
              },
              ...(existingRole && { role: existingRole }),
            };
          });

          const psdFields = {
            psdId: doc.psdId,
            name: doc.name,
            slug: { _type: "slug", current: doc.slug },
            age: doc.age,
            gender: doc.gender,
            footbelId: doc.footbelId,
            players: playerOrder.map((id) => ({
              _type: "reference",
              _ref: `player-psd-${id}`,
              _key: id,
            })),
            staff: staffArray,
            archived: false,
          };

          if (alreadyStored(existing, psdFields)) return;

          // Use ifRevisionId when document exists to detect concurrent edits
          yield* Effect.tryPromise({
            try: () => {
              const tx = sanityClient()
                .transaction()
                .createIfNotExists({ _id: id, _type: "team", psdId: doc.psdId })
                .patch(id, (p) =>
                  existingRev
                    ? p.ifRevisionId(existingRev).set(psdFields)
                    : p.set(psdFields),
                );
              return tx.commit();
            },
            catch: (cause) =>
              new SanityMutationError(
                `Failed to upsert team ${doc.psdId}`,
                cause,
              ),
          });
        }).pipe(Effect.asVoid),

      upsertStaff: (doc) =>
        upsert("staffMember", doc.psdId, {
          psdId: doc.psdId,
          firstName: doc.firstName,
          lastName: doc.lastName,
          birthDate: doc.birthDate,
          functionTitle: doc.functionTitle,
          archived: false,
        }),

      archiveStaff: (psdIds) => archiveByPsdIds("staffMember", psdIds),

      archiveTeams: (psdIds) => archiveByPsdIds("team", psdIds),

      writeMembershipApplication: (doc) =>
        Effect.tryPromise({
          try: () =>
            sanityClient().create({
              _type: "membershipApplication",
              status: "new",
              role: doc.role,
              firstName: doc.firstName,
              lastName: doc.lastName,
              birthDate: doc.birthDate,
              ...(doc.gender ? { gender: doc.gender } : {}),
              ...(doc.municipality ? { municipality: doc.municipality } : {}),
              email: doc.email,
              ...(doc.priorClub ? { priorClub: doc.priorClub } : {}),
              ...(doc.remark ? { remark: doc.remark } : {}),
              isMinor: doc.isMinor,
              ...(doc.parentEmail ? { parentEmail: doc.parentEmail } : {}),
              parentalConsent: doc.parentalConsent,
              medicalCertAcknowledged: doc.medicalCertAcknowledged,
              privacyAccepted: doc.privacyAccepted,
              submittedAt: doc.submittedAt,
            }),
          catch: (cause) =>
            new SanityMutationError(
              "Failed to write membership application",
              cause,
            ),
        }).pipe(Effect.asVoid),

      writeDartsSignup: (doc) =>
        Effect.tryPromise({
          try: () =>
            sanityClient().create({
              _type: "dartsSignup",
              teamName: doc.teamName,
              captainName: doc.captainName,
              captainEmail: doc.captainEmail,
              captainPhone: doc.captainPhone,
              ...(doc.remark ? { remark: doc.remark } : {}),
              paid: false,
              waitlist: doc.waitlist,
              submittedAt: doc.submittedAt,
            }),
          catch: (cause) =>
            new SanityMutationError("Failed to write darts signup", cause),
        }).pipe(Effect.asVoid),
    };
  }),
);
