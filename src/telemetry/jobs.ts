import { metrics, SpanKind, SpanStatusCode, trace, ValueType } from '@opentelemetry/api';
import type { Job, Queue } from 'bullmq';
import { contextLogger } from '../common/logger';

/**
 * Job telemetry for the worker. All of it is a no-op until the SDK is started
 * (src/telemetry/instrumentation.ts), apart from the log lines.
 *
 * - A CONSUMER span per job (`job <queue>/<name>`), so the Postgres and Redis
 *   spans a job makes sit under one trace.
 * - whistleup.job.duration (s): histogram by queue, job name and outcome (ok/error).
 * - whistleup.queue.jobs: jobs per queue and state (waiting, active, delayed, failed).
 *
 * Job data is never recorded: it can hold user ids and notification text.
 */

const tracer = trace.getTracer('whistleup-worker.jobs');
const meter = metrics.getMeter('whistleup-worker.jobs');
const log = contextLogger('Jobs');

const duration = meter.createHistogram('whistleup.job.duration', {
  description: 'Time to run a BullMQ job',
  unit: 's',
  advice: { explicitBucketBoundaries: [0.01, 0.05, 0.1, 0.5, 1, 5, 10, 30, 60, 300] },
});

type Processor = (job: Job) => Promise<unknown>;

/** Wrap a BullMQ processor with a span, a duration metric and an error log. */
export function instrumentProcessor(queue: string, processor: Processor): Processor {
  return (job) =>
    tracer.startActiveSpan(
      `job ${queue}/${job.name}`,
      {
        kind: SpanKind.CONSUMER,
        attributes: {
          'messaging.system': 'bullmq',
          'messaging.destination.name': queue,
          'messaging.operation.type': 'process',
          'messaging.message.id': String(job.id ?? ''),
          'whistleup.job.name': job.name,
          'whistleup.job.attempt': job.attemptsMade + 1,
        },
      },
      async (span) => {
        const start = performance.now();
        let outcome: 'ok' | 'error' = 'ok';
        try {
          return await processor(job);
        } catch (error) {
          outcome = 'error';
          span.recordException(error as Error);
          span.setStatus({ code: SpanStatusCode.ERROR, message: (error as Error)?.message });
          log.error(`job ${queue}/${job.name} failed`, {
            queue,
            job: job.name,
            jobId: job.id,
            attempt: job.attemptsMade + 1,
            stack: (error as Error)?.stack,
          });
          throw error;
        } finally {
          duration.record((performance.now() - start) / 1000, { queue, 'whistleup.job.name': job.name, outcome });
          span.end();
        }
      },
    );
}

const STATES = ['waiting', 'active', 'delayed', 'failed'] as const;

/** Report the job count per queue and state whenever metrics are collected. */
export function observeQueues(queues: Queue[]): void {
  const gauge = meter.createObservableGauge('whistleup.queue.jobs', {
    description: 'Jobs in a BullMQ queue, by state',
    unit: '{job}',
    valueType: ValueType.INT,
  });
  gauge.addCallback(async (result) => {
    for (const q of queues) {
      try {
        const counts = await q.getJobCounts(...STATES);
        for (const state of STATES) result.observe(counts[state] ?? 0, { queue: q.name, state });
      } catch {
        // Redis unavailable: skip this collection; the health check reports it
      }
    }
  });
}
