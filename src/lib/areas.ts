import { z } from "./zod";
import type { Area, TravelMode } from "@/engine";

const ring = z.array(z.tuple([z.number(), z.number()]));
const shape = z.union([
  z.object({ type: z.literal("Polygon"), coordinates: z.array(ring) }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(ring)) }),
]);

export const areaFileSchema = z.object({
  cityId: z.string(),
  built: z.string(),
  overture: z.string(),
  traffic: z.number(),
  timetables: z.array(z.string()),
  chunk: z.number().int().positive(),
  /** The tract holding (or nearest) City Hall: the starting workplace. */
  downtown: z.string(),
  highways: z.array(ring),
  tracts: z.array(z.object({
    id: z.string(), town: z.string().nullable(), inCity: z.boolean(), near: z.string().nullable(),
    center: z.tuple([z.number(), z.number()]),
    rent: z.array(z.number().nullable()).length(5), rentBasis: z.string().length(5),
    groceries: z.number(), restaurants: z.number(), cafes: z.number(), bars: z.number(),
    green: z.number(), departures: z.number(), shape,
  })),
});
export type AreaFile = z.infer<typeof areaFileSchema>;
export type MappedArea = Area & { shape: z.infer<typeof shape> };

const cache = new Map<string, Promise<unknown>>();
/** Fetch once per visit. A failure is forgotten so that a retry can work. */
function once<T>(url: string, read: (r: Response) => Promise<T>): Promise<T> {
  const hit = cache.get(url);
  if (hit) return hit as Promise<T>;
  const request = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${r.status}`);
    return read(r);
  });
  cache.set(url, request);
  request.catch(() => cache.delete(url));
  return request;
}

export const loadAreas = (cityId: string): Promise<AreaFile> =>
  once(`/areas/${cityId}/areas.json`, async (r) => (await r.json()) as AreaFile);

/**
 * Minutes from every area to one workplace. Workplaces are grouped 64 to a
 * file, so a request shows which part of a city was opened, not which tract.
 */
export async function loadTimes(file: AreaFile, workplace: number, mode: TravelMode): Promise<Uint8Array> {
  const block = Math.floor(workplace / file.chunk);
  const name = mode === "car" ? "drive" : "transit";
  const bytes = await once(`/areas/${file.cityId}/${name}-${block}.bin`, (r) => r.arrayBuffer());
  const n = file.tracts.length;
  return new Uint8Array(bytes, (workplace % file.chunk) * n, n);
}

const BOROUGHS: Record<string, string> = { "36005": "Bronx", "36047": "Brooklyn", "36061": "Manhattan", "36081": "Queens", "36085": "Staten Island" };
type Named = Pick<Area, "near" | "town" | "id">;
export const townOf = (a: Named) => BOROUGHS[a.id.slice(0, 5)] ?? a.town;

/** Areas sharing a name in one town and county. Murray Hill is in both Manhattan and Queens. */
export const groupKey = (a: Named) => `${areaName(a)}|${a.town}|${a.id.slice(0, 5)}`;

export const areaName = (a: Named) => a.near ?? a.town ?? `Tract ${a.id.slice(5)}`;
