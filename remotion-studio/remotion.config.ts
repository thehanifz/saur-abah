import { Config } from '@remotion/cli/config';

const envConcurrency = Number(process.env.REMOTION_CONCURRENCY);
const concurrency = Number.isFinite(envConcurrency) && envConcurrency >= 1 ? Math.floor(envConcurrency) : 2;

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setConcurrency(concurrency);
Config.setChromiumOpenGlRenderer('swangle');
