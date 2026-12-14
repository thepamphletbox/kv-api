import Transport from 'winston-transport';
import { logger, WinstonNestLogger } from './logger';

/** Captures what the logger writes, without touching stdout. */
class Capture extends Transport {
  records: any[] = [];
  log(info: any, next: () => void) {
    this.records.push(info);
    next();
  }
}

describe('logger', () => {
  const capture = new Capture({ level: 'debug' });
  const level = logger.level;
  beforeAll(() => {
    logger.add(capture);
    logger.level = 'debug';
  });
  afterAll(() => {
    logger.remove(capture);
    logger.level = level;
  });
  beforeEach(() => {
    capture.records = [];
  });

  it('routes Nest log calls with their context', () => {
    const nest = new WinstonNestLogger();
    nest.log('hello', 'Bootstrap');
    nest.warn({ a: 1 }, 'Cfg');
    expect(capture.records[0]).toMatchObject({ level: 'info', message: 'hello', context: 'Bootstrap' });
    expect(capture.records[1]).toMatchObject({ level: 'warn', message: '{"a":1}', context: 'Cfg' });
  });

  it('keeps the stack of Nest errors', () => {
    new WinstonNestLogger().error('unhandled TypeError: x', 'TypeError: x\n    at f', 'Problem');
    expect(capture.records[0]).toMatchObject({ level: 'error', context: 'Problem', stack: 'TypeError: x\n    at f' });
  });

  it('adds a timestamp and no trace id outside a span', () => {
    logger.info('plain');
    expect(capture.records[0].timestamp).toBeDefined();
    expect(capture.records[0].trace_id).toBeUndefined();
  });
});
