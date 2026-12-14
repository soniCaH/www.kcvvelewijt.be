/**
 * The production wrapper of `articleBodyImageMigration` in
 * `packages/sanity-studio/src/migrations/rename-article-body-image.ts` (#4001). Rev-pinned and idempotent.
 * Run it by hand only, in the order the pull request of #4001 gives:
 *   npx sanity@latest migration run rename-article-body-image --project vhb33jaz --dataset production --dry-run
 *   npx sanity@latest migration run rename-article-body-image --project vhb33jaz --dataset production --no-dry-run
 */
import {articleBodyImageMigration} from '@kcvv/sanity-studio/migrations'

export default articleBodyImageMigration
