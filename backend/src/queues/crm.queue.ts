import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';
import { fireAutomationEvent } from '../services/automations.service';

export interface AutomationJobData {
  organizationId: string;
  triggerEvent: string;
  payload: Record<string, unknown>;
  actorId?: string | null;
}

let redisConnection: IORedis | null = null;
let automationQueue: Queue<AutomationJobData> | null = null;
let automationWorker: Worker<AutomationJobData> | null = null;
let redisAvailable = false;

export async function initQueues(): Promise<boolean> {
  if (env.NODE_ENV === 'test') {
    return false;
  }

  try {
    redisConnection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      connectTimeout: 1500,
      lazyConnect: true,
      retryStrategy: () => null,
    });
    redisConnection.on('error', () => {
      // Handled gracefully by fallback when Redis is unavailable
    });
    await redisConnection.connect();
    await redisConnection.ping();

    automationQueue = new Queue<AutomationJobData>('automation-events', {
      connection: redisConnection,
    });

    automationWorker = new Worker<AutomationJobData>(
      'automation-events',
      async (job) => {
        await fireAutomationEvent(job.data);
      },
      { connection: redisConnection }
    );

    redisAvailable = true;
    console.log('BullMQ connected to Redis for background workflow automation.');
    return true;
  } catch {
    redisAvailable = false;
    if (redisConnection) {
      redisConnection.disconnect();
      redisConnection = null;
    }
    return false;
  }
}

export async function enqueueAutomationEvent(data: AutomationJobData): Promise<void> {
  if (redisAvailable && automationQueue) {
    await automationQueue.add(data.triggerEvent, data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 500 },
    });
    return;
  }
  // Deterministic in-process fallback when Redis is offline
  await fireAutomationEvent(data);
}

export async function closeQueues(): Promise<void> {
  if (automationWorker) await automationWorker.close();
  if (automationQueue) await automationQueue.close();
  if (redisConnection) await redisConnection.quit();
}
