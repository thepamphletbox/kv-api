import { Injectable } from '@nestjs/common';
import { randomInt } from 'crypto';
import { AppError } from '../../common/problem';
import { GupshupClient } from '../sms/gupshup';
import { OtpSender } from './otp.sender';

/** Must match the DLT-registered OTP template; `{code}` is replaced. Override with OTP_SMS_TEMPLATE. */
export const DEFAULT_OTP_TEMPLATE =
  '{code} is your Whistle-Up verification code. It expires in 5 minutes. Do not share it.';

/** Live OTP over Gupshup SMS. A failed send is a 503 for the caller: without the code they cannot log in. */
@Injectable()
export class LiveOtpSender implements OtpSender {
  constructor(private readonly client = new GupshupClient()) {}

  generate() {
    return String(randomInt(0, 1_000_000)).padStart(6, '0');
  }

  async send(phoneE164: string, code: string): Promise<void> {
    const text = (process.env.OTP_SMS_TEMPLATE || DEFAULT_OTP_TEMPLATE).replace('{code}', code);
    try {
      await this.client.send(phoneE164, text);
    } catch {
      throw new AppError('INTERNAL', 'Could not send the OTP right now. Try again in a minute.', 503);
    }
  }
}
