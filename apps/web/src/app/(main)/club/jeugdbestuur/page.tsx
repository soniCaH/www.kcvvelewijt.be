/**
 * `/club/jeugdbestuur`: reads the board and renders the view (#4116, ADR 0003).
 * `board-page/` holds the loader and the view the three board routes share.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { boardMetadata } from "../board-page/metadata";
import { readBoardPage } from "../board-page/read";
import { BoardPageView } from "../board-page/view";

const BOARD = {
  slug: "jeugdbestuur",
  fallbackDescription: "Het jeugdbestuur van KCVV Elewijt",
  fallbackTitle: "Jeugdbestuur",
};

export const generateMetadata = (): Promise<Metadata> =>
  boardMetadata(BOARD, readBoardPage);

export const revalidate = 3600;

const JeugdbestuurRoute = async () => {
  const data = await readBoardPage(BOARD.slug);
  if (!data) return notFound();

  return <BoardPageView {...data} />;
};

export default JeugdbestuurRoute;
