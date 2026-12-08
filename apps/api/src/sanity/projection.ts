import type { SanityClient } from "@sanity/client";
import { Context, Effect, Layer, Schema as S, Struct } from "effect";
import {
  TVJO_ROLE_CODE,
  YOUTH_COORDINATOR_ROLE_CODES,
} from "@kcvv/api-contract";
import { derivePsdTeamLabel } from "../psd/transforms";
import type { PlayerImageState, StaffImageState } from "./types";
import { parseErrorPaths } from "../parse-error-paths";
import { SanityClientService } from "./client";

// ─── Error ────────────────────────────────────────────────────────────────────

export class SanityQueryError extends S.TaggedError<SanityQueryError>()(
  "SanityQueryError",
  {
    message: S.String,
    cause: S.optional(S.Defect()),
  },
) {}

/** A role's contact box; `holder` is null for a vacant or inactive box. */
export const FormRoutingContactBox = S.Struct({
  functionTitle: S.NullOr(S.String),
  holder: S.NullOr(
    S.Struct({
      firstName: S.NullOr(S.String),
      lastName: S.NullOr(S.String),
    }),
  ),
});
export type FormRoutingContactBox = typeof FormRoutingContactBox.Type;

const roleBoxes = S.NullOr(FormRoutingContactBox);

/**
 * Per-role admin-notification recipients and contact boxes from the
 * formRoutingConfig singleton. A blank Studio field reads as `null`;
 * `contacts` is absent in a config cached before the contact boxes existed.
 */
export const FormRoutingConfig = S.Struct({
  speler: S.NullOr(S.String),
  jeugdspeler: S.NullOr(S.String),
  vrijwilliger: S.NullOr(S.String),
  trainer: S.NullOr(S.String),
  scheidsrechter: S.NullOr(S.String),
  contacts: S.optional(
    S.Struct({
      speler: roleBoxes,
      jeugdspeler: roleBoxes,
      vrijwilliger: roleBoxes,
      trainer: roleBoxes,
      scheidsrechter: roleBoxes,
    }).mapFields(Struct.map(S.optional)),
  ),
});
export type FormRoutingConfig = typeof FormRoutingConfig.Type;

/** The weekly staff-gaps nudge's read (#3561) — see `sync/staff-gaps-check.ts`. */
export interface StaffGaps {
  /** One row per team staff entry whose role is still empty ("not done yet"; `andere` is a real answer). */
  readonly emptyRoles: ReadonlyArray<{
    readonly teamId: string;
    readonly teamName: string | null;
    readonly memberName: string | null;
  }>;
  /** Staff members on those teams with neither an editor `photo` nor a synced `psdImage`. */
  readonly noPhoto: ReadonlyArray<{
    readonly id: string;
    readonly name: string | null;
  }>;
  /** Coordinator organigram nodes that are inactive or have no live member. */
  readonly coordinators: ReadonlyArray<{
    readonly id: string;
    readonly roleCode: string;
    readonly title: string | null;
    readonly active: boolean;
    /** Live members only — an archived or dangling reference does not count. */
    readonly memberCount: number;
  }>;
  /** Coordinator role codes no organigram node carries at all. */
  readonly missingRoleCodes: ReadonlyArray<string>;
}

/** A current player or staff member with a stored birth date — the birthday post's read (#3570). */
export interface BirthdayPerson {
  readonly name: string;
  /** "YYYY-MM-DD" as stored on the Sanity document. */
  readonly birthDate: string;
  /** Team name, or the staff function when the person is on no team. */
  readonly label: string | null;
}

/** Organigram role codes the weekly nudge expects to be filled (#3420 Q9). */
export const COORDINATOR_ROLE_CODES = [
  TVJO_ROLE_CODE,
  ...Object.values(YOUTH_COORDINATOR_ROLE_CODES),
];

const ACTIVE_PSD_TEAM = `_type == "team" && archived != true && defined(psdId) && psdId != ""`;

