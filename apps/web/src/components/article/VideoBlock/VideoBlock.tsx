"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { cn } from "@/lib/utils/cn";
import { useVideoAnalytics } from "@/hooks/useVideoAnalytics";
import { PRESS_DOWN_CLASSES } from "@/components/design-system/press-down";
import { TapedFigure } from "@/components/design-system/TapedFigure";
import type { TapeStripProps } from "@/components/design-system/TapeStrip/TapeStrip";
import { parseEmbedUrl, type VideoProvider } from "./parseEmbedUrl";

export interface VideoBlockValue {
  _type: "videoBlock";
  videoAsset?: {
    url?: string | null;
    size?: number | null;
    mimeType?: string | null;
    originalFilename?: string | null;
  } | null;
  embedUrl?: string | null;
  videoPosterUrl?: string | null;
  caption?: string | null;
  /**
   * Phase 5 width enum (#1843). Pre-#1843 articles ship as
   * `width: undefined` + `fullBleed?: boolean`; migrated articles ship
   * as `width: 'prose' | 'wide' | 'bleed'` + `fullBleed: undefined`.
   * This renderer reads both via a one-release fallback.
   */
  width?: "prose" | "wide" | "bleed" | null;
  /** Legacy boolean — replaced by `width` in #1843. */
  fullBleed?: boolean | null;
}

export interface VideoBlockProps {
  value: VideoBlockValue;
  className?: string;
  /**
   * Article slug for `article_video_play` / `article_video_complete`
   * analytics events. Omit on non-article surfaces (staff bio, club page)
   * — analytics is suppressed when either `articleSlug` or `videoPosition`
   * is missing.
   */
  articleSlug?: string;
  /** 1-indexed position of this block within the article body. */
  videoPosition?: number;
}

interface AnalyticsContext {
  articleSlug: string;
  videoPosition: number;
}

const resolveAnalyticsContext = (
  articleSlug: string | undefined,
  videoPosition: number | undefined,
): AnalyticsContext | null => {
  if (typeof articleSlug !== "string" || articleSlug.length === 0) return null;
  if (typeof videoPosition !== "number" || videoPosition <= 0) return null;
  return { articleSlug, videoPosition };
};

type ResolvedWidth = "prose" | "wide" | "bleed";

const resolveWidth = (value: VideoBlockValue): ResolvedWidth => {
  // One-release fallback (#1843): prefer the new `width` enum, fall back
  // to the legacy `fullBleed` boolean for un-migrated content.
  if (value.width === "wide" || value.width === "bleed") return value.width;
  if (value.fullBleed === true) return "bleed";
  return "prose";
};

// Width → container styling. Mobile (< 640px) collapses `wide` → `prose`
// per the articleImage R3b lock (inherited).
const WIDTH_STYLE: Record<ResolvedWidth, CSSProperties> = {
  prose: { maxWidth: "var(--container-prose)" },
  wide: { maxWidth: "var(--container-wide)" },
  bleed: {},
};

const WIDTH_WRAPPER_CLASS: Record<ResolvedWidth, string> = {
  prose: "mx-auto w-full px-3 sm:px-0",
  wide: "mx-auto w-full px-3 sm:px-0",
  // `breakout-bleed` breaks out of the prose column (globals.css).
  bleed: "breakout-bleed",
};

// Per videoblock-locked R1, all video frames carry a single ochre tape
// strip top-center. Bleed suppresses the tape (per width-rules table).
const VIDEO_TAPE: TapeStripProps = {
  color: "warm",
  length: "sm",
};

