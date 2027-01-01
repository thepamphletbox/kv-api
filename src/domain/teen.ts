import { ParentLink } from '../models';

/** D-203..D-208: 13-17 year olds have their own login under a parent link. TEEN_* is a state of `users.age_status`, not a role. */
export const TEEN_STATUSES = ['TEEN_PENDING', 'TEEN_ACTIVE', 'TEEN_SUSPENDED'] as const;
export const isTeen = (status: string | undefined | null) => !!status && status !== 'ADULT';
export const TEEN_MIN_AGE = 13;
export const CONSENT_TEXT_VERSION = '2026-12-teen-1';

/** The one verified parent of an active teen account, or null. */
export async function activeParentId(teenUserId: string): Promise<string | null> {
  const l = await ParentLink.findOne({
    attributes: ['parent_user_id'],
    where: { teen_user_id: teenUserId, status: 'ACTIVE' },
  });
  return l?.parent_user_id ?? null;
}
