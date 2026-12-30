import { createPrivateKey, createPublicKey, type KeyObject, sign as signBytes, verify as verifyBytes } from 'node:crypto';

// PKCS#8 头部，后接 32 字节 Ed25519 种子
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const HEX_SEED = /^[0-9a-f]{64}$/i;

/**
 * QQ 开放平台 Webhook 使用的 Ed25519 签名工具
 *
 * BotSecret 作为 32 字节种子，签名内容为 "时间戳 + 载荷" 的 UTF-8 字节
 */
export class QQBotSignature {
	public readonly publicKey: KeyObject;
	private readonly privateKey: KeyObject;

	constructor(seedHex: string) {
		if (!HEX_SEED.test(seedHex)) {
			throw new Error('QQ BotSecret 必须是 32 字节(64 位十六进制)字符串');
		}
		this.privateKey = createPrivateKey({
			key: Buffer.concat([PKCS8_ED25519_PREFIX, Buffer.from(seedHex, 'hex')]),
			format: 'der',
			type: 'pkcs8',
		});
		this.publicKey = createPublicKey(this.privateKey);
	}

	sign(timestamp: string, payload: string): string {
		return signBytes(null, Buffer.from(timestamp + payload, 'utf8'), this.privateKey).toString('hex');
	}

	verify(timestamp: string, payload: string, signatureHex: string): boolean {
		if (!signatureHex) return false;
		const signature = Buffer.from(signatureHex, 'hex');
		if (signature.length !== 64) return false;
		try {
			return verifyBytes(null, Buffer.from(timestamp + payload, 'utf8'), this.publicKey, signature);
		} catch {
			return false;
		}
	}
}