/** A node's members the web shows (`members[@->archived != true]->`, minus dangling refs). */
const LIVE_MEMBERS = `coalesce(members[defined(@->_id) && @->archived != true], [])`;

// Inactive boxes count as vacant (same rule as the staff-gaps check below). First live member only.
const CONTACT_BOX = (role: string) =>
  `"${role}": ${role}Contact->{ "functionTitle": title, "holder": select(active == true => ${LIVE_MEMBERS}[0]->{ firstName, lastName }) }`;

export const FORM_ROUTING_QUERY = `*[_type == "formRoutingConfig"][0]{ speler, jeugdspeler, vrijwilliger, trainer, scheidsrechter, "contacts": { ${["speler", "jeugdspeler", "vrijwilliger", "trainer", "scheidsrechter"].map(CONTACT_BOX).join(", ")} } }`;

const STAFF_GAPS_QUERY = `{
  "emptyRoles": *[${ACTIVE_PSD_TEAM}] | order(name asc) {
    "teamId": _id,
    "teamName": name,
    "entries": staff[!defined(role) || role == ""]{ "firstName": member->firstName, "lastName": member->lastName }
  }[count(entries) > 0],
  "noPhoto": *[_type == "staffMember" && !defined(photo) && !defined(psdImage)
    && _id in *[${ACTIVE_PSD_TEAM}].staff[].member._ref] | order(lastName asc) {
    "id": _id, firstName, lastName
  },
  "coordinators": *[_type == "organigramNode" && roleCode in $coordinatorCodes
    && (active != true || count(${LIVE_MEMBERS}) == 0)] | order(roleCode asc) {
    "id": _id, roleCode, title, "active": active == true, "memberCount": count(${LIVE_MEMBERS})
  },
  "missingRoleCodes": $coordinatorCodes[!(@ in *[_type == "organigramNode"].roleCode)]
}`;

/**
 * "Current" mirrors the web: not archived, and either on a non-archived,
 * nav-visible team (`references()` matches `players[]` and `staff[].member`)
 * or, for staff, a member of an active organigram node.
 */
const CURRENT_TEAMS_OF_MEMBER = `*[_type == "team" && archived != true && showInNavigation != false && references(^._id)]`;

const BIRTHDAY_QUERY = `*[_type in ["player", "staffMember"] && archived != true && defined(birthDate) && (
  count(${CURRENT_TEAMS_OF_MEMBER}) > 0
  || (_type == "staffMember" && _id in *[_type == "organigramNode" && active == true].members[]._ref)
)] {
  firstName, lastName, birthDate,
  "team": ${CURRENT_TEAMS_OF_MEMBER} | order(name asc)[0]{ name, age },
  "role": functionTitle
}`;

const fullName = (p: {
  firstName: string | null;
  lastName: string | null;
}): string | null =>
  [p.firstName, p.lastName].filter(Boolean).join(" ") || null;

// ─── Service ──────────────────────────────────────────────────────────────────

