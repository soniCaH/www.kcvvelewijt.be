/**
 * `/share` as a plain view of its data (#3995, ADR 0003): the story generator.
 */
import { SharePage } from "@/components/share";
import type { SharePageData } from "./loader";

export const SharePageView = ({ pageKey, ...props }: SharePageData) => (
  // A new key per deep link: client navigation between two links starts the
  // tool afresh instead of keeping the first link's state.
  <SharePage key={pageKey} {...props} />
);
