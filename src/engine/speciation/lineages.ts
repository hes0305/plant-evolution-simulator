/**
 * Lineage records and generation accounting.
 *
 * In this foundation stage each starter template founds one lineage; lineage splitting, species
 * status labels and the lineage network are Prompt 8. What is implemented here is the rule that
 * generation is measured, never assumed: every syngamy adds the zygote-to-zygote interval on the
 * maternal line (sporophyte generation to sporophyte generation, passing through the gametophyte),
 * so a moss, a fern and an annual herb report different generation times from the same calendar.
 */
import type { Individual, LineageRecord, SimState, TemplateId } from '../core/types';
import { logEvent } from '../core/events';
import { emptyLifeHistory } from '../ecology/lifeHistory';

export function createLineage(state: SimState, templateId: TemplateId, name: string, sporophytePloidy = 2): LineageRecord {
  if (sporophytePloidy < 2 || sporophytePloidy % 2 !== 0) throw new Error('sporophyte ploidy must be even and >= 2');
  const rec: LineageRecord = {
    id: state.nextId++, templateId, name, sporophytePloidy, founderTick: state.tick, extinctTick: null,
    zygotes: 0, intervalSum_d: 0, intervalCount: 0, maxGenerationIndex: 0, lifeHistory: emptyLifeHistory(),
  };
  state.lineages.push(rec);
  return rec;
}

export function lineageOf(state: SimState, id: number): LineageRecord | undefined {
  return state.lineages.find((l) => l.id === id);
}

/**
 * Records a zygote whose maternal parent is `mother` (a gametophyte for non-seed plants, a
 * sporophyte for seed plants). Returns the generation index and lineage zygote tick to give the new
 * sporophyte.
 */
export function recordZygote(state: SimState, mother: Individual, zygoteTick: number): { generationIndex: number; lineageZygoteTick: number } {
  const rec = lineageOf(state, mother.lineageId);
  const generationIndex = mother.generationIndex + 1;
  if (rec) {
    rec.zygotes++;
    if (mother.lineageZygoteTick !== null) {
      rec.intervalSum_d += zygoteTick - mother.lineageZygoteTick;
      rec.intervalCount++;
    }
    if (generationIndex > rec.maxGenerationIndex) {
      rec.maxGenerationIndex = generationIndex;
      logEvent(state, {
        type: 'generation', templateId: rec.templateId, level: 'notable',
        message: `${rec.name}: first zygote of lineage generation ${generationIndex}`,
      });
    }
  }
  return { generationIndex, lineageZygoteTick: zygoteTick };
}

export function meanGenerationTime_d(rec: LineageRecord): number | null {
  return rec.intervalCount > 0 ? rec.intervalSum_d / rec.intervalCount : null;
}

export function checkExtinctions(state: SimState): void {
  for (const rec of state.lineages) {
    if (rec.extinctTick !== null) continue;
    const alive = state.individuals.some((i) => i.lineageId === rec.id)
      || state.cohorts.some((c) => c.lineageId === rec.id && c.kind !== 'pollen' && c.count >= 1);
    if (!alive) {
      rec.extinctTick = state.tick;
      logEvent(state, { type: 'extinction', templateId: rec.templateId, level: 'warning', message: `${rec.name}: lineage extinct in this world (no individuals or viable propagules left)` });
    }
  }
}
