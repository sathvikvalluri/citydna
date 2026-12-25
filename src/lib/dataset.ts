import type { City, GeoLevel, NationalCosts } from "@/engine";
import raw from "@data/generated/dataset.json";
import rawMap from "@data/generated/us-map.json";
import rawSources from "@data/sources.json";

export interface Source {
  publisher: string;
  title: string;
  url: string;
  license: string;
  period: string;
}

export interface FieldProvenance {
  label: string;
  sourceId: string;
  level: GeoLevel;
  period: string;
  note?: string;
}

export interface Dataset {
  version: string;
  generatedAt: string;
  /** True only while developing against synthetic numbers; the UI then says so. */
  synthetic: boolean;
  cities: City[];
  costs: NationalCosts;
  provenance: Record<string, FieldProvenance>;
}

export const dataset = raw as unknown as Dataset;
export const sources = rawSources as Record<string, Source>;
export const cityById = new Map(dataset.cities.map((c) => [c.id, c]));

/** State outlines already projected to SVG by the pipeline. */
export interface UsMap {
  width: number;
  height: number;
  states: { id: string; path: string }[];
  cities: Record<string, [number, number]>;
}
export const usMap = rawMap as unknown as UsMap;
