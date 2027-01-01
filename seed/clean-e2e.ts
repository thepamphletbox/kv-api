import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Op, QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AppModule } from '../src/app.module';
import { ensureAwaitingConfirm } from './lib/phase2';
import { SettleService } from '../src/modules/matches/settle.service';
import { Competition, Follow, Match, MatchSidePlayer, PlaySession, Player, Team, User } from '../src/models';

// Demo data never talks to real providers (SMS, WhatsApp, push, payments) unless asked to
process.env.ADAPTER_MODE ??= 'mock';

/**
 * Removes end-to-end journey data from the dev DB: matches, sessions, tournaments (with their team entries), saved teams and follows that belong to the journey
 * test users, i.e. accounts with a 97xxxxxxxx phone (the FE fresh() users). Nothing else is touched: demo logins, seed data and
 * anything made by hand (e.g. sessions on 9000000001) survive. Then it replays ratings and clears leaderboard snapshots.
 * `--session="Name"` adds one exact-named session (and its matches). `--dry` lists exactly what would be deleted and changes nothing.
 */
async function main() {
  const dry = process.argv.includes('--dry');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const sequelize = app.get(Sequelize);
  try {
    const T = new Set(
      (await User.findAll({ attributes: ['id'], where: { phone_e164: { [Op.like]: `${'+9197'}%` } } })).map(
        (u) => u.id,
      ),
    );
    const only = process.argv.find((a) => a.startsWith('--session='))?.slice('--session='.length); // also delete this one named session (exact name) and its matches
    const sessionRows = (await PlaySession.findAll()).filter(
      (s) => T.has(s.creator_id) || (only !== undefined && s.name === only),
    );
    const compRows = (await Competition.findAll()).filter((c) => T.has(c.organiser_user_id));
    const sessions = sessionRows.map((s) => s.id);
    const comps = compRows.map((c) => c.id);
    const SS = new Set(sessions);
    const CC = new Set(comps);
    const all = await Match.findAll({
      include: [
        {
          model: MatchSidePlayer,
          as: 'match_side_players',
          separate: true,
          include: [{ model: Player, as: 'players', attributes: ['owner_user_id'] }],
        },
      ],
    });
    const matchRows = all.filter(
      (m) =>
        T.has(m.created_by_user_id) ||
        (m.scorer_user_id && T.has(m.scorer_user_id)) ||
        (m.pending_scorer_user_id && T.has(m.pending_scorer_user_id)) ||
        m.match_side_players.some((x) => x.players && T.has(x.players.owner_user_id)) ||
        (m.session_id && SS.has(m.session_id)) ||
        (m.competition_id && CC.has(m.competition_id)),
    );
    const matches = matchRows.map((m) => m.id);
    const followRows = (await Follow.findAll()).filter(
      (f) =>
        T.has(f.user_id) ||
        (f.target_type === 'USER' && T.has(f.target_id)) ||
        (f.target_type === 'SESSION' && SS.has(f.target_id)) ||
        (f.target_type === 'TOURNAMENT' && CC.has(f.target_id)),
    );
    const follows = followRows.map((f) => f.id);
    const teamRows = (await Team.findAll()).filter((t) => T.has(t.owner_user_id)); // saved volleyball teams (members go with them)
    const teams = teamRows.map((t) => t.id);
    console.log(
      `journey test users (97xxxxxxxx): ${T.size}; ${dry ? 'would delete' : 'deleting'}: ${matches.length} matches, ${sessions.length} sessions, ${comps.length} tournaments, ${teams.length} saved teams, ${follows.length} follows`,
    );
    if (dry) {
      for (const s of sessionRows) console.log(`  session "${s.name}" ${s.id}`);
      for (const c of compRows) console.log(`  tournament "${c.name}" ${c.id}`);
      for (const t of teamRows) console.log(`  team "${t.name}" ${t.id}`);
      for (const m of matchRows)
        console.log(
          `  match ${m.id} ${m.status} ${m.kind}${m.session_id ? ' (session)' : ''}${m.competition_id ? ' (tournament)' : ''}`,
        );
      const keep = await PlaySession.findAll({ attributes: ['name'], where: { id: { [Op.notIn]: sessions } } });
      console.log(`  kept sessions: ${keep.map((s) => s.name).join(', ') || '-'}`);
      return;
    }

    // generic delete: remove dependent rows first, following foreign keys (single-column keys)
    const del = async (table: string, ids: string[], seen: string[] = []): Promise<void> => {
      if (!ids.length) return;
      const fks = await sequelize.query<{ child: string; col: string }>(
        `SELECT c.conrelid::regclass::text AS child, a.attname AS col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
         WHERE c.contype = 'f' AND c.confrelid = $1::regclass AND array_length(c.conkey, 1) = 1`,
        { bind: [table], type: QueryTypes.SELECT },
      );
      for (const { child, col } of fks) {
        if (child === table) {
          await sequelize.query(`UPDATE ${child} SET ${col} = NULL WHERE ${col} = ANY($1::uuid[])`, { bind: [ids] });
          continue;
        }
        if (seen.includes(child)) continue;
        const hasId =
          (
            await sequelize.query<object>(
              `SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = 'id' AND table_schema = 'public'`,
              { bind: [child.replace(/"/g, '')], type: QueryTypes.SELECT },
            )
          ).length > 0;
        if (hasId) {
          const rows = await sequelize.query<{ id: string }>(
            `SELECT id::text AS id FROM ${child} WHERE ${col} = ANY($1::uuid[])`,
            { bind: [ids], type: QueryTypes.SELECT },
          );
          await del(
            child,
            rows.map((r) => r.id),
            [...seen, table],
          );
        } else await sequelize.query(`DELETE FROM ${child} WHERE ${col} = ANY($1::uuid[])`, { bind: [ids] });
      }
      await sequelize.query(`DELETE FROM ${table} WHERE id = ANY($1::uuid[])`, { bind: [ids] });
    };
    await del('follows', follows);
    await del('matches', matches);
    await del('play_sessions', sessions);
    await del('competitions', comps);
    // a journey team may sit on a match or entry that survives: detach it first, then drop the team and its members
    for (const tbl of ['match_sides', 'competition_entries'])
      await sequelize.query(`UPDATE ${tbl} SET team_id = NULL WHERE team_id = ANY($1::uuid[])`, { bind: [teams] });
    await del('teams', teams);
    const players = await app.get(SettleService).rebuildRatings();
    await ensureAwaitingConfirm(app, (m) => console.log(m));
    console.log(
      `ratings replayed from the remaining confirmed matches (${players} career rows); leaderboard snapshots cleared`,
    );
  } finally {
    await app.close();
  }
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
