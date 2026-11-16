import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

@Injectable()
export class GooglePlayTokenEncryptionService {
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;

  constructor(private readonly configService: ConfigService) {
    const encodedKey = this.configService.get<string>(
      'GOOGLE_PLAY_TOKEN_ENCRYPTION_KEY',
    );

    if (!encodedKey) {
      throw new InternalServerErrorException(
        'Google Play token encryption key is not configured.',
      );
    }

    const key = Buffer.from(encodedKey, 'base64');

    if (key.length !== 32) {
      throw new InternalServerErrorException(
        'Google Play token encryption key must decode to exactly 32 bytes.',
      );
    }

    this.key = key;
  }

  encrypt(plaintext: string): string {
    if (!plaintext) {
      throw new InternalServerErrorException(
        'Cannot encrypt an empty Google Play purchase token.',
      );
    }

    const iv = randomBytes(12);
    const cipher = createCipheriv(this.algorithm, this.key, iv);

    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    return [
      'v1',
      iv.toString('base64'),
      authTag.toString('base64'),
      encrypted.toString('base64'),
    ].join('.');
  }

  decrypt(payload: string): string {
    try {
      const [version, ivEncoded, tagEncoded, encryptedEncoded] =
        payload.split('.');

      if (
        version !== 'v1' ||
        !ivEncoded ||
        !tagEncoded ||
        !encryptedEncoded
      ) {
        throw new Error('Invalid encrypted token format.');
      }

      const iv = Buffer.from(ivEncoded, 'base64');
      const authTag = Buffer.from(tagEncoded, 'base64');
      const encrypted = Buffer.from(encryptedEncoded, 'base64');

      if (iv.length !== 12 || authTag.length !== 16) {
        throw new Error('Invalid encrypted token components.');
      }

      const decipher = createDecipheriv(this.algorithm, this.key, iv);
      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    } catch {
      throw new InternalServerErrorException(
        'Unable to decrypt the stored Google Play purchase token.',
      );
    }
  }
}
