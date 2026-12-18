import type { Clade, TemplateId } from '../core/types';
import type { LifeCycleTemplate } from './types';
import { moss, liverwort, hornwort } from './bryophytes';
import { clubmoss, selaginella, fern, waterFern } from './freeSporingVascular';
import { conifer, cycad, ginkgo, ephedra } from './gymnosperms';
import { annualHerb, perennialHerb, windShrub } from './angiosperms';

/** Templates in display order, grouped by clade (not a phylogeny and not an ancestral ladder). */
export const TEMPLATES: Record<TemplateId, LifeCycleTemplate> = {
  moss, liverwort, hornwort, clubmoss, selaginella, fern, waterFern, conifer, cycad, ginkgo, ephedra, annualHerb, perennialHerb, windShrub,
};
export const TEMPLATE_ORDER: TemplateId[] = [
  'moss', 'liverwort', 'hornwort', 'clubmoss', 'selaginella', 'fern', 'waterFern', 'conifer', 'cycad', 'ginkgo', 'ephedra', 'annualHerb', 'perennialHerb', 'windShrub',
];
export const CLADE_ORDER: Clade[] = ['bryophyte', 'lycophyte', 'fern', 'gymnosperm', 'angiosperm'];
export const CLADE_LABEL: Record<Clade, string> = {
  bryophyte: 'Bryophytes', lycophyte: 'Lycophytes', fern: 'Ferns', gymnosperm: 'Gymnosperms', angiosperm: 'Angiosperms',
};
