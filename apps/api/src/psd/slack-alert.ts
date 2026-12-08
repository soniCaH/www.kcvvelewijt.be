/**
 * Slack incident/drift alert payloads for PSD failures (#2329).
 *
 * The payload builders are framework-free so both the `PsdGate` Durable
 * Object (incident pings, plain async: it runs `postSlack` with
 * `Effect.runPromise`) and the Effect-based KV cache serve-stale path
 * (slow-drift nudge) can share them. `postSlack` is an Effect that requires
 * `HttpClient` (#3987), best-effort and a no-op when the webhook secret is
 * absent (same pattern as RESEND_API_KEY) — a down Slack must never break the
 * read path.
 */
import { Duration, Effect, Redacted } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";
import type { IncidentAlert } from "./incident";
import type { StaffGaps } from "../sanity/projection";

/** Human duration, coarse: "3d 4h", "5h 12m", "45m", "30s". */
export const formatDuration = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
};

export interface IncidentContext {
  /** Cache key / endpoint that triggered the transition. */
  readonly key: string;
  /** HTTP status of the failure (e.g. 429), when known. */
  readonly status?: number;
  /** Stringified upstream error, when known. */
  readonly error?: string;
  /** Age of the stale value being served (ms), when one exists. */
  readonly staleAgeMs?: number;
}

/** Message for an incident state change (outage start / recovery). */
export const buildIncidentMessage = (
  alert: IncidentAlert,
  ctx: IncidentContext,
): string => {
  if (alert.kind === "recovery") {
    return `:large_green_circle: *PSD recovered* — \`${ctx.key}\` after ${formatDuration(
      alert.durationMs,
    )} of failures.`;
  }
  const status = ctx.status ? ` (HTTP ${ctx.status})` : "";
  const detail = ctx.error ? `: ${ctx.error}` : "";
  const stale =
    ctx.staleAgeMs !== undefined
      ? ` Serving stale (${formatDuration(ctx.staleAgeMs)} old) until it recovers.`
      : " Serving stale until it recovers.";
  return `:red_circle: *PSD outage started* — \`${ctx.key}\`${status} is failing${detail}.${stale}`;
};

export interface DriftContext {
  /** Cache key / endpoint serving stale. */
  readonly key: string;
  /** Absolute age of the served value. */
  readonly staleAgeMs: number;
  /** How long stale reads have gone without a refresh landing (#3566). */
  readonly failingForMs: number;
  /** False for caches that do not hold PSD data (`related:*`). */
  readonly psdBacked: boolean;
  /** Hard TTL — the value is evicted (the "cliff") once stale age reaches this. */
  readonly hardTtlMs: number;
  /** HTTP status of the failing refresh, when known. */
  readonly status?: number;
}

/** Message for the slow-drift nudge: stale data creeping toward the hard cliff. */
export const buildDriftMessage = (ctx: DriftContext): string => {
  const timeToCliff = Math.max(0, ctx.hardTtlMs - ctx.staleAgeMs);
  const status = ctx.status ? ` (last refresh: HTTP ${ctx.status})` : "";
  const what = ctx.psdBacked ? "PSD data" : "Cached data";
  return `:warning: *${what} drifting stale* — \`${ctx.key}\` is ${formatDuration(
    ctx.staleAgeMs,
  )} old${status}, not refreshed for ${formatDuration(
    ctx.failingForMs,
  )} of reads; ${formatDuration(timeToCliff)} until it drops off the hard-expiry cliff.`;
};

/** Message for the PSD on-demand daily budget being reached (#3468). */
export const buildPsdBudgetMessage = (ctx: {
  readonly day: string;
  readonly spent: number;
  readonly budget: number;
}): string => {
  return `:no_entry: *PSD on-demand budget reached* — ${ctx.spent}/${ctx.budget} PSD calls on ${ctx.day} (UTC). Cold cache misses fail until midnight UTC; cached pages keep serving, the nightly sync still runs.`;
};

export interface JobAlertContext {
  /** Name of the scheduled job (e.g. "psd-sanity-sync", "sanity-index-sync"). */
  readonly job: string;
  /** How many consecutive runs have failed — the current streak on a
   * `job-failure` alert, or the streak that just ended on a `job-recovery`. */
  readonly consecutiveFailures: number;
  /** Stringified error from the failing run, when known. */
  readonly error?: string;
}

/**
 * State transition for the debounced scheduled-job failure signal (#2870) —
 * deliberately its own union, not {@link IncidentAlert}. This never feeds
 * `IncidentTracker`: a failed nightly cron is not the same event as PSD
 * being down for visitors. See `psd/job-alert.ts`.
 */
export type JobAlert =
  { readonly kind: "job-failure" } | { readonly kind: "job-recovery" };

/** Message for a scheduled-job failure/recovery transition. */
export const buildJobAlertMessage = (
  alert: JobAlert,
  ctx: JobAlertContext,
): string => {
  const runs = ctx.consecutiveFailures === 1 ? "run" : "runs";
  if (alert.kind === "job-recovery") {
    return `:large_green_circle: *Scheduled job recovered* — \`${ctx.job}\` succeeded after ${ctx.consecutiveFailures} failed ${runs}.`;
  }
  const detail = ctx.error ? `: ${ctx.error}` : "";
  return `:red_circle: *Scheduled job failing* — \`${ctx.job}\` has now failed ${ctx.consecutiveFailures} consecutive ${runs}${detail}.`;
};

