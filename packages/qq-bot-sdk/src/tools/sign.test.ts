import { describe, expect, it } from 'vitest';
import { QQBotSignature } from './sign.js';

const SEED = '11'.repeat(32);

describe('QQBotSignature', () => {
	it('对 时间戳+载荷 签名并可验证', () => {
		const signer = new QQBotSignature(SEED);
		const signature = signer.sign('1720000000', '{"op":13}');
		expect(signature).toMatch(/^[0-9a-f]{128}$/);
		expect(signer.verify('1720000000', '{"op":13}', signature)).toBe(true);
		expect(signer.verify('1720000001', '{"op":13}', signature)).toBe(false);
		expect(signer.verify('1720000000', '{"op":0}', signature)).toBe(false);
	});

	it('拒绝非法签名', () => {
		const signer = new QQBotSignature(SEED);
		expect(signer.verify('1', 'a', '')).toBe(false);
		expect(signer.verify('1', 'a', 'not-hex')).toBe(false);
	});

	it('要求 32 字节十六进制种子', () => {
		expect(() => new QQBotSignature('abcd')).toThrow(/BotSecret/);
	});
});
