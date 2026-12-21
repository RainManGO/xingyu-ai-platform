import { z } from 'zod';

// C5 §1 / W2 澄清 §1：三条业务队列的 payload、singletonKey、过期与重试口径。
export const QUEUE_NAMES = {
  planGenerate: 'dev.plan.generate',
  testRun: 'dev.test.run',
  deploy: 'app.deploy',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

const uuid = z.string().uuid();

export const planGeneratePayloadSchema = z.object({
  tenantId: uuid,
  sessionId: uuid,
  specId: uuid,
  planId: uuid,
});
export type PlanGeneratePayload = z.infer<typeof planGeneratePayloadSchema>;

export const testRunPayloadSchema = z.object({
  tenantId: uuid,
  testRunId: uuid,
});
export type TestRunPayload = z.infer<typeof testRunPayloadSchema>;

export const deployPayloadSchema = z.object({
  tenantId: uuid,
  deploymentId: uuid,
});
export type DeployPayload = z.infer<typeof deployPayloadSchema>;

export interface QueueConfig {
  name: string;
  expireInMinutes: number;
}

export interface QueueDefinition<P> extends QueueConfig {
  payloadSchema: z.ZodType<P>;
  /** pg-boss singletonKey = 业务主键（C5 §1：重复入队不重复执行）。 */
  singletonKey: (payload: P) => string;
}

export const PLAN_GENERATE_QUEUE: QueueDefinition<PlanGeneratePayload> = {
  name: QUEUE_NAMES.planGenerate,
  payloadSchema: planGeneratePayloadSchema,
  singletonKey: (p) => p.planId,
  expireInMinutes: 5,
};

export const TEST_RUN_QUEUE: QueueDefinition<TestRunPayload> = {
  name: QUEUE_NAMES.testRun,
  payloadSchema: testRunPayloadSchema,
  singletonKey: (p) => p.testRunId,
  expireInMinutes: 15,
};

export const DEPLOY_QUEUE: QueueDefinition<DeployPayload> = {
  name: QUEUE_NAMES.deploy,
  payloadSchema: deployPayloadSchema,
  singletonKey: (p) => p.deploymentId,
  expireInMinutes: 20,
};

export const ALL_QUEUES: QueueConfig[] = [PLAN_GENERATE_QUEUE, TEST_RUN_QUEUE, DEPLOY_QUEUE];
