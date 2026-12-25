import type { FactorId, Ranked } from "./ranking";

/** A stretch of slider positions over which one city stays in first place. */
export interface LeadSpan {
  cityId: string;
  from: number;
  to: number;
}

export interface FactorSensitivity {
  id: FactorId;
  current: number;
  spans: LeadSpan[];
  /** Slider distance to the nearest change of leader; null if none does it. */
  distanceToFlip: number | null;
}

/**
 * For each factor, who would lead at every position of its slider with the
 * others left alone.
 *
 * A city's score is (A + w x s) / (W + w): A is its weighted sum from the other
 * factors, s its position on this one and w this slider. The denominator is the
 * same for every city, so the order depends only on A + w x s, a straight line
 * in w. The leader is the upper envelope of those lines, found exactly from
 * where they cross rather than by trying slider positions.
 */
export function sensitivity(ranked: Ranked[], weights: Record<FactorId, number>, max = 5): FactorSensitivity[] {
  if (ranked.length === 0) return [];
  const results = ranked[0]!.factors.map(({ id }): FactorSensitivity => {
    const lines = ranked.map((r) => {
      const own = r.factors.find((f) => f.id === id)!.score;
      const rest = r.factors.reduce((sum, f) => (f.id === id ? sum : sum + weights[f.id] * f.score), 0);
      return { cityId: r.city.id, slope: own, start: rest };
    });
    const spans: LeadSpan[] = [];
    let w = 0;
    // On a tie the steeper line leads from here on, then the id decides.
    let leader = [...lines].sort((a, b) => b.start - a.start || b.slope - a.slope || a.cityId.localeCompare(b.cityId))[0]!;
    for (;;) {
      let next: { at: number; line: (typeof lines)[number] } | null = null;
      for (const line of lines) {
        if (line.slope <= leader.slope) continue;
        const at = Math.max(w, (leader.start - line.start) / (line.slope - leader.slope));
        if (at < max && (!next || at < next.at || (at === next.at && line.slope > next.line.slope))) next = { at, line };
      }
      const end = next ? next.at : max;
      if (end > w || !next) spans.push({ cityId: leader.cityId, from: w, to: end });
      if (!next) break;
      w = next.at;
      leader = next.line;
    }
    const current = weights[id];
    const edges = spans.slice(1).map((s) => Math.abs(s.from - current));
    return { id, current, spans, distanceToFlip: edges.length ? Math.min(...edges) : null };
  });
  return results.sort((a, b) => (a.distanceToFlip ?? Infinity) - (b.distanceToFlip ?? Infinity));
}
