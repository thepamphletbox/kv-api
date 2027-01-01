import { execSync } from 'child_process';
import { Client } from 'pg';
import { Op, QueryTypes, fn, col } from 'sequelize';
import { adminDatabaseUrl } from './support/env';
import { DEMO_LOGINS, seedDemo } from '../seed/lib/demo';
import {
  Academy,
  Assessment,
  Attendance,
  Batch,
  City,
  Coach,
  CoachScore,
  CoachSport,
  Enrolment,
  Invoice,
  Payment,
  Player,
  PlayerRating,
  Review,
  Session,
  Sport,
  SportCityOverride,
  User,
  UserRole,
  Venue,
} from '../src/models';
import { Sequelize } from 'sequelize-typescript';
import { createSequelize } from '../src/config/database.config';

/** Runs the whole demo seed against its own throw-away database so the shared test DB stays clean. */
describe('seed:demo (PRD section 16, BE-29)', () => {
  const DB = 'whistleup_demo_test';
  const url = (() => {
    const u = new URL(adminDatabaseUrl());
    u.pathname = `/${DB}`;
    return u.toString();
  })();
  let sequelize: Sequelize;
  let result: any;
  jest.setTimeout(240_000);

  beforeAll(async () => {
    const admin = new Client({ connectionString: adminDatabaseUrl() });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${DB}`);
    await admin.end();
    execSync('node src/database/scripts/run-migrations.js', {
      stdio: 'pipe',
      env: { ...process.env, DATABASE_URL: url },
      cwd: process.cwd(),
    });
    sequelize = createSequelize(url);
    result = await seedDemo();
  });
  afterAll(async () => {
    await sequelize.close();
    const admin = new Client({ connectionString: adminDatabaseUrl() });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
    await admin.end();
  });

  it("keeps every enrolment in the enrolled player's own city", async () => {
    const es = await Enrolment.findAll({
      include: [
        { model: Player, as: 'players' },
        { model: Batch, as: 'batches', include: [{ model: Venue, as: 'venues' }] },
      ],
    });
    expect(es.filter((e) => e.batches.venues.city_id !== e.players.city_id)).toHaveLength(0);
  });

  it('creates the PRD volumes', async () => {
    expect(result.skipped).toBe(false);
    expect(await City.count()).toBe(3);
    expect(await Sport.count({ where: { enabled: true } })).toBe(10);
    // the volume counts leave out the fresh login and the academy demo
    const extra = await Coach.findAll({
      attributes: ['id'],
      where: { [Op.or]: { '$users.phone_e164$': '+919000000005', '$academies.name$': 'Kochi Smash Academy' } },
      include: [
        { model: User, as: 'users', attributes: [] },
        { model: Academy, as: 'academies', attributes: [] },
      ],
    });
    const others = { [Op.notIn]: extra.map((c) => c.id) };
    expect(await Coach.count({ where: { id: others } })).toBe(60);
    for (const s of await Sport.findAll())
      expect(
        await CoachSport.count({
          where: { sport_code: s.code, coach_id: others },
        }),
      ).toBe(6);
    expect(await CoachSport.count({ where: { status: 'VERIFIED' } })).toBeGreaterThan(40);
    expect(
      await CoachSport.count({
        where: { status: { [Op.ne]: 'VERIFIED' }, coach_id: others },
        include: [{ model: Coach, as: 'coaches', attributes: [] }],
      }),
    ).toBeGreaterThan(0);
    expect(
      await Coach.count({
        where: { academy_id: { [Op.ne]: null }, '$academies.name$': { [Op.ne]: 'Kochi Smash Academy' } },
        include: [{ model: Academy, as: 'academies', attributes: [] }],
      }),
    ).toBe(4);
    expect(
      await Batch.count({
        where: { '$coaches.academies.name$': { [Op.or]: [null, { [Op.ne]: 'Kochi Smash Academy' }] } },
        include: [
          {
            model: Coach,
            as: 'coaches',
            attributes: [],
            include: [{ model: Academy, as: 'academies', attributes: [] }],
          },
        ],
      }),
    ).toBe(80);
    const freshPlayer = {
      '$users.phone_e164$': {
        [Op.notIn]: ['+919000000004', ...[121, 122, 123, 124, 125, 126].map((n) => `+919000000${n}`)],
      },
    };
    expect(await Player.count({ where: freshPlayer, include: [{ model: User, as: 'users', attributes: [] }] })).toBe(
      300,
    );
    expect(await Player.count({ where: { is_self: false } })).toBe(40);
    expect(
      await Venue.count({
        where: { '$academies.name$': 'Kochi Smash Academy' },
        include: [{ model: Academy, as: 'academies', attributes: [] }],
      }),
    ).toBe(2);
    expect(await Venue.count()).toBeGreaterThanOrEqual(25);
    const kids = (await Player.findAll({
      attributes: ['owner_user_id', [fn('COUNT', col('*')), 'n']],
      where: { is_self: false },
      group: ['owner_user_id'],
      raw: true,
    })) as unknown as { n: number }[];
    expect(Math.max(...kids.map((k) => k.n))).toBeLessThanOrEqual(6); // BR-40 limit holds in the demo data too
    expect(await SportCityOverride.count({ where: { force_enabled: true } })).toBe(30); // every sport live in every city (BR-01)
  });

  it('has history: sessions, attendance, payments with invoices, reviews, assessments, scores', async () => {
    const past = await Session.count({ where: { status: 'COMPLETED' } });
    expect(past).toBeGreaterThan(500);
    expect(await Session.count({ where: { status: 'SCHEDULED', starts_at: { [Op.gt]: new Date() } } })).toBeGreaterThan(
      100,
    );
    expect(await Attendance.count({ where: { status: 'PRESENT' } })).toBeGreaterThan(1000);
    expect(await Attendance.count({ where: { status: { [Op.in]: ['ABSENT', 'EXCUSED'] } } })).toBeGreaterThan(50);
    const pay = await Payment.count({
      where: {
        status: 'CAPTURED',
        '$coaches.academies.name$': { [Op.or]: [null, { [Op.ne]: 'Kochi Smash Academy' }] },
      },
      include: [
        { model: Coach, as: 'coaches', attributes: [], include: [{ model: Academy, as: 'academies', attributes: [] }] },
      ],
    });
    expect(pay).toBeGreaterThan(200);
    expect(await Invoice.count()).toBe(pay);
    expect(
      await Payment.count({
        where: { status: 'CAPTURED', '$coaches.academies.name$': 'Kochi Smash Academy' },
        include: [
          {
            model: Coach,
            as: 'coaches',
            attributes: [],
            include: [{ model: Academy, as: 'academies', attributes: [] }],
          },
        ],
      }),
    ).toBe(12);
    expect(await Review.count()).toBeGreaterThan(50);
    expect(await Assessment.count()).toBeGreaterThan(100);
    expect(await CoachScore.count()).toBeGreaterThan(40);
    expect(await PlayerRating.count()).toBeGreaterThan(50);
    const rating = await PlayerRating.findAll({ attributes: ['rating'] });
    expect(rating.every((r) => r.rating != null && r.rating > 300 && r.rating < 1800)).toBe(true);
    const scores = await CoachScore.findAll();
    expect(Math.max(...scores.map((s) => s.score))).toBeGreaterThan(Math.min(...scores.map((s) => s.score))); // realistic spread
    expect(await Enrolment.count({ where: { status: 'WAITLISTED' } })).toBeGreaterThan(0);
    expect(await Enrolment.count({ where: { status: 'RENEWAL_DUE' } })).toBeGreaterThan(0);
    // seats never exceed capacity
    const over = await sequelize.query<{ n: bigint }>(
      `SELECT COUNT(*)::bigint AS n FROM batches b WHERE b.capacity < (SELECT COUNT(*) FROM enrolments e WHERE e.batch_id = b.id AND e.status IN ('ACTIVE','RENEWAL_DUE','PENDING_PAYMENT','OFFERED'))`,
      { type: QueryTypes.SELECT },
    );
    expect(Number(over[0].n)).toBe(0);
  });

  it('demo logins and mock names are in place', async () => {
    for (const p of Object.values(DEMO_LOGINS))
      expect(await User.findOne({ where: { phone_e164: `+91${p}` } })).toBeTruthy();
    const ravi = await Coach.findOne({
      where: { '$users.phone_e164$': `+91${DEMO_LOGINS.coach}` },
      include: [
        { model: CoachSport, as: 'coach_sports', separate: true },
        { model: Batch, as: 'batches', separate: true },
        { model: User, as: 'users', attributes: [] },
      ],
      rejectOnEmpty: true,
    });
    expect(ravi.display_name).toBe('Ravi Kumar');
    expect(ravi.coach_sports.map((c) => [c.sport_code, c.status])).toEqual([['VOLLEYBALL', 'VERIFIED']]);
    expect(ravi.batches.map((b) => b.title).sort()).toEqual(['Evening Advanced', 'Weekend Juniors']);
    const parent = await User.findOne({
      where: { phone_e164: `+91${DEMO_LOGINS.parent}` },
      include: [{ model: Player, as: 'players', separate: true }],
      rejectOnEmpty: true,
    });
    expect(parent.players.map((p) => p.first_name).sort()).toEqual(['Ananya', 'Kabir']);
    for (const n of ['Sneha', 'Arjun', 'Thomas'])
      expect(await Player.count({ where: { first_name: n } })).toBeGreaterThan(0);
    expect(await Coach.count({ where: { display_name: 'Prakash K' } })).toBe(1);
    // the demo coach's evening batch is full with a waitlist, and the student is enrolled
    const eve = ravi.batches.find((b) => b.title === 'Evening Advanced')!;
    expect(await Enrolment.count({ where: { batch_id: eve.id, status: 'ACTIVE' } })).toBe(12);
    expect(await Enrolment.count({ where: { batch_id: eve.id, status: 'WAITLISTED' } })).toBe(3);
    expect(await UserRole.count({ where: { role: 'PLATFORM_ADMIN' } })).toBe(1);
  });

  it('is safe to run twice', async () => {
    const before = await User.count();
    const again = await seedDemo();
    expect(again.skipped).toBe(true);
    expect(await User.count()).toBe(before);
  });
});
