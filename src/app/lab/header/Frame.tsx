"use client";

import { useEffect, useRef, useState } from "react";

/** Renders a page at a fixed device size (w×h), scaled down to fit its box. */
export default function Frame({ src, w, h, title, className }: { src: string; w: number; h: number; title: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setK(e.contentRect.width / w));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [w]);

  return (
    <div ref={box} className={className} style={{ aspectRatio: `${w} / ${h}`, position: "relative", overflow: "hidden" }}>
      {k > 0 && (
        <iframe
          src={src}
          title={title}
          width={w}
          height={h}
          loading="lazy"
          style={{ position: "absolute", top: 0, left: 0, border: 0, transform: `scale(${k})`, transformOrigin: "0 0" }}
        />
      )}
    </div>
  );
}
