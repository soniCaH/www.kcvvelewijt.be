/**
 * A root file of `components/gallery` (docs/agents/module-borders.md). Its
 * own file, deliberately: `toGalleryCardGridItems` pulls in Luxon, so only
 * server code imports it, never the client list that renders the grid.
 */
export { toGalleryCardGridItems } from "./GalleryCardGrid/gallery-card-items";
