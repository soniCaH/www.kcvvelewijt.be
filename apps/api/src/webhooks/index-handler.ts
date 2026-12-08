import { createClient } from "@sanity/client";
import { Effect, Layer, Redacted, Schema as S } from "effect";
import { WorkerEnvLive, type WorkerEnv } from "../env";
import {
  dieOnConfigError,
  logConfigError,
  sanityWebhookSecret,
} from "../config";
import { KvCacheService } from "../cache/kv-cache";
import { sanityClientConfig } from "../sanity/config";
import { datasetIndexMismatch } from "../search/dataset-index-guard";
import { EmbeddingService, EmbeddingServiceLive } from "../search/embedding";
import {
  ARTICLE_INDEX_PROJECTION,
  ARTICLE_PUBLISHED_FILTER,
  GALLERY_INDEXABLE_FILTER,
  GALLERY_INDEX_PROJECTION,
  PAGE_INDEX_PROJECTION,
  RESPONSIBILITY_ACTIVE_FILTER,
  RESPONSIBILITY_INDEX_PROJECTION,
  buildArticleIndexText,
  buildArticleMetadata,
  buildGalleryIndexText,
  buildGalleryMetadata,
  buildPageIndexText,
  buildPageMetadata,
  buildResponsibilityIndexText,
  buildResponsibilityMetadata,
} from "../search/index-queries";
import { VectorizeService, VectorizeServiceLive } from "../search/vectorize";
import { WebhookPayload } from "./schemas";
import { verifySanitySignature } from "./sanity-signature";

// ─── Error types ───────────────────────────────────────────────────────────

export class WebhookParseError {
  readonly _tag = "WebhookParseError";
  constructor(
    readonly code: "invalid_json" | "invalid_shape",
    readonly detail: string,
  ) {}
}

export class WebhookAuthError {
  readonly _tag = "WebhookAuthError";
}

export class WebhookServiceError {
  readonly _tag = "WebhookServiceError";
  constructor(
    readonly code:
      | "sanity_fetch_failed"
      | "embedding_failed"
      | "upsert_failed"
      | "delete_failed"
      | "invalid_document"
      | "dataset_mismatch"
      | "email_failed"
      | "record_failed",
    readonly detail: string,
  ) {}
}

// ─── Pure helpers ──────────────────────────────────────────────────────────

const ALLOWED_TYPES = [
  "responsibility",
  "article",
  "page",
  "photoGallery",
] as const;
const ALLOWED_OPS = ["create", "update", "delete"] as const;

type AllowedType = (typeof ALLOWED_TYPES)[number];
type AllowedOp = (typeof ALLOWED_OPS)[number];

const isAllowedType = (value: string): value is AllowedType =>
  (ALLOWED_TYPES as readonly string[]).includes(value);

const isAllowedOp = (value: string): value is AllowedOp =>
  (ALLOWED_OPS as readonly string[]).includes(value);

const ResponsibilityDoc = S.Struct({
  title: S.String,
  question: S.String,
  keywords: S.Array(S.String),
  summary: S.String,
  slug: S.String,
});

// Every field below is coalesced in ARTICLE_INDEX_PROJECTION, so the declared
// shape is what GROQ returns rather than a cast over it (#2806).
const ArticleDoc = S.Struct({
  title: S.String,
  lead: S.String,
  tags: S.Array(S.String),
  prose: S.String,
  qaQuestions: S.Array(S.String),
  qaAnswers: S.String,
  tableHtml: S.Array(S.String),
  pullQuoteText: S.String,
  slug: S.String,
  imageUrl: S.optional(S.NullOr(S.String)),
});

const PageDoc = S.Struct({
  title: S.String,
  bodyText: S.NullOr(S.String),
  fileAttachmentLabels: S.Array(S.String),
  pageBlocks: S.Array(
    S.Struct({
      _type: S.String,
      headline: S.optional(S.NullOr(S.String)),
      text: S.optional(S.NullOr(S.String)),
      title: S.optional(S.NullOr(S.String)),
      cards: S.optional(
        S.NullOr(
          S.Array(
            S.Struct({
              title: S.optional(S.NullOr(S.String)),
              audience: S.optional(S.NullOr(S.String)),
              intro: S.optional(S.NullOr(S.String)),
              extra: S.optional(S.NullOr(S.String)),
            }),
          ),
        ),
      ),
    }),
  ),
  slug: S.String,
});

