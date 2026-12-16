import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import {
  dataLayerEvents,
  dataLayerEventsNamed,
} from "@/lib/analytics/data-layer-events.mocks";
import { hashMemberId } from "@/lib/analytics/hash-member-id";
import { ArticleCtaAnalytics } from "./ArticleCtaAnalytics";

describe("ArticleCtaAnalytics", () => {
  it("tracks a click on the data-article-cta marker", () => {
    render(
      <ArticleCtaAnalytics articleId="art-1" articleType="announcement">
        <a data-article-cta="true" href="#">
          Schrijf je in
        </a>
      </ArticleCtaAnalytics>,
    );
    fireEvent.click(screen.getByText("Schrijf je in"));
    expect(dataLayerEventsNamed("article_cta_click")).toEqual([
      {
        event: "article_cta_click",
        article_type: "announcement",
        article_id_hashed: hashMemberId("art-1"),
      },
    ]);
  });

  it("ignores clicks outside the marker", () => {
    render(
      <ArticleCtaAnalytics articleId="art-2" articleType="event">
        <div>plain</div>
      </ArticleCtaAnalytics>,
    );
    fireEvent.click(screen.getByText("plain"));
    expect(dataLayerEvents()).toEqual([]);
  });
});
