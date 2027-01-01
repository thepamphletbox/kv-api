import { execSync } from 'child_process';
import { Client } from 'pg';
import { Test } from '@nestjs/testing';
import { adminDatabaseUrl } from './support/env';
import { seedDemo } from '../seed/lib/demo';
import { SettleService } from '../src/modules/matches/settle.service';
import { ensureAwaitingConfirm, seedPhase2, seedSessionDemo } from '../seed/lib/phase2';
import {
  CommentaryLine,
  Competition,
  CompetitionEntry,
  ContactRequest,
  FixtureRound,
  Follow,
  Match,
  MatchSidePlayer,
  PlaySession,
  Player,
  PlayerCareerStats,
  SessionMember,
  User,
  UserRole,
} from '../src/models';
import { Sequelize } from 'sequelize-typescript';
import { createSequelize } from '../src/config/database.config';

/** Whole Phase 2 demo seed against its own throw-away database (after seed:demo). */
describe('seed:phase2 (P2-D)', () => {
  const DB = 'whistleup_phase2_test';
  const url = (() => {
    const u = new URL(adminDatabaseUrl());
    u.pathname = `/${DB}`;
    return u.toString();
  })();
  let session: any;
  let app: any;
  let sequelize: Sequelize;
  let first: any;
  const saved = process.env.DATABASE_URL;
  jest.setTimeout(420_000);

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
    await seedDemo();
    process.env.DATABASE_URL = url;
    const { AppModule } = await import('../src/app.module');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    await app.init();
    first = await seedPhase2(app);
    session = await seedSessionDemo(app);
  });
  afterAll(async () => {
    await app?.close();
    await sequelize.close();
    process.env.DATABASE_URL = saved;
    const admin = new Client({ connectionString: adminDatabaseUrl() });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
    await admin.end();
  });

  it('seeds the demo play session once', async () => {
    expect(session.skipped).toBe(false);
    const s = await PlaySession.findOne({ where: { id: session.sessionId }, rejectOnEmpty: true });
    expect(s).toMatchObject({ visibility: 'PUBLIC', status: 'OPEN' });
    expect(await SessionMember.count({ where: { session_id: s.id, status: 'ACCEPTED' } })).toBe(6); // Arjun, Rohit, Divya, Kiran + Meera and Anjali, who joined by accepting their match
    expect(
      (await Match.findAll({ where: { session_id: s.id }, order: [['queue_pos', 'ASC']] })).map((m) => [
        m.queue_pos,
        m.status,
      ]),
    ).toEqual([
      [1, 'SCHEDULED'],
      [2, 'SCHEDULED'],
    ]);
    expect(await Follow.count({ where: { target_id: s.id, target_type: 'SESSION' } })).toBe(1);
    expect((await seedSessionDemo(app)).skipped).toBe(true);
  });

  it('builds the scenarios, gives Sneha a rating, and is idempotent', async () => {
    expect(first.skipped).toBe(false);
    const status = async (id: string) => (await Match.findOne({ where: { id }, rejectOnEmpty: true })).status;
    expect(await status(first.live)).toBe('LIVE');
    expect(await status(first.awaiting)).toBe('SUBMITTED');
    expect(await status(first.disputed)).toBe('DISPUTED');
    expect(await CommentaryLine.count({ where: { match_id: first.live } })).toBeGreaterThan(20);
    const sneha = await Player.findOne({
      where: { is_self: true, '$users.phone_e164$': '+919000000001' },
      include: [{ model: User, as: 'users', attributes: [] }],
      rejectOnEmpty: true,
    });
    const c = await PlayerCareerStats.findOne({
      where: { player_id: sneha.id, sport_code: 'BADMINTON' },
      rejectOnEmpty: true,
    });
    expect(c.rated_matches).toBeGreaterThanOrEqual(7);
    const awaitingSides = await MatchSidePlayer.findAll({ where: { match_id: first.awaiting } });
    expect(awaitingSides.some((s) => s.player_id === sneha.id)).toBe(true);
    expect((await Competition.findOne({ where: { id: first.openTournament }, rejectOnEmpty: true })).status).toBe(
      'ENTRIES_OPEN',
    );
    expect(await CompetitionEntry.count({ where: { competition_id: first.openTournament, status: 'CONFIRMED' } })).toBe(
      5,
    );
    expect(
      await CompetitionEntry.count({ where: { competition_id: first.openTournament, status: 'PENDING_PARTNER' } }),
    ).toBe(1);
    const ko = await Match.findAll({
      where: { competition_id: first.knockout },
      include: [{ model: FixtureRound, as: 'fixtures_rounds' }],
      order: [['position', 'ASC']],
    });
    expect(ko.map((m) => m.status).sort()).toEqual(['CONFIRMED', 'SCHEDULED', 'SCHEDULED']);
    expect(
      await UserRole.count({
        where: { role: 'SELECTOR', '$users.phone_e164$': '+919000000007' },
        include: [{ model: User, as: 'users', attributes: [] }],
      }),
    ).toBe(1);
    expect(await ContactRequest.count({ where: { player_id: sneha.id, status: 'PENDING' } })).toBe(1);
    const su = await User.findOne({ where: { phone_e164: '+919000000007' }, rejectOnEmpty: true });
    await UserRole.create({ user_id: su.id, role: 'ACADEMY_ADMIN' }); // e.g. picked by mistake in the app
    const before = await Match.count();
    expect((await seedPhase2(app)).skipped).toBe(true);
    expect(await Match.count()).toBe(before);
    expect((await UserRole.findAll({ where: { user_id: su.id } })).map((r) => r.role)).toEqual(['SELECTOR']); // reseed repairs the demo selector
  });

  it('cleaner support: rebuildRatings reproduces the ratings; the confirm card is restored after a journey confirms it', async () => {
    const before = await PlayerCareerStats.findAll({
      order: [
        ['player_id', 'ASC'],
        ['sport_code', 'ASC'],
      ],
    });
    await app.get(SettleService).rebuildRatings();
    const after = await PlayerCareerStats.findAll({
      order: [
        ['player_id', 'ASC'],
        ['sport_code', 'ASC'],
      ],
    });
    expect(after.map((c) => [c.player_id, c.matches, c.rated_matches, Math.round(c.rating)])).toEqual(
      before.map((c) => [c.player_id, c.matches, c.rated_matches, Math.round(c.rating)]),
    );
    expect((await ensureAwaitingConfirm(app)).skipped).toBe(true);
    await Match.update({ status: 'CONFIRMED' }, { where: { status: 'SUBMITTED' } });
    const r: any = await ensureAwaitingConfirm(app);
    expect(r.skipped).toBe(false);
    expect((await Match.findOne({ where: { id: r.matchId }, rejectOnEmpty: true })).status).toBe('SUBMITTED');
  });
});
