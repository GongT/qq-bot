import { execa } from 'execa';
import { resolve } from 'node:path';
import { loadEnv } from '../../../build/shared.config.ts';

loadEnv();

const outFile = resolve(import.meta.dirname, '../src/workers-types.d.ts');
await execa({
	stdin: 'ignore',
	stdout: 'inherit',
	stderr: 'inherit',
})`cf workers types --include-runtime --output ${outFile}`;
