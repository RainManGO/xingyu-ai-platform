import type { components } from './openapi';

export type MeResponse = components['schemas']['MeResponse'];
export type Problem = components['schemas']['Problem'];
export type FieldError = NonNullable<Problem['errors']>[number];

export type { paths, components, operations } from './openapi';
