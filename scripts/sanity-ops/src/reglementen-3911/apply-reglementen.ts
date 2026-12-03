/**
 * The Page `Reglementen en beleid` at `/club/reglementen` (#3911): uploads the
 * eight policy PDFs as Sanity file assets and creates the Page with its document
 * cards. Dry run by default: prints what it would upload and create, writes
 * nothing.
 *
 * The PDFs are not in the repo; point the script at the folder that holds them.
 * The dataset is an argument, never a default.
 *
 *   pnpm --filter @kcvv/sanity-ops reglementen --dataset staging --pdf-dir <dir>             # dry run
 *   pnpm --filter @kcvv/sanity-ops reglementen --dataset staging --pdf-dir <dir> --execute   # write
 *   CONFIRM_PRODUCTION_REGLEMENTEN=yes pnpm --filter @kcvv/sanity-ops reglementen \
 *     --dataset production --pdf-dir <dir> --execute
 *
 * Idempotent: Sanity gives an identical file the asset it already has, and the
 * Page is created only when it is absent. A second run changes nothing, and a
 * Page an editor changed since is left alone (reported as "differs").
 */
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DOCUMENTS,
  PAGE_ID,
  PAGE_SLUG,
  assetIdFor,
  buildPage,
  decide,
  preflight,
} from "./plan";

const argValue = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

const EXECUTE = process.argv.includes("--execute");
const dataset = argValue("--dataset");
const pdfDir = argValue("--pdf-dir");

const usage =
  "Usage: reglementen --dataset <staging|production> --pdf-dir <folder with the 8 PDFs> [--execute]";

const main = async () => {
  if (dataset !== "staging" && dataset !== "production") {
    console.error(`Refusing to run on dataset "${dataset ?? ""}".\n${usage}`);
    process.exit(1);
  }
  if (!pdfDir) {
    console.error(`No --pdf-dir.\n${usage}`);
    process.exit(1);
  }

  // The shared client reads the dataset from the environment when it loads, so
  // it is set from the argument first. The guard below reads the dataset the
  // client really uses: `getCliClient({dataset})` silently ignores that option.
  process.env.SANITY_DATASET = dataset;
  const { client, draftAwareClient } = await import("../shared/sanity-client");
  if (client.config().dataset !== dataset) {
    console.error(
      `The client uses "${client.config().dataset}", not "${dataset}".`,
    );
    process.exit(1);
  }

  // Every file must be there and be a PDF before anything is read or written.
  const files = DOCUMENTS.map((doc) => {
    const path = join(pdfDir, doc.pdf);
    if (!existsSync(path)) {
      console.error(`Missing PDF: ${path}`);
      process.exit(1);
    }
    const bytes = readFileSync(path);
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") {
      console.error(`Not a PDF: ${path}`);
      process.exit(1);
    }
    return {
      doc,
      path,
      size: bytes.length,
      sha1: createHash("sha1").update(bytes).digest("hex"),
    };
  });

  // `perspective: "raw"` on purpose (`draftAwareClient`): a draft or a version of
  // the page would be published over this write, so they must be seen.
  const holders = await draftAwareClient.fetch<string[]>(
    `*[_type == "page" && (_id == $id || _id == $draft || slug.current == $slug || (_id in path("versions.**") && string::split(_id, ".")[2] == $id))]._id`,
    { id: PAGE_ID, draft: `drafts.${PAGE_ID}`, slug: PAGE_SLUG },
  );
  const errors = preflight({ holders });
  if (errors.length > 0) {
    console.error(`\nRefusing to run — ${errors.length} problem(s):`);
    for (const e of errors) console.error(`  ✗ ${e}`);
    process.exit(1);
  }

  const existingAssets = new Set(
    await client.fetch<string[]>(
      `*[_type == "sanity.fileAsset" && _id in $ids]._id`,
      { ids: files.map((f) => assetIdFor(f.sha1)) },
    ),
  );

  console.log(`\nDataset ${dataset}:`);
  console.log("\nPDFs:");
  for (const f of files) {
    const id = assetIdFor(f.sha1);
    console.log(
      `  ${existingAssets.has(id) ? "already there" : "to upload   "}  ${f.doc.pdf} (${Math.round(f.size / 1024)} KB, ${f.doc.pages} bladen) → ${id}`,
    );
  }

  const page = buildPage(
    Object.fromEntries(files.map((f) => [f.doc.key, assetIdFor(f.sha1)])),
  );
  const existing = await draftAwareClient.fetch<Record<string, unknown> | null>(
    `*[_id == $id][0]{ _id, _type, title, slug, metaDescription, body, closingCta }`,
    { id: PAGE_ID },
  );
  const decision = decide(existing, page);
  console.log(
    `\nPage ${PAGE_ID} → /club/${PAGE_SLUG}: ${
      {
        create: "will be created",
        unchanged: "exists and reads the same — nothing to do",
        differs:
          "exists and reads differently (edited in the Studio since?) — left alone",
      }[decision.action]
    }.`,
  );

  if (!EXECUTE) {
    console.log("\nDry run — nothing written. Add --execute to write.");
    return;
  }
  if (
    dataset === "production" &&
    process.env.CONFIRM_PRODUCTION_REGLEMENTEN !== "yes"
  ) {
    console.error(
      "\nRefusing to write production without CONFIRM_PRODUCTION_REGLEMENTEN=yes.",
    );
    process.exit(1);
  }

  for (const f of files) {
    const id = assetIdFor(f.sha1);
    if (existingAssets.has(id)) continue;
    const asset = await client.assets.upload("file", createReadStream(f.path), {
      filename: f.doc.pdf,
      contentType: "application/pdf",
    });
    if (asset._id !== id) {
      throw new Error(`Uploaded ${f.doc.pdf} as ${asset._id}, expected ${id}.`);
    }
    console.log(`Uploaded ${f.doc.pdf} → ${asset._id}`);
  }

  if (decision.action === "create") {
    const created = await client.create(page);
    console.log(`\nCreated ${created._id}.`);
  }
  console.log(`\nDone on ${dataset}.`);
};

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