const GalleryDoc = S.Struct({
  title: S.String,
  descriptionText: S.String,
  slug: S.String,
  imageUrl: S.optional(S.NullOr(S.String)),
});

interface TypeDescriptor {
  readonly query: string;
  readonly buildIndex: (doc: Record<string, unknown>) => {
    indexText: string;
    metadata: Record<string, string>;
  };
}

const typeDescriptors: Record<AllowedType, TypeDescriptor> = {
  responsibility: {
    query: `*[_id == $id && ${RESPONSIBILITY_ACTIVE_FILTER}][0]{ ${RESPONSIBILITY_INDEX_PROJECTION} }`,
    buildIndex: (doc) => {
      const r = S.decodeUnknownSync(ResponsibilityDoc)(doc);
      return {
        indexText: buildResponsibilityIndexText(r),
        metadata: buildResponsibilityMetadata(r),
      };
    },
  },
  article: {
    query: `*[_id == $id && ${ARTICLE_PUBLISHED_FILTER}][0]{ ${ARTICLE_INDEX_PROJECTION} }`,
    buildIndex: (doc) => {
      const r = S.decodeUnknownSync(ArticleDoc)(doc);
      return {
        indexText: buildArticleIndexText(r),
        metadata: buildArticleMetadata(r),
      };
    },
  },
  page: {
    query: `*[_id == $id][0]{ ${PAGE_INDEX_PROJECTION} }`,
    buildIndex: (doc) => {
      const r = S.decodeUnknownSync(PageDoc)(doc);
      return {
        indexText: buildPageIndexText(r),
        metadata: buildPageMetadata(r),
      };
    },
  },
  photoGallery: {
    query: `*[_id == $id && ${GALLERY_INDEXABLE_FILTER}][0]{ ${GALLERY_INDEX_PROJECTION} }`,
    buildIndex: (doc) => {
      const r = S.decodeUnknownSync(GalleryDoc)(doc);
      return {
        indexText: buildGalleryIndexText(r),
        metadata: buildGalleryMetadata(r),
      };
    },
  },
};

const buildDocumentIndex = (
  _type: AllowedType,
  doc: Record<string, unknown>,
): { indexText: string; metadata: Record<string, string> } => {
  return typeDescriptors[_type].buildIndex(doc);
};

const queryForType = (type: AllowedType): string => {
  return typeDescriptors[type].query;
};

export const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : String(err);

// ─── Error → Response mapping ──────────────────────────────────────────────

export const toErrorResponse = (
  error: WebhookParseError | WebhookAuthError | WebhookServiceError,
): Response => {
  switch (error._tag) {
    case "WebhookParseError":
      return Response.json(
        { ok: false, error: error.code, code: "parse_failed" },
        { status: 400 },
      );
    case "WebhookAuthError":
      return new Response("Unauthorized", { status: 401 });
    case "WebhookServiceError":
      // dataset_mismatch is a deploy-time misconfiguration, identical on
      // every retry — never transient like the other codes below it. 409
      // (not 500) so Sanity's webhook delivery fails fast instead of
      // retrying with backoff and eventually disabling the endpoint, which
      // would also take down delivery for a correctly-configured deploy
      // sharing the same webhook config (#2833).
      if (error.code === "dataset_mismatch") {
        return Response.json(
          { ok: false, error: error.detail, code: error.code },
          { status: 409 },
        );
      }
      return Response.json(
        { ok: false, error: "Internal server error" },
        { status: 500 },
      );
  }
};

// ─── Effect pipeline ───────────────────────────────────────────────────────

