import type { StaticImageData } from "next/image";

export type GhostArtworkPreview = { foreground: string; background?: string };

/** Bound downloads and decoded pixels independently of the original artwork. */
export function ghostTypeImageProps(image: Pick<StaticImageData, "src">, {
  expanded = false, background = false,
}: { expanded?: boolean; background?: boolean } = {}) {
  const widths = expanded
    ? (background ? [640, 828] : [640, 828, 1080])
    : (background ? [256, 384] : [256, 384, 640]);
  const quality = background ? 60 : 75;
  const url = (width: number) => "/_next/image?url=" + encodeURIComponent(image.src) + "&w=" + width + "&q=" + quality;
  const width = widths[widths.length - 1];
  return {
    src: url(width),
    srcSet: widths.map(size => url(size) + " " + size + "w").join(", "),
    sizes: expanded
      ? "(min-width: 835px) 359px, (min-width: 640px) calc(49.21vw - 52.42px), calc(92vw - 42px)"
      : "(min-width: 1152px) 170px, (min-width: 1024px) calc(16.667vw - 22px), (min-width: 640px) calc(33.333vw - 26px), calc(50vw - 30px)",
    width,
    height: width,
    loading: "eager" as const,
    decoding: "async" as const,
    fetchPriority: expanded ? "high" as const : "auto" as const,
  };
}
