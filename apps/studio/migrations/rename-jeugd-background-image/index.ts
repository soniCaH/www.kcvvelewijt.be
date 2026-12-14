/**
 * The production wrapper of `jeugdBackgroundImageMigration` in
 * `packages/sanity-studio/src/migrations/rename-jeugd-background-image.ts` (#4001). Rev-pinned and idempotent.
 * Run it by hand only, in the order the pull request of #4001 gives:
 *   npx sanity@latest migration run rename-jeugd-background-image --project vhb33jaz --dataset production --dry-run
 *   npx sanity@latest migration run rename-jeugd-background-image --project vhb33jaz --dataset production --no-dry-run
 */
import {jeugdBackgroundImageMigration} from '@kcvv/sanity-studio/migrations'

export default jeugdBackgroundImageMigration
