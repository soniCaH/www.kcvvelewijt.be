/**
 * Mock Sponsor Data
 * For development and testing purposes
 */

import { fixtureImage } from "@test-fixtures/images";
import type { Sponsor } from "./Sponsors";

export const mockSponsors: Sponsor[] = [
  {
    id: "1",
    name: "Sponsor One",
    logo: fixtureImage("sponsor-logo", 0),
    url: "https://example.com/sponsor1",
    tier: "hoofdsponsor",
    featured: true,
  },
  {
    id: "2",
    name: "Sponsor Two",
    logo: fixtureImage("sponsor-logo", 1),
    url: "https://example.com/sponsor2",
    tier: "hoofdsponsor",
    featured: false,
  },
  {
    id: "3",
    name: "Sponsor Three",
    logo: fixtureImage("sponsor-logo", 2),
    tier: "sponsor",
    featured: false,
  },
  {
    id: "4",
    name: "Sponsor Four",
    logo: fixtureImage("sponsor-logo", 3),
    tier: "sponsor",
  },
  {
    id: "5",
    name: "Sponsor Five",
    logo: fixtureImage("sponsor-logo", 4),
    url: "https://example.com/sponsor5",
    tier: "sponsor",
  },
  {
    id: "6",
    name: "Sponsor Six",
    logo: fixtureImage("sponsor-logo", 5),
    tier: "sponsor",
  },
  {
    id: "7",
    name: "Sponsor Seven",
    logo: fixtureImage("sponsor-logo", 6),
    tier: "sponsor",
  },
  {
    id: "8",
    name: "Sponsor Eight",
    logo: fixtureImage("sponsor-logo", 7),
    url: "https://example.com/sponsor8",
    tier: "sponsor",
  },
  {
    id: "9",
    name: "Sponsor Nine",
    logo: fixtureImage("sponsor-logo", 8),
    tier: "sympathisant",
  },
  {
    id: "10",
    name: "Sponsor Ten",
    logo: fixtureImage("sponsor-logo", 9),
    url: "https://example.com/sponsor10",
    tier: "sympathisant",
  },
];