export interface SanityProjectionInterface {
  /** Fetch PSD IDs of all teams where showInNavigation is not false. */
  readonly getVisibleTeamPsdIds: () => Effect.Effect<
    string[],
    SanityQueryError
  >;
  /** Fetch existing psdImageUrl + psdImage presence for all player docs. */
  readonly getPlayersImageState: () => Effect.Effect<
    Map<string, PlayerImageState>,
    SanityQueryError
  >;
  /** Fetch existing psdImageUrl + psdImage presence for all staff docs. */
  readonly getStaffImageState: () => Effect.Effect<
    Map<string, StaffImageState>,
    SanityQueryError
  >;
  /** Fetch PSD IDs of all non-archived players. */
  readonly getActivePlayerPsdIds: () => Effect.Effect<
    string[],
    SanityQueryError
  >;
  /** Fetch PSD IDs of all non-archived staff members. */
  readonly getActiveStaffPsdIds: () => Effect.Effect<
    string[],
    SanityQueryError
  >;
  /** Fetch PSD IDs of the players a team document currently references (empty when the team doc is missing). */
  readonly getTeamPlayerPsdIds: (
    teamPsdId: string,
  ) => Effect.Effect<string[], SanityQueryError>;
  /** Fetch PSD IDs of all non-archived teams. */
  readonly getActiveTeamPsdIds: () => Effect.Effect<string[], SanityQueryError>;
  /** Fetch PSD IDs of staff members referenced by active organigramNode or responsibility documents. */
  readonly getProtectedStaffPsdIds: () => Effect.Effect<
    string[],
    SanityQueryError
  >;
  /** One read of every staff/coordinator gap the weekly Slack nudge reports (#3561). */
  readonly getStaffGaps: () => Effect.Effect<StaffGaps, SanityQueryError>;
  /** One read of every current player and staff member with a birth date (#3570). */
  readonly getBirthdayPeople: () => Effect.Effect<
    BirthdayPerson[],
    SanityQueryError
  >;
  /** Fetch the formRoutingConfig singleton (null per-role field → no override). */
  readonly getFormRoutingConfig: () => Effect.Effect<
    FormRoutingConfig | null,
    SanityQueryError
  >;
  /**
   * Live EK Darts signup counts (#3812): published documents only (the client
   * reads the `published` perspective), never cached, never stored.
   * `teams` are the ones holding one of the 24 spots; `waitlist` the rest.
   */
  readonly getDartsCounts: () => Effect.Effect<
    { teams: number; waitlist: number },
    SanityQueryError
  >;
  /**
   * A published signup with this team name (case and whitespace insensitive)
   * AND this captain e-mail, or null. A resubmit after a timed-out request is
   * then a no-op (#3812). `number` is its spot, or its place on the wachtlijst,
   * in submission order.
   */
  readonly findDartsSignup: (input: {
    teamName: string;
    captainEmail: string;
  }) => Effect.Effect<
    { waitlist: boolean; number: number } | null,
    SanityQueryError
  >;
}

export class SanityProjectionService extends Context.Service<
  SanityProjectionService,
  SanityProjectionInterface
