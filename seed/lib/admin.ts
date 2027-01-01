import { newId } from '../../src/common/ids';
import { User, UserRole } from '../../src/models';

export const ADMIN_PHONE = '9000000009';

/** Idempotent: ensures the demo PLATFORM_ADMIN login (AGENTS-BE §8, OTP 123456 in mock mode) exists. */
export async function seedAdmin() {
  const phone = `+91${ADMIN_PHONE}`;
  await User.bulkCreate(
    [
      {
        id: newId(),
        phone_e164: phone,
        name: 'WhistleUp Admin',
        last_active_role: 'PLATFORM_ADMIN',
        deleted_at: null,
        is_suspended: false,
      },
    ],
    { updateOnDuplicate: ['deleted_at', 'is_suspended', 'name'], conflictAttributes: ['phone_e164'] },
  );
  const user = await User.findOne({ where: { phone_e164: phone }, rejectOnEmpty: true });
  await UserRole.bulkCreate([{ user_id: user.id, role: 'PLATFORM_ADMIN' }], { ignoreDuplicates: true });
  if (!user.last_active_role) await User.update({ last_active_role: 'PLATFORM_ADMIN' }, { where: { id: user.id } });
  return user.id;
}
