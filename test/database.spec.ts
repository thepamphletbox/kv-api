import { spawn, spawnSync } from 'child_process';
import { Client } from 'pg';
import { Op, QueryTypes, UniqueConstraintError } from 'sequelize';
import { newId } from '../src/common/ids';
import { stripSqlLiterals } from '../src/common/sql-redact';
import { insertNew } from '../src/database/insert-new';
import { DpdpService } from '../src/modules/dpdp/dpdp.service';
import { PayoutsService } from '../src/modules/payments/payouts.service';
import {
  Assessment,
  AuditLog,
  BatchSchedule,
  Booking,
  ChatThread,
  City,
  Coach,
  Consent,
  Device,
  Enrolment,
  IdempotencyKey,
  Invoice,
  Notification,
  Payout,
  Player,
  PlayerSport,
  Session,
  User,
  UserRole,
  Venue,
  VenueSport,
} from '../src/models';
import { batchBody, createTestApp, login, makeVenueCoach, TestCtx, testPhone, verifyCoach } from './support/app';
import { expectProblem } from './support/contract';
import { adminDatabaseUrl } from './support/env';

describe('database access (Sequelize)', () => {
  let ctx: TestCtx;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => {
    await ctx.app.close();
  });
  const user = () => User.create({ id: newId(), phone_e164: `+91${testPhone()}` });
  const post = (who: any, path: string, body: any) =>
    ctx.http().post(`/v1${path}`).set(who.auth).set('Idempotency-Key', newId()).send(body);
  async function student() {
    const s = await login(ctx);
    const selfPlayer = { firstName: 'Sneha', lastName: 'Menon', dob: '1995-04-04', gender: 'FEMALE' };
    const me = await post(s, '/me/roles', { role: 'STUDENT', selfPlayer }).expect(201);
    return { ...s, playerId: me.body.players[0].id as string };
  }
  async function coachWithBatch(extra: any = {}) {
    const coach = await makeVenueCoach(ctx);
    await verifyCoach(ctx, coach.coachId);
    const body = batchBody(coach.venueId, { minAge: 18, maxAge: 40, ...extra });
    return { coach, batch: (await post(coach, '/batches', body).expect(201)).body };
  }
  async function paid(batchId: string) {
    const s = await student();
    const e = await post(s, '/enrolments', { batchId, playerId: s.playerId, plan: 'MONTHLY' }).expect(201);
    const o = await post(s, '/payments/orders', { enrolmentId: e.body.id }).expect(201);
    await ctx.http().post(`/v1/_dev/payments/${o.body.paymentId}/succeed`).expect(200);
    return { ...s, paymentId: o.body.paymentId as string };
  }

  describe('transactions', () => {
    it('a failure in the middle undoes everything before it', async () => {
      const coach = await makeVenueCoach(ctx);
      const failing = jest.spyOn(VenueSport, 'bulkCreate').mockRejectedValueOnce(new Error('boom'));
      try {
        await ctx
          .http()
          .patch(`/v1/venues/${coach.venueId}`)
          .set(coach.auth)
          .send({ name: 'Renamed Court', sports: [{ sportCode: 'VOLLEYBALL', venueType: 'INDOOR' }] })
          .expect(500);
        expect(failing).toHaveBeenCalled();
      } finally {
        failing.mockRestore();
      }
      const v = await Venue.findOne({ where: { id: coach.venueId }, rejectOnEmpty: true });
      expect(v.name).toBe('Court One');
      expect(await VenueSport.count({ where: { venue_id: coach.venueId } })).toBe(1);
    });

    it('a batch keeps its schedule when saving the new one fails', async () => {
      const coach = await makeVenueCoach(ctx);
      await verifyCoach(ctx, coach.coachId);
      const b = await ctx.http().post('/v1/batches').set(coach.auth).send(batchBody(coach.venueId)).expect(201);
      const failing = jest.spyOn(BatchSchedule, 'bulkCreate').mockRejectedValueOnce(new Error('boom'));
      try {
        await ctx
          .http()
          .patch(`/v1/batches/${b.body.id}`)
          .set(coach.auth)
          .send({ title: 'Changed', schedule: [{ weekday: 2, startTime: '07:00', durationMin: 60 }] })
          .expect(500);
      } finally {
        failing.mockRestore();
      }
      const after = await ctx.http().get(`/v1/batches/${b.body.id}`).set(coach.auth).expect(200);
      expect(after.body.title).toBe('Evening Advanced');
      expect(after.body.schedule).toHaveLength(2);
    });

    it('a payout whose items fail to save is not created, and the next run builds it', async () => {
      const { coach, batch } = await coachWithBatch();
      await Coach.update({ payout_verified: true, payout_ref: 'fa_mock_rollback' }, { where: { id: coach.coachId } });
      await paid(batch.id);
      ctx.clock.freeze(new Date(Date.now() + 10 * 86_400_000));
      const query = ctx.sequelize.query.bind(ctx.sequelize) as (...a: any[]) => Promise<any>;
      const failing = jest
        .spyOn(ctx.sequelize, 'query')
        .mockImplementation((...a: any[]) =>
          String(a[0]).startsWith('INSERT INTO payout_items') ? Promise.reject(new Error('boom')) : query(...a),
        );
      const build = () => ctx.app.get(PayoutsService).build({ coachId: coach.coachId });
      try {
        await expect(build()).rejects.toThrow('boom');
        failing.mockRestore();
        expect(await Payout.count({ where: { coach_id: coach.coachId } })).toBe(0);
        expect(await build()).toBe(1);
      } finally {
        failing.mockRestore();
        ctx.clock.unfreeze();
      }
    });

    it('a purge that fails at its last step deletes nothing', async () => {
      const { coach } = await coachWithBatch();
      const s = await student();
      await Assessment.create({
        id: newId(),
        player_id: s.playerId,
        coach_id: coach.coachId,
        sport_code: 'VOLLEYBALL',
        period_month: new Date('2026-12-01T00:00:00Z'),
      });
      await AuditLog.create({
        action: 'CHILD_DELETION_SCHEDULED',
        entity_type: 'player',
        entity_id: s.playerId,
        created_at: new Date(Date.now() - 31 * 86_400_000),
      });
      const latest = { where: { player_id: s.playerId, type: 'DATA_PROCESSING' } };
      await Consent.update({ granted: false }, latest);
      const failing = jest.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('boom'));
      const purge = () => ctx.app.get(DpdpService).purgeDue({ playerId: s.playerId });
      try {
        await expect(purge()).rejects.toThrow('boom');
      } finally {
        failing.mockRestore();
      }
      const kept = await Player.findOne({ where: { id: s.playerId }, rejectOnEmpty: true });
      expect(kept).toMatchObject({ first_name: 'Sneha', deleted_at: null });
      expect(await Assessment.count({ where: { player_id: s.playerId } })).toBe(1);
      expect(await purge()).toEqual({ accounts: 0, children: 1 });
    });

    it('the test guard rejects a query that leaves its transaction', async () => {
      const outside = ctx.sequelize.transaction(async () => City.count());
      await expect(outside).rejects.toThrow('query outside the open transaction');
      const inside = ctx.sequelize.transaction(async (tx) => City.count({ transaction: tx }));
      await expect(inside).resolves.toBeGreaterThan(0);
    });
  });

  describe('unique rules', () => {
    it('a duplicate is a UniqueConstraintError', async () => {
      const u = await user();
      await expect(User.create({ id: newId(), phone_e164: u.phone_e164 })).rejects.toBeInstanceOf(
        UniqueConstraintError,
      );
    });

    it('two chat starts at once give the same thread', async () => {
      const coach = await makeVenueCoach(ctx);
      await verifyCoach(ctx, coach.coachId);
      const s = await login(ctx);
      await ctx
        .http()
        .post('/v1/me/roles')
        .set(s.auth)
        .send({
          role: 'STUDENT',
          selfPlayer: { firstName: 'Sneha', lastName: 'Menon', dob: '1995-04-04', gender: 'FEMALE' },
        })
        .expect(201);
      const start = () => ctx.http().post('/v1/chat/threads').set(s.auth).send({ coachId: coach.coachId });
      const [a, b] = await Promise.all([start(), start()]);
      expect([a.status, b.status].every((x) => x < 300)).toBe(true);
      expect(a.body.id).toBe(b.body.id);
      expect(await ChatThread.count({ where: { coach_id: coach.coachId } })).toBe(1);
    });

    // The next four make the check before the insert miss, as it does when two requests arrive together,
    // so the database's own rule has to answer.
    it("a second first login for one number uses the winner's account", async () => {
      const phone = testPhone();
      const winner = await User.create({ id: newId(), phone_e164: `+91${phone}` });
      await ctx.http().post('/v1/auth/otp').send({ phone }).expect(202);
      const miss = jest.spyOn(User, 'findOne').mockResolvedValueOnce(null);
      const r = await ctx.http().post('/v1/auth/verify').send({ phone, otp: '123456', deviceId: 'd1' });
      expect(miss).toHaveBeenCalled();
      miss.mockRestore();
      expect(r.status).toBe(200);
      const me = await ctx.http().get('/v1/me').set('Authorization', `Bearer ${r.body.accessToken}`).expect(200);
      expect(me.body.id).toBe(winner.id);
    });

    it('a second enrolment in the same batch is 409 ALREADY_ENROLLED', async () => {
      const { batch } = await coachWithBatch();
      const s = await student();
      const body = { batchId: batch.id, playerId: s.playerId, plan: 'MONTHLY' };
      await post(s, '/enrolments', body).expect(201);
      const miss = jest.spyOn(Enrolment, 'findOne').mockResolvedValueOnce(null);
      const r = await post(s, '/enrolments', body);
      expect(miss).toHaveBeenCalled();
      miss.mockRestore();
      expectProblem(r, 409, 'ALREADY_ENROLLED');
      expect(await Enrolment.count({ where: { batch_id: batch.id } })).toBe(1);
    });

    it('a second trial with the same coach is 409 TRIAL_ALREADY_USED (BR-32)', async () => {
      const { batch } = await coachWithBatch({ trialAllowed: true, trialFeePaise: 0 });
      const session = await Session.findOne({
        where: { batch_id: batch.id, starts_at: { [Op.gt]: new Date() } },
        order: [['starts_at', 'ASC']],
        rejectOnEmpty: true,
      });
      const s = await student();
      const body = { type: 'TRIAL', playerId: s.playerId, sessionId: session.id };
      await post(s, '/bookings', body).expect(201);
      const miss = jest.spyOn(Booking, 'count').mockResolvedValueOnce(0 as any);
      const r = await post(s, '/bookings', body);
      expect(miss).toHaveBeenCalled();
      miss.mockRestore();
      expectProblem(r, 409, 'TRIAL_ALREADY_USED');
      expect(await Booking.count({ where: { player_id: s.playerId } })).toBe(1);
    });

    it('an invoice number taken by another payment is skipped', async () => {
      const { batch } = await coachWithBatch();
      const first = await paid(batch.id);
      const taken = await Invoice.findOne({ where: { payment_id: first.paymentId }, rejectOnEmpty: true });
      const [, prefix, seq] = /^(.*\/)(\d+)$/.exec(taken.number)!;
      const stale = { number: `${prefix}${String(Number(seq) - 1).padStart(6, '0')}` };
      const miss = jest.spyOn(Invoice, 'findOne').mockResolvedValueOnce(stale as any);
      const create = jest.spyOn(Invoice, 'create');
      const second = await paid(batch.id);
      expect(create.mock.calls.length).toBeGreaterThan(1); // the first try hit the taken number
      create.mockRestore();
      miss.mockRestore();
      const got = await Invoice.findOne({ where: { payment_id: second.paymentId }, rejectOnEmpty: true });
      expect(got.number).not.toBe(taken.number);
    });

    it('saving a sport or device again keeps what the request left out', async () => {
      const s = await student();
      const sport = (body: any) =>
        ctx.http().put(`/v1/players/${s.playerId}/sports/VOLLEYBALL`).set(s.auth).send(body).expect(204);
      const saved = () => PlayerSport.findOne({ where: { player_id: s.playerId }, rejectOnEmpty: true });
      await sport({ level: 'ADVANCED', attributes: { POSITION: 'Setter' } });
      await sport({});
      expect(await saved()).toMatchObject({ level: 'ADVANCED', attributes: { POSITION: 'Setter' } });
      await sport({ attributes: { POSITION: 'Libero' } });
      expect(await saved()).toMatchObject({ level: 'ADVANCED', attributes: { POSITION: 'Libero' } });
      await sport({ level: 'BEGINNER' });
      expect(await saved()).toMatchObject({ level: 'BEGINNER', attributes: { POSITION: 'Libero' } });

      const device = { platform: 'android', pushToken: `ExponentPushToken[${newId()}]` };
      await post(s, '/me/devices', { ...device, appVersion: '1.0.0' }).expect(204);
      await post(s, '/me/devices', device).expect(204);
      const d = await Device.findOne({ where: { push_token: device.pushToken }, rejectOnEmpty: true });
      expect(d.app_version).toBe('1.0.0');
    });

    it('insertNew counts only the rows that were new', async () => {
      const u = await user();
      const row = { key: `${u.id}:insert-new`, user_id: u.id, request_hash: 'h', created_at: new Date() };
      expect(await insertNew(IdempotencyKey, [row])).toBe(1);
      expect(await insertNew(IdempotencyKey, [row, { ...row, key: `${row.key}-2` }])).toBe(1);
      expect(await insertNew(IdempotencyKey, [])).toBe(0);
    });
  });

  describe('reading rows', () => {
    it('rejectOnEmpty is about the row, not its lists', async () => {
      const u = await user();
      const include = [{ model: UserRole, as: 'user_roles', separate: true }];
      const found = await User.findOne({ where: { id: u.id }, include, rejectOnEmpty: true });
      expect(found.user_roles).toEqual([]);
      await expect(User.findOne({ where: { id: newId() }, include, rejectOnEmpty: true })).rejects.toThrow();
    });
  });

  describe('column types', () => {
    it.each(['America/Los_Angeles', 'Asia/Kolkata', 'UTC'])('a date stays the same day with TZ=%s', async (tz) => {
      const saved = process.env.TZ;
      process.env.TZ = tz;
      try {
        const u = await user();
        const dob = new Date('2010-03-04T00:00:00Z');
        const p = await Player.create({
          id: newId(),
          owner_user_id: u.id,
          is_self: true,
          first_name: 'A',
          last_name: 'B',
          dob,
          gender: 'FEMALE',
        });
        const [raw] = await ctx.sequelize.query<{ dob: string; bound: string }>(
          'SELECT dob::text AS dob, $2::date::text AS bound FROM players WHERE id = $1::uuid',
          { bind: [p.id, dob], type: QueryTypes.SELECT },
        );
        expect(raw).toEqual({ dob: '2010-03-04', bound: '2010-03-04' });
        const back = await Player.findOne({ where: { id: p.id, dob: { [Op.lte]: dob } }, rejectOnEmpty: true });
        expect(back.dob).toEqual(dob);
      } finally {
        if (saved === undefined) delete process.env.TZ;
        else process.env.TZ = saved;
      }
    });

    it('times of day, enum arrays and coordinates survive the round trip', async () => {
      const coach = await makeVenueCoach(ctx);
      await verifyCoach(ctx, coach.coachId);
      const b = await ctx.http().post('/v1/batches').set(coach.auth).send(batchBody(coach.venueId)).expect(201);
      const extra = { batch_id: b.body.id as string, weekday: 5, start_time: new Date('1970-01-01T17:30:00Z') };
      await BatchSchedule.create({ id: newId(), ...extra, duration_min: 60 }); // a single insert binds its values, a bulk one writes them
      const s = await BatchSchedule.findOne({ where: { batch_id: b.body.id, weekday: 5 }, rejectOnEmpty: true });
      expect(s.start_time).toEqual(extra.start_time);
      const v = await Venue.findOne({ where: { id: coach.venueId }, rejectOnEmpty: true });
      expect([v.lat, v.lng]).toEqual([9.97, 76.28]);
      const u = await user();
      const n = await Notification.create({
        id: newId(),
        user_id: u.id,
        event: 'TEST',
        title: 't',
        body: 'b',
        channels: ['PUSH', 'SMS'],
      });
      await n.reload();
      expect(n.channels).toEqual(['PUSH', 'SMS']);
    });

    it('default timestamps have milliseconds only, as page cursors do', async () => {
      const u = await user();
      const [row] = await ctx.sequelize.query<{ same: boolean }>(
        `SELECT created_at = date_trunc('milliseconds', created_at) AS same FROM users WHERE id = $1::uuid`,
        { bind: [u.id], type: QueryTypes.SELECT },
      );
      expect(row.same).toBe(true);
    });
  });

  it('SQL that leaves the server carries no values', () => {
    const sql = `SELECT "id" FROM "users" WHERE "phone_e164" = '+919876543210' AND "name" = 'O''Neil' AND "age" > 17 LIMIT $1`;
    expect(stripSqlLiterals(sql)).toBe(
      'SELECT "id" FROM "users" WHERE "phone_e164" = ? AND "name" = ? AND "age" > ? LIMIT $1',
    );
  });

  describe('migration commands', () => {
    const DB = `whistleup_migrations_test`;
    const url = (() => {
      const u = new URL(adminDatabaseUrl());
      u.pathname = `/${DB}`;
      return u.toString();
    })();
    const admin = async (...sql: string[]) => {
      const c = new Client({ connectionString: adminDatabaseUrl() });
      await c.connect();
      for (const s of sql) await c.query(s);
      await c.end();
    };
    const run = (script: string, env: Record<string, string> = {}) => {
      const r = spawnSync('node', [`src/database/scripts/${script}.js`], {
        env: { ...process.env, DATABASE_URL: url, ...env },
        encoding: 'utf8',
      });
      return { code: r.status, out: `${r.stdout}${r.stderr}` };
    };
    const drop = `DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`;
    beforeEach(() => admin(drop, `CREATE DATABASE ${DB}`));
    afterAll(() => admin(drop));

    it('build the schema once, then find nothing to do; the starting migration cannot be undone', () => {
      expect(run('migration-status').out).toContain('pending  20261231120000-initial-schema.js');
      const first = run('run-migrations');
      expect(first.out).toContain('Applied');
      expect(first.code).toBe(0);
      const second = run('run-migrations');
      expect(second.out).toContain('No pending migrations');
      expect(second.code).toBe(0);
      expect(run('migration-status').out).toContain('applied  20261231120000-initial-schema.js');
      expect(run('rollback-migrations').code).toBe(1);
      expect(run('rollback-migrations', { NODE_ENV: 'production' }).out).toContain('not allowed in production');
    }, 60_000);

    it('two first runs at once both succeed, even with a pool of one connection', async () => {
      const start = () =>
        new Promise<{ code: number | null; out: string }>((resolve) => {
          const p = spawn('node', ['src/database/scripts/run-migrations.js'], {
            env: { ...process.env, DATABASE_URL: url, DB_POOL_MAX: '1', DB_POOL_ACQUIRE: '8000' },
          });
          let out = '';
          p.stdout.on('data', (d) => (out += d));
          p.stderr.on('data', (d) => (out += d));
          p.on('close', (code) => resolve({ code, out }));
        });
      const runs = await Promise.all([start(), start()]);
      expect(runs.map((x) => x.code)).toEqual([0, 0]);
      expect(runs.filter((x) => x.out.includes('Applied 1 migration(s)'))).toHaveLength(1);
      expect(runs.filter((x) => x.out.includes('No pending migrations'))).toHaveLength(1);
    }, 60_000);

    it('refuse a database made by the old Prisma migrations and leave it as it was', async () => {
      const c = new Client({ connectionString: url });
      await c.connect();
      await c.query('CREATE TABLE _prisma_migrations (id text)');
      const r = run('run-migrations');
      expect(r.code).toBe(1);
      expect(r.out).toContain('made by the old Prisma migrations');
      const t = await c.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`);
      await c.end();
      expect(t.rows).toEqual([{ table_name: '_prisma_migrations' }]);
    }, 60_000);
  });
});