>()("@kcvv/api/SanityProjectionService") {
  static readonly layerWithoutDependencies = Layer.effect(
    SanityProjectionService,
    Effect.gen(function* () {
      const sanity = yield* SanityClientService;

      // One read. A client that cannot be built (a missing var) and a failed
      // query are both a `SanityQueryError`: the caller handles one failure.
      const read = <A>(
        message: string,
        run: (client: SanityClient) => Promise<A>,
      ) =>
        sanity.client.pipe(
          Effect.flatMap((client) =>
            Effect.tryPromise({ try: () => run(client), catch: (e) => e }),
          ),
          Effect.mapError((cause) => new SanityQueryError({ message, cause })),
        );

      const psdIdRows = (message: string, query: string) =>
        read(message, (client) =>
          client.fetch<Array<{ psdId: string }>>(query),
        ).pipe(Effect.map((rows) => rows.map((r) => r.psdId)));

      const imageState = (message: string, type: "player" | "staffMember") =>
        read(message, (client) =>
          client.fetch<
            Array<{
              psdId: string;
              psdImageUrl: string | null;
              hasPsdImage: boolean;
            }>
          >(
            `*[_type == "${type}" && defined(psdId) && psdId != ""] { psdId, psdImageUrl, "hasPsdImage": defined(psdImage) }`,
          ),
        ).pipe(
          Effect.map(
            (rows) =>
              new Map(
                rows.map((r) => [
                  r.psdId,
                  { psdImageUrl: r.psdImageUrl, hasPsdImage: r.hasPsdImage },
                ]),
              ),
          ),
        );

      const nonEmptyIds = (rows: ReadonlyArray<string | null>) =>
        rows.filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        );

      return SanityProjectionService.of({
        getVisibleTeamPsdIds: Effect.fn(
          "SanityProjectionService.getVisibleTeamPsdIds",
        )(function* () {
          const rows = yield* read(
            "Failed to fetch visible team PSD IDs",
            (c) =>
              c.fetch<Array<string | null>>(
                `*[_type == "team" && showInNavigation != false].psdId`,
              ),
          );
          return nonEmptyIds(rows);
        }),

        getPlayersImageState: Effect.fn(
          "SanityProjectionService.getPlayersImageState",
        )(function* () {
          return yield* imageState(
            "Failed to fetch player image state",
            "player",
          );
        }),

        getStaffImageState: Effect.fn(
          "SanityProjectionService.getStaffImageState",
        )(function* () {
          return yield* imageState(
            "Failed to fetch staff image state",
            "staffMember",
          );
        }),

        getActivePlayerPsdIds: Effect.fn(
          "SanityProjectionService.getActivePlayerPsdIds",
        )(function* () {
          return yield* psdIdRows(
            "Failed to fetch active player PSD IDs",
            `*[_type == "player" && archived != true && defined(psdId) && psdId != ""] { psdId }`,
          );
        }),

        getActiveStaffPsdIds: Effect.fn(
          "SanityProjectionService.getActiveStaffPsdIds",
        )(function* () {
          return yield* psdIdRows(
            "Failed to fetch active staff PSD IDs",
            `*[_type == "staffMember" && archived != true && defined(psdId) && psdId != ""] { psdId }`,
          );
        }),

        getTeamPlayerPsdIds: Effect.fn(
          "SanityProjectionService.getTeamPlayerPsdIds",
        )(function* (teamPsdId: string) {
          const rows = yield* read(
            `Failed to fetch player PSD IDs of team ${teamPsdId}`,
            (c) =>
              c.fetch<Array<string | null> | null>(
                `*[_type == "team" && psdId == $teamPsdId][0].players[]->psdId`,
                { teamPsdId },
              ),
          );
          return nonEmptyIds(rows ?? []);
        }),

        getActiveTeamPsdIds: Effect.fn(
          "SanityProjectionService.getActiveTeamPsdIds",
        )(function* () {
          return yield* psdIdRows(
            "Failed to fetch active team PSD IDs",
            `*[_type == "team" && archived != true && defined(psdId) && psdId != ""] { psdId }`,
          );
        }),

        getProtectedStaffPsdIds: Effect.fn(
          "SanityProjectionService.getProtectedStaffPsdIds",
        )(function* () {
          const rows = yield* read(
            "Failed to fetch protected staff PSD IDs",
            (c) =>
              c.fetch<Array<string | null>>(
                `*[_type == "staffMember" && defined(psdId) && psdId != "" && (
                _id in *[_type == "organigramNode" && active == true].members[]._ref
                ||
                _id in *[_type == "responsibility" && active == true].primaryContact.organigramNode->members[]._ref
                ||
                _id in *[_type == "responsibility" && active == true].steps[].contact.organigramNode->members[]._ref
              )].psdId`,
              ),
          );
          return nonEmptyIds(rows);
        }),

        getStaffGaps: Effect.fn("SanityProjectionService.getStaffGaps")(
          function* () {
            type Name = { firstName: string | null; lastName: string | null };
            const rows = yield* read("Failed to fetch staff gaps", (c) =>
              c.fetch<{
                emptyRoles: Array<{
                  teamId: string;
                  teamName: string | null;
                  entries: Name[];
                }>;
                noPhoto: Array<Name & { id: string }>;
                coordinators: StaffGaps["coordinators"];
                missingRoleCodes: string[];
              }>(STAFF_GAPS_QUERY, {
                coordinatorCodes: COORDINATOR_ROLE_CODES,
              }),
            );
            return {
              emptyRoles: rows.emptyRoles.flatMap((t) =>
                t.entries.map((e) => ({
                  teamId: t.teamId,
                  teamName: t.teamName,
                  memberName: fullName(e),
                })),
              ),
              noPhoto: rows.noPhoto.map((s) => ({
                id: s.id,
                name: fullName(s),
              })),
              coordinators: rows.coordinators,
              missingRoleCodes: rows.missingRoleCodes,
            } satisfies StaffGaps;
          },
        ),

        getBirthdayPeople: Effect.fn(
          "SanityProjectionService.getBirthdayPeople",
        )(function* () {
          const rows = yield* read("Failed to fetch birthday people", (c) =>
            c.fetch<
              Array<{
                firstName: string | null;
                lastName: string | null;
                birthDate: string;
                team: { name: string | null; age: string | null } | null;
                role: string | null;
              }>
            >(BIRTHDAY_QUERY),
          );
          return rows.flatMap((r) => {
            const name = fullName(r);
            return name === null
              ? []
              : [
                  {
                    name,
                    birthDate: r.birthDate,
                    // The raw PSD name reads "KCVVE  U11 " — label it like every other surface (#3598)
                    label: r.team?.name
                      ? derivePsdTeamLabel(r.team.name, r.team.age ?? "")
                      : r.role,
                  },
                ];
          });
        }),

        getFormRoutingConfig: Effect.fn(
          "SanityProjectionService.getFormRoutingConfig",
        )(function* () {
          const raw = yield* read("Failed to fetch form routing config", (c) =>
            c.fetch<unknown>(FORM_ROUTING_QUERY),
          );
          return yield* S.decodeUnknownEffect(S.NullOr(FormRoutingConfig))(
            raw,
          ).pipe(
            Effect.mapError(
              (error) =>
                new SanityQueryError({
                  message: `Invalid form routing config at: ${parseErrorPaths(error)}`,
                }),
            ),
          );
        }),

        getDartsCounts: Effect.fn("SanityProjectionService.getDartsCounts")(
          function* () {
            return yield* read("Failed to count darts signups", (c) =>
              c.fetch<{ teams: number; waitlist: number }>(
                `{
                "teams": count(*[_type == "dartsSignup" && waitlist != true]),
                "waitlist": count(*[_type == "dartsSignup" && waitlist == true])
              }`,
              ),
            );
          },
        ),

        findDartsSignup: Effect.fn("SanityProjectionService.findDartsSignup")(
          function* ({
            teamName,
            captainEmail,
          }: {
            teamName: string;
            captainEmail: string;
          }) {
            const normalize = (value: string) =>
              value.trim().replace(/\s+/g, " ").toLowerCase();
            return yield* read(
              "Failed to look up a darts signup",
              async (c) => {
                const rows = await c.fetch<
                  Array<{
                    teamName: string | null;
                    waitlist: boolean | null;
                    submittedAt: string | null;
                  }>
                >(
                  `*[_type == "dartsSignup" && lower(captainEmail) == $email]{ teamName, waitlist, submittedAt }`,
                  { email: normalize(captainEmail) },
                );
                const match = rows.find(
                  (row) =>
                    normalize(row.teamName ?? "") === normalize(teamName),
                );
                if (!match) return null;
                const waitlist = match.waitlist === true;
                // Rank among the signups in the same list; one without a
                // `submittedAt` (made by hand in the Studio) counts as first.
                const number = match.submittedAt
                  ? await c.fetch<number>(
                      `count(*[_type == "dartsSignup" && (waitlist == true) == $waitlist && submittedAt <= $at])`,
                      { waitlist, at: match.submittedAt },
                    )
                  : 1;
                return { waitlist, number: Math.max(1, number) };
              },
            );
          },
        ),
      });
    }),
  );

  static readonly layer = this.layerWithoutDependencies.pipe(
    Layer.provide(SanityClientService.layer),
  );
}
