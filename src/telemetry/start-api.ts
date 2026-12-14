// Side-effect import: must be the first import of src/main.ts (see instrumentation.ts)
import { startTelemetry } from './instrumentation';

startTelemetry('kv-api');
