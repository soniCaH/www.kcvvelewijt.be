/**
 * The Page `Reglementen en beleid` at `/club/reglementen` (#3911): uploads the
 * eight policy PDFs as Sanity file assets, creates the Page with its document
 * cards, and then rewrites `/club/downloads` so it keeps its Aangiftes, drops
 * the policy PDF rows and links to the new Page. Dry run by default: prints what
 * it would upload, create and change (the before and after rows of the
 * downloads page), writes nothing.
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
 * Page an editor changed since is left alone (reported as "differs"). The
 * downloads page is changed only after the Page exists, pinned to the revision
 * read (a save in between fails the patch), and not at all while it has a draft.
 */
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DOCUMENTS,
  DOWNLOADS_ID,
  PAGE_ID,
  PAGE_SLUG,
  assetIdFor,
  buildPage,
  decide,
  describeItem,
  planDownloads,
  preflight,
  type DownloadsDoc,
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
  const downloadsDrafts = await draftAwareClient.fetch<string[]>(
    `*[_id == $draft || (_id in path("versions.**") && string::split(_id, ".")[2] == $id)]._id`,
    { draft: `drafts.${DOWNLOADS_ID}`, id: DOWNLOADS_ID },
  );
  const errors = preflight({ holders, downloadsDrafts });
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

  // The downloads page, read raw so the revision pinned below is the published one.
  const downloads = await draftAwareClient.fetch<DownloadsDoc | null>(
    `*[_id == $id][0]{ _id, _rev, body }`,
    { id: DOWNLOADS_ID },
  );
  const downloadsPlan = downloads
    ? planDownloads(downloads, new Set(files.map((f) => assetIdFor(f.sha1))))
    : null;
  console.log(`\nPage ${DOWNLOADS_ID} → /club/downloads:`);
  if (!downloadsPlan) {
    console.log("  not found in this dataset — nothing to change.");
  } else if (downloadsPlan.action === "unchanged") {
    console.log("  already in the target shape — nothing to do. Rows:");
    for (const line of downloadsPlan.kept) console.log(`    ${line}`);
  } else {
    console.log("  before:");
    for (const line of downloadsPlan.before) console.log(`    ${line}`);
    console.log("  after (rows that stay are left alone):");
    for (const line of downloadsPlan.after) console.log(`    ${line}`);
  }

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

  // Only now, with the Page in place: no link may point at a missing Page.
  if (downloadsPlan?.action === "update") {
    await client
      .patch(downloadsPlan.id)
      .ifRevisionId(downloadsPlan.rev)
      .set({ body: downloadsPlan.body })
      .commit();
    console.log(
      `Rewrote ${downloadsPlan.id} (${describeItem(downloadsPlan.body[0]!)}).`,
    );
  }
  console.log(`\nDone on ${dataset}.`);
};

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
