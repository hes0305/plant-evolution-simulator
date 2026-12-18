/**
 * Sandbox tools (stage 5): introductions with edited genomes, and the protected baseline.
 *
 * Genome editing [A]. A trait shift of d standardized units is applied to a founder by moving the
 * allele values at every QTL that affects the trait, in every chromosome set, by d x e / sum(e^2)
 * (e = the locus's effect on the trait; the least-squares change that produces the shift), using
 * the loci expressed in the founder's phase. Because
 * QTLs are pleiotropic, other traits move with it (for example, raising photosynthesis also raises
 * respiration): an edited genome carries the model's trade-offs. Allele values stay within the
 * locus limits, so a requested shift may be only partly achieved.
 */
import type { Ctx } from '../core/context';
import type { Genome, Individual, LineageRecord, TemplateId } from '../core/types';
import { LOCI, cloneGenome, expressTraits } from '../genetics/genome';
import { TRAIT_NAMES } from '../genetics/architecture';
import { initialDev } from './development';
import { updateSize } from '../organisms/individual';

/** A copy of the genome with QTL alleles moved to shift the named traits. */
export function shiftGenome(g: Genome, shifts: Record<string, number>, phase: 'gametophyte' | 'sporophyte' = 'sporophyte'): Genome {
  const out = cloneGenome(g);
  for (const [trait, d] of Object.entries(shifts)) {
    if (!d || !TRAIT_NAMES.includes(trait)) continue;
    // Loci expressed in the phase being edited (some QTLs act only in gametophytes or sporophytes).
    const loci = LOCI.flatMap((l, i) => (l.kind === 'qtl' && l.effects?.[trait] && l.expressedIn.includes(phase) ? [{ i, e: l.effects[trait], l }] : []));
    const ss = loci.reduce((a, x) => a + x.e * x.e, 0);
    if (!ss) continue;
    for (const { i, e, l } of loci) {
      const delta = (d * e) / ss;
      for (const set of out.sets) set[i] = Math.round(Math.max(l.min, Math.min(l.max, set[i] + delta)) * 1e4) / 1e4 || 0;
    }
  }
  return out;
}

/** Replaces an individual's genome by an edited copy and re-derives its traits and development. */
export function applyTraitShift(ctx: Ctx, ind: Individual, shifts: Record<string, number>): void {
  ind.genome = shiftGenome(ind.genome, shifts, ind.phase);
  ind.traits = expressTraits(ind.genome, ind.phase);
  ind.dev = initialDev(ind);
  updateSize(ctx, ind);
}

/** Readable description of a shift, for lineage names and the log. */
export function describeShift(shifts: Record<string, number> | undefined): string {
  if (!shifts) return '';
  return Object.entries(shifts).filter(([, v]) => v).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ');
}

export function isTemplate(ctx: Ctx, id: string): id is TemplateId {
  return id in ctx.templates;
}

export type { LineageRecord };
