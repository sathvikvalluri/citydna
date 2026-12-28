"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AreaResult } from "@/engine";
import { edgesFor, FILTERED, LAYER, NO_DATA, STEPS, stepLabels, stepOf, type Layer } from "@/lib/areaLayers";
import { areaName, groupKey, type AreaFile, type MappedArea } from "@/lib/areas";

interface View { scale: number; x: number; y: number }
interface Props {
  file: AreaFile;
  results: AreaResult[];
  layer: Layer;
  workplace: number;
  selected: number | null;
  onSelect: (index: number) => void;
}

const MAX_ZOOM = 14;

/** Tract outlines in flat map units, about a mile each, prepared once per city. */
function project(file: AreaFile) {
  const [lon0, lat0] = file.tracts[0]!.center;
  const kx = 69.17 * Math.cos((lat0 * Math.PI) / 180);
  const at = ([lon, lat]: [number, number]): [number, number] => [(lon - lon0) * kx, (lat0 - lat) * 69.05];
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const areas = file.tracts.map((t: MappedArea) => {
    const path = new Path2D();
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const polygons = t.shape.type === "Polygon" ? [t.shape.coordinates] : t.shape.coordinates;
    for (const ring of polygons.flat()) {
      ring.forEach((point, i) => {
        const [x, y] = at(point);
        if (i) path.lineTo(x, y); else path.moveTo(x, y);
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
        b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      });
      path.closePath();
    }
    box.x0 = Math.min(box.x0, b.x0); box.x1 = Math.max(box.x1, b.x1);
    box.y0 = Math.min(box.y0, b.y0); box.y1 = Math.max(box.y1, b.y1);
    return { path, box: b, center: at(t.center) };
  });
  const roads = new Path2D();
  for (const line of file.highways) line.forEach((p, i) => { const [x, y] = at(p); if (i) roads.lineTo(x, y); else roads.moveTo(x, y); });
  // One label per name, at the middle of the tracts that carry it.
  const groups = new Map<string, { name: string; x: number; y: number; n: number }>();
  file.tracts.forEach((t, i) => {
    if (!t.near) return;
    const g = groups.get(groupKey(t)) ?? { name: t.near, x: 0, y: 0, n: 0 };
    const [x, y] = areas[i]!.center;
    groups.set(groupKey(t), { ...g, x: g.x + x, y: g.y + y, n: g.n + 1 });
  });
  const labels = [...groups.values()].map(({ name, x, y, n }) => ({ name, x: x / n, y: y / n, n })).sort((a, b) => b.n - a.n);
  return { areas, roads, labels, box };
}

