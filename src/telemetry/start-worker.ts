// Side-effect import: must be the first import of src/worker.ts (see instrumentation.ts)
import { startTelemetry } from './instrumentation';

startTelemetry('whistleup-worker');
