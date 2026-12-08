import type { SanityClient } from "@sanity/client";
import { Context, Duration, Effect, Layer, Option, Schema as S } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  UrlParams,
} from "effect/http";
import { dieOnConfigError, psdImageBaseUrl } from "../config";
import { PsdGateService } from "../psd/gate";
import { parseErrorPaths } from "../parse-error-paths";
import { SanityClientService } from "./client";
import { sanityClientConfig } from "./config";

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

/** A PSD portrait and a Sanity upload each get this long, send to last byte (#3884). */
const IMAGE_CALL_TIMEOUT = Duration.seconds(10);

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

export class SanityMutationError extends S.TaggedError<SanityMutationError>()(
  "SanityMutationError",
  {
    message: S.String,
    cause: S.optional(S.Defect()),
  },
) {}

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
const make = Effect.gen(function* () {
  // Portrait downloads are PSD calls: they take a gate token like every
  // other one (#3469), or they run outside the ≤5/s worldwide budget.
  const gate = yield* PsdGateService;
  const sanity = yield* SanityClientService;
  // Sanity and PSD are third parties: they get no trace headers. The portrait
  // URL carries the member's `profileAccessKey`, which is the auth token for
  // that endpoint, so errors and spans redact it like a signature.
  const http = (yield* HttpClient.HttpClient).pipe(
    HttpClient.transform((effect) =>
      effect.pipe(
        Effect.provideService(HttpClient.TracerPropagationEnabled, false),
        Effect.updateService(UrlParams.CurrentRedactedNames, (names) => [
          ...names,
          "profileAccessKey",
        ]),
      ),
    ),
  );

  // One Sanity call. A client that cannot be built (a missing var) and a
  // failed call are both a `SanityMutationError`.
  const write = <A>(
    message: string,
    run: (client: SanityClient) => Promise<A>,
  ) =>
    sanity.client.pipe(
      Effect.flatMap((client) =>
        Effect.tryPromise({ try: () => run(client), catch: (e) => e }),
      ),
      Effect.mapError((cause) => new SanityMutationError({ message, cause })),
    );

  const docId = (type: string, psdId: string) => `${type}-psd-${psdId}`;

  const archiveByPsdIds = (type: string, psdIds: string[]) =>
    write(`Failed to archive ${type} documents`, async (client) => {
      if (psdIds.length === 0) return;
      await psdIds
        .reduce(
          (tx, psdId) =>
            tx.patch(docId(type, psdId), (p) => p.set({ archived: true })),
          client.transaction(),
        )
        .commit();
    }).pipe(Effect.asVoid);

  const upsert = <T extends Record<string, unknown>>(
    type: string,
    psdId: string,
    psdFields: T,
  ) =>
    write(`Failed to upsert ${type} ${psdId}`, async (client) => {
      const id = docId(type, psdId);
      const stored = await client.getDocument(id);
      if (alreadyStored(stored, psdFields)) return;
      await client
        .transaction()
        .createIfNotExists({ _id: id, _type: type, psdId })
        .patch(id, (p) => p.set(psdFields))
        .commit();
    });

  /** Stored portrait of a member doc: the dedup url and the asset it points at. */
  const readStoredImage = (entityType: string, psdId: string) =>
    write(
      `Failed to read stored image of ${entityType} ${psdId}`,
      async (client) => {
        const doc = (await client.getDocument(docId(entityType, psdId))) as {
          psdImageUrl?: string;
          psdImage?: { asset?: { _ref?: string } };
        } | null;
        return {
          url: doc?.psdImageUrl ?? null,
          assetId: doc?.psdImage?.asset?._ref ?? null,
        };
      },
    );

  /**
   * Delete a superseded portrait asset unless a document still references it
   * (#3469). Never fails: the member's sync already succeeded, and a leftover
   * asset is what the sanity-ops cleanup script sweeps.
   */
  const deleteAssetIfUnreferenced = (assetId: string) =>
    write("Failed to delete a superseded asset", async (client) => {
      // `raw`: the client's `published` perspective (#3477) would not count
      // a reference held only by an open draft.
      const refs = await client.fetch<number>(
        "count(*[references($assetId)])",
        { assetId },
        { perspective: "raw" },
      );
      if (refs === 0) await client.delete(assetId);
    }).pipe(
      Effect.catch((error) =>
        Effect.logWarning(
          `[deleteAssetIfUnreferenced] ${assetId} not deleted — ${String(error.cause)}`,
        ),
      ),
    );

  /** Unset the stored portrait (when there is one), then drop its asset. */
  const unsetMemberImage =
    (entityType: "player" | "staffMember") => (psdId: string) =>
      Effect.gen(function* () {
        const stored = yield* readStoredImage(entityType, psdId);
        if (!stored.url && !stored.assetId) return;
        yield* write(
          `Failed to unset image of ${entityType} ${psdId}`,
          (client) =>
            client
              .patch(docId(entityType, psdId))
              .unset(["psdImage", "psdImageUrl"])
              .commit(),
        );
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
            new SanityMutationError({
              message: `Invalid image URL: ${imageUrl}`,
            }),
        });
        const expectedHost = new URL(
          yield* psdImageBaseUrl.pipe(dieOnConfigError),
        ).hostname;
        if (
          parsedUrl.protocol !== "https:" ||
          parsedUrl.hostname !== expectedHost
        ) {
          return yield* Effect.fail(
            new SanityMutationError({
              message: `Image URL host not allowed: ${parsedUrl.hostname}`,
            }),
          );
        }

        // Every PSD call takes a gate token first, as in every PSD client
        // (#3469) — the grant is what counts the call (#3490). The portrait
        // URL already embeds a per-member profileAccessKey query param that
        // IS the auth token for this endpoint: the regular PSD API headers
        // (x-api-key / Authorization) sent alongside it cause a 404, so this
        // is not the PSD API client. 10 s from the send to the last byte of
        // the body, so a stalled body fails instead of hanging (#3884).
        yield* gate.acquireToken;
        // The cause is a short string: the message is logged as is.
        const downloadFailed = (cause: unknown) =>
          new SanityMutationError({
            message: `Failed to download PSD image for ${entityLabel} ${psdId}`,
            cause: String(cause),
          });
        const download = yield* Effect.gen(function* () {
          const response = yield* http
            .get(imageUrl)
            .pipe(Effect.mapError(downloadFailed));

          yield* Effect.log(
            `[${logName}] ${entityLabel}=${psdId} psd_status=${response.status} content-type=${response.headers["content-type"] ?? "(none)"} url=${imageUrl.split("?")[0]}`,
          );

          if (response.status < 200 || response.status >= 300) {
            // Free the connection: a Worker holds only a few at a time.
            yield* Effect.ignore(
              Effect.tryPromise(async () => {
                await Option.getOrUndefined(
                  HttpClientResponse.toWeb(response),
                )?.body?.cancel();
              }),
            );
            // 404 = no photo in PSD for this member — skip silently
            if (response.status === 404) return undefined;
            return yield* Effect.fail(
              new SanityMutationError({
                message: `PSD image fetch failed: ${response.status}`,
              }),
            );
          }

          const arrayBuffer = yield* response.arrayBuffer.pipe(
            Effect.mapError(downloadFailed),
          );
          return {
            arrayBuffer,
            contentType: response.headers["content-type"] ?? "image/jpeg",
          };
        }).pipe(
          Effect.timeout(IMAGE_CALL_TIMEOUT),
          Effect.mapError((error) =>
            error instanceof SanityMutationError
              ? error
              : downloadFailed(error),
          ),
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
            new SanityMutationError({
              message: `Failed to hash image bytes for ${entityLabel} ${psdId}`,
              cause,
            }),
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
        const sanityConfig = yield* sanityClientConfig.pipe(dieOnConfigError);
        const uploadUrl = `https://${sanityConfig.projectId}.api.sanity.io/v2024-01-01/assets/images/${sanityConfig.dataset}?filename=${entityType}-psd-${psdId}.jpg`;
        const uploadFailed = (cause: unknown) =>
          new SanityMutationError({
            message: `Failed to upload image for ${entityLabel} ${psdId}`,
            cause,
          });
        // 10 s from the send to the last byte of the body, as the download.
        const asset = yield* Effect.gen(function* () {
          const uploadRes = yield* http.execute(
            HttpClientRequest.post(uploadUrl).pipe(
              HttpClientRequest.setHeader(
                "Authorization",
                `Bearer ${sanityConfig.token ?? ""}`,
              ),
              HttpClientRequest.bodyUint8Array(
                new Uint8Array(arrayBuffer),
                contentType,
              ),
            ),
          );
          if (uploadRes.status < 200 || uploadRes.status >= 300) {
            const text = yield* uploadRes.text;
            return yield* Effect.fail(
              `Sanity upload failed: ${uploadRes.status} ${text}`,
            );
          }
          const json = yield* uploadRes.json;
          const decoded = yield* S.decodeUnknownEffect(UploadResponse)(
            json,
          ).pipe(
            Effect.mapError(
              (error) =>
                `Sanity upload response invalid at: ${parseErrorPaths(error)}`,
            ),
          );
          return decoded.document;
        }).pipe(
          Effect.timeout(IMAGE_CALL_TIMEOUT),
          Effect.mapError(uploadFailed),
        );

        yield* Effect.log(
          `[${logName}] ${entityLabel}=${psdId} sanity_asset_id=${asset._id}`,
        );

        const previous = yield* readStoredImage(entityType, psdId);

        yield* write(
          `Failed to patch ${entityLabel} ${psdId} with image`,
          (client) =>
            client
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
        );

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

  return SanityMutationService.of({
    upsertPlayer: Effect.fn("SanityMutationService.upsertPlayer")(function* (
      doc: SanityPlayerDoc,
    ) {
      yield* upsert("player", doc.psdId, {
        psdId: doc.psdId,
        firstName: doc.firstName,
        lastName: doc.lastName,
        birthDate: doc.birthDate,
        keeper: doc.keeper,
        positionPsd: doc.positionPsd,
        archived: false,
      });
    }),

    uploadPlayerImage: Effect.fn("SanityMutationService.uploadPlayerImage")(
      uploadPlayerImageImpl,
    ),

    uploadStaffImage: Effect.fn("SanityMutationService.uploadStaffImage")(
      uploadStaffImageImpl,
    ),

    unsetPlayerImage: Effect.fn("SanityMutationService.unsetPlayerImage")(
      function* (psdId: string) {
        yield* unsetMemberImage("player")(psdId);
      },
    ),

    unsetStaffImage: Effect.fn("SanityMutationService.unsetStaffImage")(
      function* (psdId: string) {
        yield* unsetMemberImage("staffMember")(psdId);
      },
    ),

    archivePlayers: Effect.fn("SanityMutationService.archivePlayers")(
      function* (psdIds: string[]) {
        yield* archiveByPsdIds("player", psdIds);
      },
    ),

    upsertTeam: Effect.fn("SanityMutationService.upsertTeam")(function* (
      doc: SanityTeamDoc,
    ) {
      const id = docId("team", doc.psdId);

      // Read existing doc to preserve editorial `role` values and capture _rev for conflict detection
      const existing = yield* write(
        `Failed to read existing team ${doc.psdId}`,
        (client) => client.getDocument(id),
      );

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
        existingStaff.map((e) => refSuffix(e.member?._ref) || (e._key ?? "")),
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
      yield* write(`Failed to upsert team ${doc.psdId}`, (client) =>
        client
          .transaction()
          .createIfNotExists({ _id: id, _type: "team", psdId: doc.psdId })
          .patch(id, (p) =>
            existingRev
              ? p.ifRevisionId(existingRev).set(psdFields)
              : p.set(psdFields),
          )
          .commit(),
      );
    }),

    upsertStaff: Effect.fn("SanityMutationService.upsertStaff")(function* (
      doc: SanityStaffDoc,
    ) {
      yield* upsert("staffMember", doc.psdId, {
        psdId: doc.psdId,
        firstName: doc.firstName,
        lastName: doc.lastName,
        birthDate: doc.birthDate,
        functionTitle: doc.functionTitle,
        archived: false,
      });
    }),

    archiveStaff: Effect.fn("SanityMutationService.archiveStaff")(function* (
      psdIds: string[],
    ) {
      yield* archiveByPsdIds("staffMember", psdIds);
    }),

    archiveTeams: Effect.fn("SanityMutationService.archiveTeams")(function* (
      psdIds: string[],
    ) {
      yield* archiveByPsdIds("team", psdIds);
    }),

    writeMembershipApplication: Effect.fn(
      "SanityMutationService.writeMembershipApplication",
    )(function* (doc: SanityMembershipApplicationDoc) {
      yield* write("Failed to write membership application", (client) =>
        client.create({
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
      );
    }),

    writeDartsSignup: Effect.fn("SanityMutationService.writeDartsSignup")(
      function* (doc: SanityDartsSignupDoc) {
        yield* write("Failed to write darts signup", (client) =>
          client.create({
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
        );
      },
    ),
  });
});

export class SanityMutationService extends Context.Service<
  SanityMutationService,
  SanityMutationInterface
>()("@kcvv/api/SanityMutationService") {
  static readonly layerWithoutDependencies = Layer.effect(
    SanityMutationService,
    make,
  );
  // The PSD gate stays open: the portrait download takes a gate token (#3469).
  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide([SanityClientService.layer, FetchHttpClient.layer]),
  );
}
