import Link from "next/link";
import { LinkPendingDots } from "@/components/design-system";

export const CONTACT_HREF = "/club/contact";

/** What an empty box says. A key card and a ledger row both carry it. */
const VACANT_LABEL = "plek vrij — iets voor jou?";

/** The vacancy as a link to the contact page. */
export const VacantLink = ({ className }: { className?: string }) => {
  return (
    <Link
      href={CONTACT_HREF}
      className={`text-jersey-deep text-body-sm font-semibold underline ${className ?? ""}`}
    >
      {VACANT_LABEL}
      <LinkPendingDots />
    </Link>
  );
};
