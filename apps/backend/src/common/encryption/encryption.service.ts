import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { decrypt, encrypt, parseEncryptionKey } from './encryption.js';

@Injectable()
export class EncryptionService {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    this.key = parseEncryptionKey(config.get<string>('ENCRYPTION_KEY'));
  }

  encrypt(plaintext: string): string {
    return encrypt(plaintext, this.key);
  }

  decrypt(ciphertext: string): string {
    return decrypt(ciphertext, this.key);
  }
}
