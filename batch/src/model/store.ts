import type { components } from '../../../api-types/schema.d.ts';

export type Store = Pick<components['schemas']['HappingBarInfo'], 'id' | 'identifier' | 'hpBbsUrl'>;
