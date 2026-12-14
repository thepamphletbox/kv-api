import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { shutdownTelemetry } from './instrumentation';

/** Flushes buffered spans, logs and metrics when the API or worker shuts down (app.close / SIGTERM). */
@Injectable()
export class TelemetryLifecycle implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await shutdownTelemetry();
  }
}
