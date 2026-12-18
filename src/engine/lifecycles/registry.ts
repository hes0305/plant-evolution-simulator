import type { TemplateId } from '../core/types';
import type { LifeCycleTemplate } from './types';
import { moss } from './moss';
import { selaginella } from './selaginella';
import { fern } from './fern';
import { conifer } from './conifer';
import { annualHerb } from './annualHerb';

/** Starter templates in display order (not a phylogeny and not an ancestral ladder). */
export const TEMPLATES: Record<TemplateId, LifeCycleTemplate> = { moss, selaginella, fern, conifer, annualHerb };
export const TEMPLATE_ORDER: TemplateId[] = ['moss', 'selaginella', 'fern', 'conifer', 'annualHerb'];