const webhookEffect = (request: Request) =>
  Effect.gen(function* () {
    const embedding = yield* EmbeddingService;
    const vectorize = yield* VectorizeService;

    // 1. Read raw body
    const rawBody = yield* Effect.tryPromise({
      try: () => request.text(),
      catch: () => new WebhookParseError("invalid_json", "failed to read body"),
    });

    // 2. Verify Sanity signature. A secret that is not configured refuses the
    // request, as an unset one always has; the log names the var.
    const webhookSecret = yield* sanityWebhookSecret.pipe(
      Effect.tapError((error) => Effect.logError(`[webhook] ${error}`)),
      Effect.mapError(() => new WebhookAuthError()),
    );
    const valid = yield* Effect.tryPromise({
      try: () =>
        verifySanitySignature(
          request.headers,
          rawBody,
          Redacted.value(webhookSecret),
        ),
      catch: () => new WebhookAuthError(),
    });
    if (!valid) return yield* Effect.fail(new WebhookAuthError());

    // 2.5. Refuse when this worker's dataset doesn't match the index its
    // SEARCH_INDEX binding is configured for — the config-level guarantee in
    // wrangler.toml is not enough on its own (#2833). Gated ahead of both the
    // upsert and the delete paths: a delete from a mismatched worker could
    // just as easily remove a production vector that happens to share an id
    // with a staging document.
    // An unreadable dataset is that same refusal, as it was before Config
    // (#3880); the log names the var.
    const mismatch = yield* datasetIndexMismatch.pipe(
      Effect.tapError(logConfigError),
      Effect.mapError(
        (error) =>
          new WebhookServiceError(
            "dataset_mismatch",
            `SANITY_DATASET cannot be read: ${error}`,
          ),
      ),
    );
    if (mismatch) {
      return yield* Effect.fail(
        new WebhookServiceError("dataset_mismatch", mismatch),
      );
    }

    // 3. Parse JSON
    const parsed = yield* Effect.try({
      try: () => JSON.parse(rawBody) as unknown,
      catch: () => new WebhookParseError("invalid_json", "malformed JSON body"),
    });

    // 4. Validate payload via Effect Schema
    const payload = yield* S.decodeUnknownEffect(WebhookPayload)(parsed).pipe(
      Effect.mapError(
        () =>
          new WebhookParseError("invalid_shape", "schema validation failed"),
      ),
    );

    const { _id, _type } = payload;

    // 5. Check operation
    const operation = request.headers.get("sanity-operation") ?? "update";
    if (!isAllowedOp(operation)) {
      return Response.json({ ok: true, action: "skipped_unknown_operation" });
    }

    // Built ahead of the delete path, which needs it before the type gate.
    const sanityClient = createClient({
      ...(yield* sanityClientConfig.pipe(dieOnConfigError)),
      useCdn: false,
    });

    // 6. Delete path — ahead of the type gate on purpose. A retired type still
    // has vectors in the index from when it was indexed, and its delete
    // webhook is the only event that will ever name them; gating it on the
    // current ALLOWED_TYPES stranded every `responsibilityPath` vector, and one
    // stranded vector fails the whole search response, not just its own row.
    // Deleting an id the index does not hold is a no-op.
    //
    // The `sanity-operation` header is not covered by the signature, so a
    // replayed signed delivery can claim `delete` for a live document. Confirm
    // against the published dataset first; a failed lookup must surface as a
    // 500 (Sanity retries) and never as a skip.
    if (operation === "delete") {
      const stillExists = yield* Effect.tryPromise({
        try: () =>
          sanityClient.fetch<string | null>("*[_id == $id][0]._id", {
            id: _id,
          }),
        catch: (err) =>
          new WebhookServiceError("sanity_fetch_failed", errorMessage(err)),
      });
      if (stillExists !== null) {
        return Response.json({ ok: true, action: "skipped_still_exists" });
      }
      yield* vectorize
        .deleteByIds([_id])
        .pipe(
          Effect.mapError(
            (err) =>
              new WebhookServiceError("delete_failed", errorMessage(err)),
          ),
        );
      return Response.json({ ok: true, action: "deleted" });
    }

    // 7. Check document type
    if (!isAllowedType(_type)) {
      return Response.json({ ok: true, action: "skipped_unknown_type" });
    }
    const docType = _type;

    // 8. Fetch document from Sanity
    const doc = yield* Effect.tryPromise({
      try: () =>
        sanityClient.fetch<Record<string, unknown> | null>(
          queryForType(docType),
          { id: _id },
        ),
      catch: (err) =>
        new WebhookServiceError("sanity_fetch_failed", errorMessage(err)),
    });

    // No document came back: it is gone, or ARTICLE_PUBLISHED_FILTER (or
    // RESPONSIBILITY_ACTIVE_FILTER) now holds it out because it expired, is
    // future-dated, or was deactivated. Either way its vector must go now,
    // synchronously — an edit that flips `active` or sets `unpublishAt` in
    // the past still fires this very webhook, so this branch is what deletes
    // it immediately rather than waiting on anything else. The nightly
    // sweep's reconciliation step (search/sanity-index-sync.ts, #2831) is
    // the backstop for the case this branch can't reach: `unpublishAt`
    // simply passing is a time transition, not a Sanity mutation, so it
    // fires no webhook of its own — the sweep after it runs is the only
    // thing that ever prunes it.
    if (!doc) {
      yield* vectorize
        .deleteByIds([_id])
        .pipe(
          Effect.mapError(
            (err) =>
              new WebhookServiceError("delete_failed", errorMessage(err)),
          ),
        );
      return Response.json({ ok: true, action: "skipped_not_found" });
    }

    // 9. Build index text + metadata
    const { indexText, metadata } = yield* Effect.try({
      try: () => buildDocumentIndex(docType, doc),
      catch: (err) =>
        new WebhookServiceError(
          "invalid_document",
          `document validation failed for ${docType}: ${errorMessage(err)}`,
        ),
    });

    // 10. Embed
    const vector = yield* embedding
      .embed(indexText)
      .pipe(
        Effect.mapError(
          (err) =>
            new WebhookServiceError("embedding_failed", errorMessage(err)),
        ),
      );

    // 11. Upsert vector
    yield* vectorize
      .upsert([{ id: _id, values: vector, metadata }])
      .pipe(
        Effect.mapError(
          (err) => new WebhookServiceError("upsert_failed", errorMessage(err)),
        ),
      );

    // VectorizeServiceLive records `_id` in the search-index manifest itself
    // now that the upsert above is confirmed (#2855) — a document whose
    // entire visible life fits between two nightly sweeps (published and
    // unpublished the same day) is tracked from this call onward, with
    // nothing further for this handler to do.
    return Response.json({ ok: true, action: "indexed" });
  });

