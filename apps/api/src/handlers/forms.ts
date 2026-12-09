import { Clock, Effect, Option, Schema as S } from "effect";
import { HttpClient } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import {
  EMAIL_PATTERN,
  isMinorOn,
  PsdApi,
  HttpBadRequest,
  HttpServiceUnavailable,
  type MembershipRequest,
  type MembershipRole,
} from "@kcvv/api-contract";
import { SanityMutationService } from "../sanity/mutation";
import {
  FormRoutingConfig,
  SanityProjectionService,
  type SanityProjectionInterface,
} from "../sanity/projection";
import { KvCacheService, type KvCacheInterface } from "../cache/kv-cache";
import { EmailTransportService } from "../email/resend";
import { verifyTurnstile } from "../forms/turnstile";
import { validateMembershipRules } from "../forms/membership-rules";
import {
  buildMembershipEmails,
  type MembershipContact,
} from "../forms/membership-emails";
import {
  handleDartsSignup,
  handleDartsSpots,
  type DartsServices,
} from "./darts";

const DEFAULT_ADMIN_RECIPIENT = "info@kcvvelewijt.be";
const ROUTING_CACHE_KEY = "forms:routing-config";
const ROUTING_CACHE_TTL = 60 * 60; // 1h — config changes rarely; submissions are sparse

/** Cached per-role admin recipient + contact; falls back to info@ / no contact on any miss/error. */
const resolveRouting = (
  role: MembershipRole,
  projection: SanityProjectionInterface,
  cache: KvCacheInterface,
) =>
  Effect.gen(function* () {
    const cached = yield* cache.get(ROUTING_CACHE_KEY);
    // A cached value that fails the decode is a miss: refetch.
    const fromCache = cached
      ? Option.getOrNull(
          S.decodeUnknownOption(S.fromJsonString(FormRoutingConfig))(cached),
        )
      : null;

    const fetchAndCache = Effect.gen(function* () {
      const fetched = yield* projection.getFormRoutingConfig().pipe(
        Effect.tapError((error) =>
          Effect.logWarning(
            `[membership] routing config unreadable, falling back to the default recipient: ${error.message}`,
          ),
        ),
        Effect.orElseSucceed(() => null),
      );
      if (fetched) {
        yield* cache.set(
          ROUTING_CACHE_KEY,
          JSON.stringify(fetched),
          ROUTING_CACHE_TTL,
        );
      }
      return fetched;
    });
    const config = fromCache || (yield* fetchAndCache);

    // A blank or malformed Studio value would send the admin mail nowhere.
    const configured = config?.[role]?.trim();
    const adminRecipient =
      configured && EMAIL_PATTERN.test(configured)
        ? configured
        : DEFAULT_ADMIN_RECIPIENT;

    // A box without a nameable holder is vacant: no contact, today's wording.
    const box = config?.contacts?.[role];
    const name = [box?.holder?.firstName, box?.holder?.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ");
    const contact: MembershipContact | null = name
      ? { name, functionTitle: box?.functionTitle?.trim() || null }
      : null;

    return { adminRecipient, contact };
  });

/** What the forms group reads once at build and hands to its handlers (#3956). */
export interface MembershipServices extends DartsServices {
  readonly cache: KvCacheInterface;
}

/**
 * Handle a public membership-intake submission.
 *
 * Order: honeypot → Turnstile → business rules → persist (Sanity) → send
 * (Resend, best-effort). Persist-then-send means a captured application is
 * never lost to an email failure.
 */
export const handleMembership = (
  { projection, sanity, transport, http, cache }: MembershipServices,
  payload: MembershipRequest,
) =>
  Effect.gen(function* () {
    // 1. Honeypot — bots fill `company`. Pretend success, persist nothing.
    if (payload.company && payload.company.trim() !== "") {
      yield* Effect.logInfo(
        "[membership] honeypot tripped — dropping submission",
      );
      return { ok: true as const };
    }

    // 2. Turnstile spam check.
    const human = yield* verifyTurnstile(payload.turnstileToken).pipe(
      Effect.provideService(HttpClient.HttpClient, http),
    );
    if (!human) {
      return yield* Effect.fail(
        new HttpBadRequest({
          error: "Verificatie mislukt. Vernieuw de pagina en probeer opnieuw.",
        }),
      );
    }

    // 3. Cross-field business rules (minor flow, medical cert).
    const now = new Date(yield* Clock.currentTimeMillis);
    const fieldErrors = validateMembershipRules(payload, now);
    if (Object.keys(fieldErrors).length > 0) {
      return yield* Effect.fail(
        new HttpBadRequest({
          error: "Sommige velden ontbreken of zijn ongeldig.",
          fields: fieldErrors,
        }),
      );
    }

    const isMinor = isMinorOn(payload.birthDate, now);

    // 4. Persist first — failure here is the only one that fails the request.
    yield* sanity
      .writeMembershipApplication({
        role: payload.role,
        firstName: payload.firstName,
        lastName: payload.lastName,
        birthDate: payload.birthDate,
        gender: payload.gender,
        municipality: payload.municipality,
        email: payload.email,
        priorClub: payload.priorClub,
        remark: payload.remark,
        isMinor,
        parentEmail: payload.parentEmail,
        parentalConsent: payload.parentalConsent ?? false,
        medicalCertAcknowledged: payload.medicalCertAcknowledged ?? false,
        privacyAccepted: payload.privacyAccepted,
        submittedAt: now.toISOString(),
      })
      .pipe(
        Effect.mapError(
          () =>
            new HttpServiceUnavailable({
              error:
                "Je bericht kon niet worden opgeslagen. Probeer later opnieuw.",
            }),
        ),
      );

    // 5. Send acknowledgments + admin notification — best-effort.
    const { adminRecipient, contact } = yield* resolveRouting(
      payload.role,
      projection,
      cache,
    );
    const messages = buildMembershipEmails({
      payload,
      isMinor,
      adminRecipient,
      contact,
    });
    yield* Effect.forEach(
      messages,
      (message) =>
        transport
          .dispatchEmail(message)
          .pipe(
            Effect.catch((err) =>
              Effect.logError(
                `[membership] email dispatch failed: ${String(err)}`,
              ),
            ),
          ),
      { discard: true },
    );

    return { ok: true as const };
  });

export const FormsHandlers = HttpApiBuilder.group(
  PsdApi,
  "forms",
  Effect.fn(function* (handlers) {
    const services: MembershipServices = {
      projection: yield* SanityProjectionService,
      sanity: yield* SanityMutationService,
      transport: yield* EmailTransportService,
      http: yield* HttpClient.HttpClient,
      cache: yield* KvCacheService,
    };
    return handlers
      .handle("membershipForm", ({ payload }) =>
        handleMembership(services, payload),
      )
      .handle("dartsSignup", ({ payload }) =>
        handleDartsSignup(services, payload),
      )
      .handle("dartsSpots", () => handleDartsSpots(services.projection));
  }),
);
