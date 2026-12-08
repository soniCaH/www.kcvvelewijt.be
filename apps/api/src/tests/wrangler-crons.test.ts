/**
 * `wrangler.toml` schedules the exact cron strings the `scheduled` handler
 * matches (#3561, #3570). A Node test: workerd has no host file system.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BIRTHDAY_CRON } from "../sync/birthday-post";
import { STAFF_GAPS_CRON } from "../sync/staff-gaps-check";

const toml = readFileSync(join(__dirname, "../../wrangler.toml"), "utf8");

describe("wrangler.toml crons", () => {
  it("schedules the weekly staff-gaps cron the handler matches", () => {
    // Cloudflare numbers weekdays 1 = Sunday, so the cron names its day.
    expect(toml).toContain(`"${STAFF_GAPS_CRON}"`);
  });

  it("schedules the daily birthday cron the handler matches", () => {
    expect(toml).toContain(`"${BIRTHDAY_CRON}"`);
  });
});
