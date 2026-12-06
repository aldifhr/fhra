import { type SyntheticEvent, useEffect, useState } from "react";

import { readPreviewResponseBytes } from "~/lib/previewResponseBytes";
import { fetchExecutionImageResourceUrl, isDesktopFrameResourceUrl } from "~/lib/wsHttpUrl";

function isCurrentImageEvent(
  event: SyntheticEvent<HTMLImageElement>,
  source: string | undefined,
): boolean {
  return (
    typeof source === "string" &&
    source.length > 0 &&
    event.currentTarget.getAttribute("src") === source
  );
}

/** Preview endpoints can stream workspace files, so bound bytes before making a blob URL. */
export async function readExecutionImageBlob(
  response: Response,
  signal: AbortSignal,
): Promise<Blob> {
  return await readPreviewResponseBytes({
    response,
    signal,
    accepts: (mimeType) => mimeType.startsWith("image/"),
    notAcceptedMessage: "This resource is not an image preview.",
  });
}

/** Remote desktop frames receive only image bytes; the controller retains the native broker. */
export function useExecutionImageSource(
  source: string | undefined,
  lazy = true,
  layoutIdentity = source,
) {
  const proxied = isDesktopFrameResourceUrl(source);
  const [element, setElement] = useState<HTMLImageElement | null>(null);
  const [visibility, setVisibility] = useState({ source, visible: false, visit: 0 });
  const [dimensions, setDimensions] = useState<{
    layoutIdentity: string | undefined;
    width: number;
    height: number;
  } | null>(null);
  const [loaded, setLoaded] = useState<{
    source: string | undefined;
    visit: number;
    url?: string;
    error?: boolean;
  }>(() => ({ source, visit: 0 }));
  if (loaded.source !== source) setLoaded({ source, visit: 0 });
  const visible = !lazy || (visibility.source === source && visibility.visible);
  const visit = lazy ? visibility.visit : 0;

  useEffect(() => {
    if (!proxied || !source || !lazy || !element) return;
    const updateVisibility = (visible: boolean) =>
      setVisibility((current) =>
        current.source === source && current.visible === visible
          ? current
          : { source, visible, visit: current.visit + (visible ? 1 : 0) },
      );
    if (typeof IntersectionObserver === "undefined") {
      updateVisibility(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        updateVisibility(entries.some((entry) => entry.isIntersecting));
      },
      { rootMargin: "200px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, lazy, proxied, source]);

  useEffect(() => {
    if (!proxied || !source || !visible) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void fetchExecutionImageResourceUrl(source, { signal: controller.signal })
      .then((response) => readExecutionImageBlob(response, controller.signal))
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ source, visit, url: objectUrl });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoaded({ source, visit, error: true });
          controller.abort();
        }
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [proxied, source, visible, visit]);

  const current = loaded.source === source && loaded.visit === visit ? loaded : null;
  const eventSource = proxied ? (visible ? current?.url : undefined) : source;
  const intrinsicSize = dimensions?.layoutIdentity === layoutIdentity ? dimensions : null;
  // An img without src loses its intrinsic ratio in Chromium. This empty vector keeps
  // layout stable without retaining the decoded photograph or an object URL offscreen.
  const placeholder = intrinsicSize
    ? `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${intrinsicSize.width}" height="${intrinsicSize.height}"/>`)}`
    : undefined;
  return {
    ref: proxied ? setElement : undefined,
    src: proxied ? ((visible ? current?.url : undefined) ?? placeholder) : source,
    error: proxied && current?.error === true,
    // Preserve the decoded image's intrinsic geometry when offscreen bytes are released.
    intrinsicProps: intrinsicSize
      ? {
          width: intrinsicSize.width,
          height: intrinsicSize.height,
          style: {
            height: "auto",
            aspectRatio: `${intrinsicSize.width} / ${intrinsicSize.height}`,
          },
        }
      : {},
    onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
      if (!isCurrentImageEvent(event, eventSource)) return false;
      const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
      if (proxied && width > 0 && height > 0)
        setDimensions((current) =>
          current !== null &&
          current.layoutIdentity === layoutIdentity &&
          current.width === width &&
          current.height === height
            ? current
            : { layoutIdentity, width, height },
        );
      return true;
    },
    onError: (event: SyntheticEvent<HTMLImageElement>) => isCurrentImageEvent(event, eventSource),
  };
}
