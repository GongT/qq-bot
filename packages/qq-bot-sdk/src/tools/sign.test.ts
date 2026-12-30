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

	it('按 QQ 文档示例字符串密钥生成签名', () => {
		const signer = new QQBotSignature('DG5g3B4j9X2KOErG');
		expect(signer.sign('1725442341', 'Arq0D5A61EgUu4OxUvOp')).toBe(
			'87befc99c42c651b3aac0278e71ada338433ae26fcb24307bdc5ad38c1adc2d01bcfcadc0842edac85e85205028a1132afe09280305f13aa6909ffc2d652c706',
		);
	});

	it('拒绝空 BotSecret', () => {
		expect(() => new QQBotSignature('')).toThrow(/BotSecret/);
	});
});
