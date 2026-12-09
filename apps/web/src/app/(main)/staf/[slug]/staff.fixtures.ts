/**
 * The staff member of the `/staf/[slug]` tests, as Sanity returns it
 * (`staffRow`, typed by typegen) and as the repository maps it (`staffVM`).
 */
import type { StaffDetailVM } from "@/lib/repositories/staff.repository";
import type { STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT } from "@/lib/sanity/sanity.types";

export type StaffRow = NonNullable<STAFF_MEMBER_BY_PSD_ID_QUERY_RESULT>;

/** A staff member with no photo, bio, position or responsibility. */
export const staffRow = (over: Partial<StaffRow> = {}): StaffRow => ({
  _id: "staff-10049",
  psdId: "10049",
  firstName: "Dennis",
  lastName: "Thyssens",
  email: null,
  phone: null,
  bio: null,
  photoUrl: null,
  psdImageUrl: null,
  organigramPositions: [],
  responsibilityPaths: [],
  ...over,
});

export const staffVM = (over: Partial<StaffDetailVM> = {}): StaffDetailVM => ({
  id: "staff-10049",
  psdId: "10049",
  firstName: "Dennis",
  lastName: "Thyssens",
  href: "/staf/10049",
  organigramPositions: [],
  responsibilityPaths: [],
  ...over,
});

/** A bio of one paragraph. */
export const bioOf = (text: string): NonNullable<StaffDetailVM["bio"]> => [
  {
    _type: "block",
    _key: "block-1",
    style: "normal",
    markDefs: [],
    children: [{ _type: "span", _key: "span-1", text, marks: [] }],
  },
];