// ─── Public handler ────────────────────────────────────────────────────────

export type WebhookLayer = Layer.Layer<EmbeddingService | VectorizeService>;

export const handleIndexWebhook = async (
  request: Request,
  env: WorkerEnv,
  layer?: WebhookLayer,
): Promise<Response> => {
  const envLayer = WorkerEnvLive(env);
  const serviceLayer =
    layer ?? Layer.mergeAll(EmbeddingServiceLive, VectorizeServiceLive);

  return await Effect.runPromise(
    webhookEffect(request).pipe(
      Effect.provide(serviceLayer),
      // KvCacheService.layer is here only for VectorizeServiceLive's manifest-marker
      // write (#2873) — webhookEffect itself never asks for KvCacheService,
      // and providing it unconditionally is harmless when `layer` is a test
      // double whose mocked VectorizeService never reaches it.
      Effect.provide(KvCacheService.layer),
      Effect.provide(envLayer),
      Effect.tapError((error) =>
        Effect.sync(() => {
          if (error._tag === "WebhookServiceError") {
            console.error(`[webhook] ${error.code}: ${error.detail}`);
          }
        }),
      ),
      Effect.catch((error) => Effect.succeed(toErrorResponse(error))),
      Effect.catchDefect(() =>
        Effect.succeed(
          Response.json(
            { ok: false, error: "internal error", code: "internal" },
            { status: 500 },
          ),
        ),
      ),
    ),
  );
};
