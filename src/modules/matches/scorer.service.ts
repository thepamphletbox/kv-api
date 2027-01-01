import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { InjectModel } from '@nestjs/sequelize';
import { QueryTypes, Transaction, literal } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { parse } from '../../common/validation';
import { NotificationsService } from '../notifications/notifications.service';
import { MatchViewService } from './match-view.service';
import { Match, RallyAuditLog, SessionMember, User } from '../../models';

const nominateSchema = z.object({ userId: z.string().uuid() });

/** Scorer nomination (PUT /matches/{id}/scorer) and mid-match handover (P2 section 12). The nominee must accept. */
@Injectable()
export class ScorerService {
  constructor(
    @InjectModel(Match) private readonly matchModel: typeof Match,
    @InjectModel(RallyAuditLog) private readonly rallyAuditLogModel: typeof RallyAuditLog,
    @InjectModel(SessionMember) private readonly sessionMemberModel: typeof SessionMember,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly sequelize: Sequelize,
    private readonly clock: Clock,
    private readonly view: MatchViewService,
    private readonly notifications: NotificationsService,
  ) {}

  private notify(userId: string, event: string, title: string, body: string, matchId: string, key: string) {
    return this.notifications
      .notify({
        userId,
        event,
        title,
        body,
        deepLink: `whistleup://matches/${matchId}`,
        dedupeKey: `${event}:${matchId}:${key}`,
      })
      .catch(() => undefined);
  }
  private async lock(tx: Transaction, id: string) {
    await this.sequelize.query('SELECT id FROM matches WHERE id = $1::uuid FOR UPDATE', {
      bind: [id],
      type: QueryTypes.SELECT,
      transaction: tx,
    });
  }

  /** not playing, an active account, and for a session match an accepted member */
  private async assertEligible(db: Transaction, m: any, userId: string) {
    const u = await this.userModel.findOne({
      where: { id: userId, deleted_at: null, is_suspended: false },
      transaction: db,
    });
    if (!u) throw new AppError('NOT_FOUND', 'User not found', 404);
    if (this.view.isParticipant(m, userId))
      throw new AppError('VALIDATION_FAILED', 'A player in the match cannot be its scorer', 422, [
        { field: 'userId', message: 'plays in this match' },
      ]);
    if (
      m.session_id &&
      !(await this.sessionMemberModel.count({
        where: { session_id: m.session_id, user_id: userId, status: 'ACCEPTED' },
        transaction: db,
      }))
    )
      throw new AppError('VALIDATION_FAILED', 'The scorer must be an accepted member of the session', 422, [
        { field: 'userId', message: 'not a session member' },
      ]);
  }

  async nominate(user: AuthUser, id: string, raw: unknown, handover = false) {
    const b = parse(nominateSchema, raw);
    await this.sequelize.transaction(async (tx) => {
      await this.lock(tx, id);
      const m = await this.view.load(id, tx);
      if (!(this.view.canScore(m, user.id) || m.created_by_user_id === user.id))
        throw new AppError('FORBIDDEN', 'Only the scorer or the organiser can nominate a scorer', 403);
      if (handover ? m.status !== 'LIVE' : !['SCHEDULED', 'LIVE'].includes(m.status))
        throw new AppError(
          'CONFLICT',
          handover ? 'A handover needs a live match' : 'The match is already submitted',
          409,
        );
      if (m.scorer_user_id === b.userId) throw new AppError('CONFLICT', 'That user is already the scorer', 409);
      await this.assertEligible(tx, m, b.userId);
      await this.matchModel.update(
        { pending_scorer_user_id: b.userId, pending_scorer_by: user.id },
        { where: { id }, transaction: tx },
      );
    });
    await this.notify(
      b.userId,
      'MATCH_SCORER_ASSIGNED',
      handover ? 'Take over scoring' : 'You are nominated as scorer',
      handover ? 'A live match needs you to continue scoring. Accept to take over.' : 'Accept to score a match.',
      id,
      `nom-${Date.now()}`,
    );
    const m = await this.view.load(id);
    return this.view.dto(m, user.id, user.roles);
  }

  async accept(user: AuthUser, id: string) {
    await this.sequelize.transaction(async (tx) => {
      await this.lock(tx, id);
      const m = await this.view.load(id, tx);
      if (m.pending_scorer_user_id !== user.id) throw new AppError('NOT_FOUND', 'No scorer nomination for you', 404);
      if (!['SCHEDULED', 'LIVE'].includes(m.status))
        throw new AppError('CONFLICT', 'The match is no longer open for scoring', 409);
      await this.assertEligible(tx, m, user.id);
      const now = this.clock.now();
      if (m.status === 'LIVE') {
        const live = await this.view.liveDto(m, tx);
        await this.rallyAuditLogModel.create(
          {
            id: newId(),
            rally_id: null,
            match_id: id,
            action: 'HANDOVER',
            actor_id: m.pending_scorer_by ?? user.id,
            at: now,
            before: { scorerUserId: m.scorer_user_id },
            after: {
              scorerUserId: user.id,
              score: {
                gameNo: live.gameNo,
                side1: live.score.side1,
                side2: live.score.side2,
                gamesSide1: live.gamesWon.side1,
                gamesSide2: live.gamesWon.side2,
              },
            },
          },
          { transaction: tx },
        );
      }
      await this.matchModel.update(
        {
          scorer_user_id: user.id,
          pending_scorer_user_id: null,
          pending_scorer_by: null,
          updated_at: now,
          rally_version: literal(`rally_version + ${m.status === 'LIVE' ? 1 : 0}`),
        },
        { where: { id }, transaction: tx },
      );
    });
    return this.view.dto(await this.view.load(id), user.id, user.roles);
  }

  async decline(user: AuthUser, id: string) {
    const m0 = await this.view.load(id);
    if (m0.pending_scorer_user_id !== user.id) throw new AppError('NOT_FOUND', 'No scorer nomination for you', 404);
    await this.matchModel.update({ pending_scorer_user_id: null, pending_scorer_by: null }, { where: { id } });
    if (m0.pending_scorer_by)
      await this.notify(
        m0.pending_scorer_by,
        'MATCH_INVITE_DECLINED',
        'Scorer declined',
        'The nominated scorer declined.',
        id,
        `scdec-${Date.now()}`,
      );
    return this.view.dto(await this.view.load(id), user.id, user.roles);
  }
}
