import { mergeConfig } from "vitest/config";
import base from "./vitest.config.mts";

// Real providers, real money (fractions of a cent). Run: npm run test:live
const config = mergeConfig(base, {});
config.test = { ...config.test, include: ["tests/live/**/*.live.ts"], setupFiles: [], testTimeout: 90_000 };
export default config;
