"use client";

/**
 * SearchFilters Component
 * Content type filters for search results using FilterTabs
 */

import { useMemo } from "react";
import type { SearchResultType } from "@/types/search";
import {
  FilterTabs,
  type FilterTab,
} from "@/components/design-system/FilterTabs";

export interface SearchFiltersProps {
  /**
   * Active filter type
   */
  activeType: SearchResultType | "all";
  /**
   * Callback when filter changes
   */
  onFilterChange: (type: SearchResultType | "all") => void;
  /**
   * Result counts per type
   */
  resultCounts: {
    all: number;
    article: number;
    player: number;
    staff: number;
    team: number;
  };
}

/**
 * Search type filters using the unified FilterTabs component
 */
export const SearchFilters = ({
  activeType,
  onFilterChange,
  resultCounts,
}: SearchFiltersProps) => {
  // No leading glyphs here — the icon slot returned (#2429 resolution
  // addendum "rule 9" / #2564) but this row doesn't have one to show; the
  // slot is optional, so omitting it renders exactly as before.
  const tabs: FilterTab[] = useMemo(
    () => [
      { value: "all", label: "Alles", count: resultCounts.all },
      { value: "article", label: "Nieuws", count: resultCounts.article },
      { value: "player", label: "Spelers", count: resultCounts.player },
      { value: "staff", label: "Staf", count: resultCounts.staff },
      { value: "team", label: "Ploegen", count: resultCounts.team },
    ],
    [resultCounts],
  );

  const handleChange = (value: string) => {
    onFilterChange(value as SearchResultType | "all");
  };

  return (
    <FilterTabs
      tabs={tabs}
      activeTab={activeType}
      onChange={handleChange}
      showCounts={true}
      renderAsLinks={false}
      ariaLabel="Filter zoekresultaten op type"
    />
  );
};