const STUDIO_EDIT_URL = "https://kcvvelewijt.sanity.studio/intent/edit";

/** Slack mrkdwn treats `&`, `<`, `>` as control characters. */
export const escapeSlack = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const studioLink = (id: string, type: string): string =>
  `<${STUDIO_EDIT_URL}/id=${id};type=${type}|open in Studio>`;

/**
 * Weekly staff-gaps nudge (#3561): one section per non-empty group, each
 * with its count and a Studio link per item. `null` when there is nothing
 * to report — the caller then posts nothing.
 */
export const buildStaffGapsMessage = (gaps: StaffGaps): string | null => {
  const name = (value: string | null, fallback: string) =>
    escapeSlack(value ?? fallback);
  const sections: Array<[string, string[]]> = [
    [
      "Staff without a role",
      gaps.emptyRoles.map(
        (r) =>
          `• ${name(r.teamName, "(no team name)")} — ${name(r.memberName, "(no name)")} ${studioLink(r.teamId, "team")}`,
      ),
    ],
    [
      "Staff without a photo",
      gaps.noPhoto.map(
        (s) =>
          `• ${name(s.name, "(no name)")} ${studioLink(s.id, "staffMember")}`,
      ),
    ],
    [
      "Coordinator positions not filled",
      gaps.coordinators
        .map((c) => {
          const why = [
            c.active ? null : "inactive",
            c.memberCount === 0 ? "no member" : null,
          ]
            .filter(Boolean)
            .join(", ");
          return `• ${escapeSlack(c.roleCode)} — ${name(c.title, "(no title)")} (${why}) ${studioLink(c.id, "organigramNode")}`;
        })
        .concat(
          gaps.missingRoleCodes.map(
            (code) =>
              `• ${escapeSlack(code)} — no organigram node with this role code`,
          ),
        ),
    ],
  ];
  const filled = sections.filter(([, lines]) => lines.length > 0);
  if (filled.length === 0) return null;
  const total = filled.reduce((n, [, lines]) => n + lines.length, 0);
  const gapWord = total === 1 ? "gap" : "gaps";
  return [
    `:clipboard: *Weekly staff check* — ${total} ${gapWord} to fill in Studio.`,
    ...filled.map(
      ([title, lines]) => `\n*${title}* (${lines.length})\n${lines.join("\n")}`,
    ),
  ].join("\n");
};

/** Slack must answer within this or the ping is dropped (resolves `false`). */
const SLACK_TIMEOUT = Duration.seconds(3);

/**
 * Best-effort POST to a Slack incoming webhook, through `HttpClient`. An
 * Effect that requires the client, not a service: the entry point (or the
 * service that wraps it) provides one. Resolves `false` and does nothing when
 * `webhookUrl` is absent (local/dev without the secret). Never fails —
 * resolves `true` only once the webhook has actually confirmed the POST
 * (2xx), and logs (never fails on) a non-2xx answer or a network failure. The
 * boolean exists so a caller that needs delivery confirmation —
 * `psd/job-alert.ts`'s failure-alert retry — can tell "confirmed delivered"
 * apart from "dropped silently", which used to look identical from the
 * outside (#2870 review: a dropped webhook POST used to debounce a whole
 * outage into never being announced at all).
 *
 * The webhook URL is the secret, so a failure logs the reason's name, never
 * the request (whose URL is that secret).
 */
export const postSlack = (
  webhookUrl: Redacted.Redacted<string> | undefined,
  text: string,
): Effect.Effect<boolean, never, HttpClient.HttpClient> =>
  Effect.gen(function* () {
    if (!webhookUrl) return false;
    const http = yield* HttpClient.HttpClient;
    // Every caller waits for this — the cron reporter, the DO incident ping and
    // the serve-stale nudge — so a Slack that accepts the connection and then
    // stalls would hang the very thing it is observing. The timeout lands in
    // the catch below as `false`, which is the honest answer: not delivered,
    // so a failure alert stays unannounced and the next run retries it.
    const status = yield* HttpClientRequest.post(
      Redacted.value(webhookUrl),
    ).pipe(
      HttpClientRequest.bodyJsonUnsafe({ text }),
      http.execute,
      Effect.tap((response) => response.text),
      Effect.map((response) => response.status),
      Effect.timeout(SLACK_TIMEOUT),
      // The webhook URL is the secret and sits in the path: Slack gets no
      // trace headers and the client span (which records the full URL) is off.
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
    );
    if (status < 200 || status >= 300) {
      yield* Effect.logError(
        `[slack-alert] postSlack: webhook responded HTTP ${status}`,
      );
      return false;
    }
    return true;
  }).pipe(
    // Best-effort: alerting must never break the caller it observes.
    // Logs the error's tag and, for an HttpClientError, its reason's tag —
    // never `message` or `request`, which carry the URL.
    Effect.catch((error) =>
      Effect.as(
        Effect.logError(
          `[slack-alert] postSlack: the POST failed: ${
            "reason" in error
              ? `${error._tag}/${error.reason._tag}`
              : error._tag
          }`,
        ),
        false,
      ),
    ),
  );
