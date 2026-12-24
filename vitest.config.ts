import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['shared/src/**/*.test.ts', 'server/test/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 60_000 } });