const trimmedCaption = (value: VideoBlockValue): string | null => {
  if (typeof value.caption !== "string") return null;
  const trimmed = value.caption.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Phase 5 (#1849) re-frames the renderer around `<TapedFigure>` — same
 * polaroid frame as `<articleImage>` plus a `▶ Afspelen` press-down pill
 * on the upload path. The Phase 1-4 contract is preserved: upload path,
 * embed allowlist, poster, caption, width enum, analytics.
 *
 * Exactly one of `videoAsset` / `embedUrl` is ever populated (enforced
 * by the Sanity XOR validator). `embedUrl` takes precedence if both
 * happened to arrive somehow.
 *
 * Unknown-host guard: `parseEmbedUrl` returns `null` for anything outside
 * the YouTube/Vimeo allowlist. We log a dev-only `console.warn` and
 * render a neutral DOM fallback — never inject a raw URL into an
 * iframe/src attribute.
 */
export const VideoBlock = ({
  value,
  className,
  articleSlug,
  videoPosition,
}: VideoBlockProps) => {
  const analyticsContext = useMemo(
    () => resolveAnalyticsContext(articleSlug, videoPosition),
    [articleSlug, videoPosition],
  );
  const embed =
    typeof value.embedUrl === "string" && value.embedUrl.length > 0
      ? value.embedUrl
      : null;
  if (embed !== null)
    return renderEmbed(value, embed, className, analyticsContext);
  return (
    <VideoBlockUpload
      value={value}
      className={className}
      analyticsContext={analyticsContext}
    />
  );
};

// ─── Width wrapper ──────────────────────────────────────────────────────

const WidthWrapper = ({
  width,
  children,
  className,
}: {
  width: ResolvedWidth;
  children: React.ReactNode;
  className?: string;
}) => {
  return (
    <div
      data-video-width={width}
      style={WIDTH_STYLE[width]}
      className={cn("my-8", WIDTH_WRAPPER_CLASS[width], className)}
    >
      {children}
    </div>
  );
};

// ─── Upload path ────────────────────────────────────────────────────────

const VideoBlockUpload = ({
  value,
  className,
  analyticsContext,
}: {
  value: VideoBlockValue;
  className: string | undefined;
  analyticsContext: AnalyticsContext | null;
}) => {
  // `isPlaying` is lifted here (from `UploadFigureContent`) so the figure
  // aspect can react to it — see `figureAspect` below (#2279).
  const [isPlaying, setIsPlaying] = useState(false);
  const handlePlayClick = useCallback(() => {
    setIsPlaying(true);
  }, []);

  const src = value.videoAsset?.url;
  if (typeof src !== "string" || src.length === 0) return null;
  const mimeType = value.videoAsset?.mimeType ?? undefined;
  const width = resolveWidth(value);
  const posterUrl =
    typeof value.videoPosterUrl === "string" && value.videoPosterUrl.length > 0
      ? value.videoPosterUrl
      : undefined;
  const caption = trimmedCaption(value);
  // Bleed suppresses the tape (locked width-rules table).
  const tape: TapeStripProps | undefined =
    width === "bleed" ? undefined : VIDEO_TAPE;
  // Aspect strategy (#1856 + no-poster regression #2279):
  // - With a poster: the poster's intrinsic dimensions drive the figure
  //   (aspect="auto"), so non-16:9 source videos no longer letterbox
  //   inside a forced 16:9 frame.
  // - Playing: drop to aspect="auto" too. The mounted `<video>`
  //   (`h-auto w-full`) sizes to its intrinsic aspect, so a portrait
  //   upload shows in full instead of clipping to a 16:9 slice.
  // - Idle + no poster: keep forced 16:9. No `<video>` or poster `<img>`
  //   is mounted yet, so without a fallback aspect the figure collapses
  //   to zero height and the card reads as empty. Editors who want an
  //   exact idle aspect upload a poster matching their video.
  // Embed path keeps forced 16:9 — iframes can't size to content.
  const figureAspect = posterUrl || isPlaying ? "auto" : "landscape-16-9";

  return (
    <WidthWrapper width={width} className={className}>
      <TapedFigure
        aspect={figureAspect}
        bg="cream"
        tint="none"
        tape={tape}
        caption={caption ?? undefined}
      >
        <UploadFigureContent
          src={src}
          mimeType={mimeType}
          posterUrl={posterUrl}
          isPlaying={isPlaying}
          onPlayClick={handlePlayClick}
          analyticsContext={analyticsContext}
        />
      </TapedFigure>
      {/* Hidden marker for tests/data-attrs — TapedFigure renders a
          <figure> already, this lets callers query the source/path. */}
      <span
        hidden
        data-testid="video-block"
        data-source="upload"
        data-video-width={width}
      />
    </WidthWrapper>
  );
};

interface UploadFigureContentProps {
  src: string;
  mimeType: string | undefined;
  posterUrl: string | undefined;
  isPlaying: boolean;
  onPlayClick: () => void;
  analyticsContext: AnalyticsContext | null;
}

const UploadFigureContent = ({
  src,
  mimeType,
  posterUrl,
  isPlaying,
  onPlayClick,
  analyticsContext,
}: UploadFigureContentProps) => {
  const { trackVideoPlay, trackVideoComplete } = useVideoAnalytics();

  const handlePlay = useCallback(() => {
    if (analyticsContext === null) return;
    trackVideoPlay({
      articleSlug: analyticsContext.articleSlug,
      videoSource: "upload",
      videoProvider: "native",
      videoPosition: analyticsContext.videoPosition,
    });
  }, [analyticsContext, trackVideoPlay]);

  const handleEnded = useCallback(() => {
    if (analyticsContext === null) return;
    trackVideoComplete({
      articleSlug: analyticsContext.articleSlug,
      videoSource: "upload",
      videoProvider: "native",
      videoPosition: analyticsContext.videoPosition,
    });
  }, [analyticsContext, trackVideoComplete]);

  return (
    // Flow layout (#1856): poster + video render as block elements so the
    // container takes on the source media's natural aspect. The
    // poster-less idle case is handled one level up — `<TapedFigure>` is
    // forced to `landscape-16-9` when `posterUrl` is undefined so the
    // parent .taped-figure__photo div carries an explicit 16:9 box. We
    // stretch this bg-ink layer to `h-full` so the ink fills the whole
    // 16:9 frame and the play pill anchors at the actual bottom rather
    // than the top of a min-h-12 strip floating above empty cream.
    <div
      className={cn(
        "bg-ink relative w-full",
        !isPlaying && !posterUrl && "h-full",
        // #2279: while playing the figure is aspect="auto" (unconstrained).
        // Guard the brief pre-metadata window — the `<video>` reports height
        // 0 before its first frame — so the frame can't collapse to zero.
        isPlaying && "min-h-32",
      )}
    >
      {!isPlaying && posterUrl && (
        // `<Image unoptimized>` at `width`/`height` 0 (next/image's recipe for an unknown size),
        // not `fill`: `fill` requires a sized parent, but TapedFigure aspect="auto" leaves the
        // container unconstrained on purpose. The poster's intrinsic dimensions size the frame
        // to match the upcoming video's aspect; eager and unoptimized, as the plain `<img>`
        // was (#1856).
        //
        // `pointer-events-none` keeps the poster non-interactive so that
        // the pill below is the only click target (per videoblock-locked
        // §"Visibility on first paint").
        <Image
          src={posterUrl}
          alt=""
          width={0}
          height={0}
          sizes="100vw"
          loading="eager"
          unoptimized
          className="pointer-events-none block h-auto w-full"
          data-testid="video-block-poster"
        />
      )}
      {!isPlaying && (
        <button
          type="button"
          onClick={onPlayClick}
          data-testid="video-block-play-pill"
          // Canonical paper-stamped pill: jersey-deep + ink border +
          // offset shadow + canonical press-down hover per
          // `feedback_canonical_press_down_hover`.
          className={cn(
            "absolute bottom-4 left-4 z-10 inline-flex h-9 items-center gap-2",
            "border-ink bg-jersey-deep border px-4",
            "text-cream font-mono text-[11px] tracking-[0.14em] uppercase",
            "shadow-paper-sm",
            PRESS_DOWN_CLASSES,
          )}
        >
          <PlayTriangleIcon className="h-3.5 w-3.5" />
          Afspelen
        </button>
      )}
      {isPlaying && (
        // `h-auto w-full` lets the video render at its intrinsic aspect
        // (#1856) — no `aspect-video` lock, no `absolute inset-0` fill.
        <video
          autoPlay
          controls
          playsInline
          preload="metadata"
          className="block h-auto w-full"
          data-testid="video-block-video"
          onPlay={handlePlay}
          onEnded={handleEnded}
        >
          <source src={src} type={mimeType ?? "video/mp4"} />
          Je browser ondersteunt geen HTML5-video. Download het bestand via de
          link.
        </video>
      )}
    </div>
  );
};

const PlayTriangleIcon = ({ className }: { className?: string }) => {
  // Locked glyph (videoblock-locked.md §"Play affordance contract"):
  // M8 5v14l11-7z, 24×24 viewBox, fill="currentColor".
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={className}
      focusable="false"
    >
      <path d="M8 5v14l11-7z" fill="currentColor" />
    </svg>
  );
};

// ─── Embed path ─────────────────────────────────────────────────────────

const assertNever = (value: never): never => {
  throw new Error(`Unhandled VideoProvider: ${JSON.stringify(value)}`);
};

const embedSrc = (provider: VideoProvider, videoId: string): string => {
  switch (provider) {
    case "youtube":
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`;
    case "vimeo":
      return `https://player.vimeo.com/video/${encodeURIComponent(videoId)}`;
    default:
      return assertNever(provider);
  }
};

const embedTitle = (provider: VideoProvider): string => {
  switch (provider) {
    case "youtube":
      return "YouTube-video";
    case "vimeo":
      return "Vimeo-video";
    default:
      return assertNever(provider);
  }
};

const renderEmbed = (
  value: VideoBlockValue,
  url: string,
  className: string | undefined,
  analyticsContext: AnalyticsContext | null,
) => {
  const width = resolveWidth(value);
  const caption = trimmedCaption(value);
  const parsed = parseEmbedUrl(url);
  if (parsed === null) {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "[VideoBlock] Unknown embed URL provider — refusing to render an iframe. Allowed: YouTube, Vimeo.",
      );
    }
    return (
      <WidthWrapper width={width} className={className}>
        <figure
          className="border-ink bg-cream-soft border-2 p-6 text-center"
          data-testid="video-block"
          data-source="embed-unknown"
        >
          <p className="text-ink text-sm">
            Video-embed (provider niet ondersteund). Controleer of de link van
            YouTube of Vimeo komt.
          </p>
        </figure>
      </WidthWrapper>
    );
  }

  const src = embedSrc(parsed.provider, parsed.videoId);
  const tape: TapeStripProps | undefined =
    width === "bleed" ? undefined : VIDEO_TAPE;
  return (
    <WidthWrapper width={width} className={className}>
      <TapedFigure
        aspect="landscape-16-9"
        bg="cream"
        tint="none"
        tape={tape}
        caption={caption ?? undefined}
      >
        <EmbedIframe
          src={src}
          title={embedTitle(parsed.provider)}
          provider={parsed.provider}
          analyticsContext={analyticsContext}
        />
      </TapedFigure>
      <span
        hidden
        data-testid="video-block"
        data-source="embed"
        data-provider={parsed.provider}
        data-video-width={width}
      />
    </WidthWrapper>
  );
};

interface EmbedIframeProps {
  src: string;
  title: string;
  provider: VideoProvider;
  analyticsContext: AnalyticsContext | null;
}

const EmbedIframe = ({
  src,
  title,
  provider,
  analyticsContext,
}: EmbedIframeProps) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { trackVideoPlay } = useVideoAnalytics();

  useEffect(() => {
    if (analyticsContext === null) return;
    const handleBlur = () => {
      if (
        iframeRef.current !== null &&
        document.activeElement === iframeRef.current
      ) {
        trackVideoPlay({
          articleSlug: analyticsContext.articleSlug,
          videoSource: "embed",
          videoProvider: provider,
          videoPosition: analyticsContext.videoPosition,
        });
      }
    };
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("blur", handleBlur);
    };
  }, [analyticsContext, provider, trackVideoPlay]);

  return (
    <iframe
      ref={iframeRef}
      src={src}
      title={title}
      loading="lazy"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="absolute inset-0 h-full w-full border-0"
      data-testid="video-block-iframe"
    />
  );
};