export function AreaMap({ file, results, layer, workplace, selected, onSelect }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [moved, setMoved] = useState<View | null>(null);
  const [hover, setHover] = useState<{ index: number; x: number; y: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(0);
  const shapes = useMemo(() => project(file), [file]);
  const edges = useMemo(() => edgesFor(layer, results), [layer, results]);
  const info = LAYER[layer];

  const fit = useMemo<View>(() => {
    const { x0, y0, x1, y1 } = shapes.box;
    const scale = Math.min(size.w / (x1 - x0), size.h / (y1 - y0)) * 0.97 || 1;
    return { scale, x: size.w / 2 - ((x0 + x1) / 2) * scale, y: size.h / 2 - ((y0 + y1) / 2) * scale };
  }, [shapes, size]);
  const view = moved ?? fit;

  useEffect(() => {
    const el = canvas.current!;
    const watch = new ResizeObserver(() => { setSize({ w: el.clientWidth, h: el.clientHeight }); setMoved(null); });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const zoomAt = (factor: number, px: number, py: number) => setMoved((m) => {
    const v = m ?? fit;
    const scale = Math.min(Math.max(v.scale * factor, fit.scale), fit.scale * MAX_ZOOM);
    if (scale === fit.scale) return null;
    const k = scale / v.scale;
    return { scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
  });
  const zoomRef = useRef(zoomAt);
  useEffect(() => { zoomRef.current = zoomAt; });
  useEffect(() => {
    // React attaches wheel listeners as passive, which cannot stop the page
    // from scrolling. Plain scrolling is left to the page; Ctrl or pinch zooms.
    const el = canvas.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomRef.current(Math.exp(-e.deltaY * 0.01), e.offsetX, e.offsetY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    if (!size.w) return;
    const frame = requestAnimationFrame(() => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (el.width !== Math.round(size.w * ratio)) el.width = Math.round(size.w * ratio);
      if (el.height !== Math.round(size.h * ratio)) el.height = Math.round(size.h * ratio);
      const c = el.getContext("2d")!;
      const base = () => c.setTransform(ratio, 0, 0, ratio, 0, 0);
      const map = () => c.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.x, ratio * view.y);
      base();
      c.clearRect(0, 0, size.w, size.h);
      map();
      const px = 1 / view.scale;
      const seen = (i: number) => {
        const b = shapes.areas[i]!.box;
        return b.x1 * view.scale + view.x > 0 && b.x0 * view.scale + view.x < size.w && b.y1 * view.scale + view.y > 0 && b.y0 * view.scale + view.y < size.h;
      };
      c.strokeStyle = "#ffffff";
      c.lineWidth = Math.min(px * 0.8, 0.03);
      results.forEach((r, i) => {
        if (!seen(i)) return;
        const value = info.value(r);
        c.fillStyle = !r.matches ? FILTERED : value === null ? NO_DATA : STEPS[stepOf(value, edges, info.lowIsGood)]!;
        c.fill(shapes.areas[i]!.path, "evenodd");
        c.stroke(shapes.areas[i]!.path);
      });
      c.strokeStyle = "rgba(20,38,45,.38)";
      c.lineWidth = px * 1.1;
      c.stroke(shapes.roads);
      if (selected !== null) {
        c.strokeStyle = "#f2a600";
        c.lineWidth = px * 4;
        c.stroke(shapes.areas[selected]!.path);
      }
      base();
      const [wx, wy] = shapes.areas[workplace]!.center;
      const [sx, sy] = [wx * view.scale + view.x, wy * view.scale + view.y];
      const taken: [number, number, number, number][] = [[sx - 30, sy - 24, sx + 30, sy + 14]];
      c.font = '600 12px "Archivo Variable", system-ui, sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineJoin = "round";
      for (const { name, x, y } of shapes.labels) {
        const [lx, ly] = [x * view.scale + view.x, y * view.scale + view.y];
        const half = c.measureText(name).width / 2 + 10;
        if (lx - half < 0 || lx + half > size.w || ly < 12 || ly > size.h - 12) continue;
        if (taken.some(([a, b, d, e]) => lx - half < d && lx + half > a && ly - 16 < e && ly + 16 > b)) continue;
        taken.push([lx - half, ly - 16, lx + half, ly + 16]);
        c.strokeStyle = "rgba(255,255,255,.88)";
        c.lineWidth = 3.5;
        c.strokeText(name, lx, ly);
        c.fillStyle = "#14262d";
        c.fillText(name, lx, ly);
      }
      c.beginPath();
      c.arc(sx, sy, 8, 0, Math.PI * 2);
      c.fillStyle = "#f2a600";
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = "#14262d";
      c.stroke();
      c.lineWidth = 4;
      c.strokeStyle = "#fff";
      c.strokeText("Work", sx, sy - 17);
      c.fillStyle = "#14262d";
      c.fillText("Work", sx, sy - 17);
    });
    return () => cancelAnimationFrame(frame);
  }, [shapes, results, edges, info, view, size, selected, workplace]);

  const hit = (px: number, py: number): number | null => {
    const x = (px - view.x) / view.scale;
    const y = (py - view.y) / view.scale;
    const c = canvas.current!.getContext("2d")!;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    const found = shapes.areas.findIndex(({ box: b, path }) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && c.isPointInPath(path, x, y, "evenodd"));
    c.restore();
    return found < 0 ? null : found;
  };
  const spot = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onMove = (e: React.PointerEvent) => {
    const now = spot(e);
    const before = pointers.current.get(e.pointerId);
    if (!before) {
      const index = hit(now.x, now.y);
      setHover(index === null ? null : { index, ...now });
      return;
    }
    dragged.current += Math.hypot(now.x - before.x, now.y - before.y);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    pointers.current.set(e.pointerId, now);
    if (other) {
      const k = Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(before.x - other.x, before.y - other.y));
      zoomAt(k, (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else if (moved && dragged.current > 4) {
      setHover(null);
      setMoved({ ...moved, x: moved.x + now.x - before.x, y: moved.y + now.y - before.y });
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const now = spot(e);
    const alone = pointers.current.size === 1;
    if (pointers.current.delete(e.pointerId) && alone && dragged.current <= 6 && e.type === "pointerup") {
      const index = hit(now.x, now.y);
      if (index !== null) onSelect(index);
    }
  };

  const tip = hover && results[hover.index];
  const labels = stepLabels(layer, edges);
  const button = "flex h-10 w-10 items-center justify-center border border-ink bg-white text-xl font-semibold hover:bg-ink hover:text-white disabled:opacity-40";
  return (
    <figure>
      <div className="relative">
        <canvas
          ref={canvas} role="img" data-testid="area-map" aria-label={`Map of areas colored by ${info.label.toLowerCase()}. The list below has the same areas as text.`}
          className="h-[420px] w-full cursor-pointer rounded bg-[#f7f9fa] md:h-[600px]"
          // Zoomed out, a finger scrolls the page. Zoomed in, it moves the map.
          style={{ touchAction: moved ? "none" : "pan-y" }}
          onPointerDown={(e) => { if (pointers.current.size === 0) dragged.current = 0; pointers.current.set(e.pointerId, spot(e)); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setHover(null)}
        />
        <div className="absolute right-3 top-3 grid gap-px">
          <button type="button" className={`${button} rounded-t`} aria-label="Zoom in" disabled={view.scale >= fit.scale * MAX_ZOOM * 0.99} onClick={() => zoomAt(1.6, size.w / 2, size.h / 2)}>+</button>
          <button type="button" className={`${button} rounded-b`} aria-label="Zoom out" disabled={!moved} onClick={() => zoomAt(1 / 1.6, size.w / 2, size.h / 2)}>−</button>
        </div>
        {tip && (
          <div
            aria-hidden className="pointer-events-none absolute z-10 rounded bg-ink px-3 py-2 text-sm text-white"
            style={{ left: Math.min(hover.x + 14, Math.max(0, size.w - 210)), top: hover.y > size.h - 90 ? hover.y - 74 : hover.y + 14, maxWidth: 200 }}
          >
            <span className="block font-semibold">{areaName(tip.area)}</span>
            <span className="num block">{info.label}: {info.value(tip) === null ? "no data" : info.format(info.value(tip)!)}</span>
            {!tip.matches && <span className="block text-[#c9d6db]">Outside your filters</span>}
          </div>
        )}
      </div>
      <figcaption className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2 text-sm text-soft">
        {labels.length > 0 && (
          <span className="num flex w-full max-w-md text-xs">
            {labels.map((text, i) => <span key={text} className="min-w-0 flex-1"><span aria-hidden className="mb-1 block h-3" style={{ background: STEPS[i] }} />{text}</span>)}
          </span>
        )}
        <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 border border-line align-[-1px]" style={{ background: FILTERED }} />Outside your filters</span>
        <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 align-[-1px]" style={{ background: NO_DATA }} />No data</span>
        <span>Gray lines are highways.</span>
      </figcaption>
    </figure>
  );
}
