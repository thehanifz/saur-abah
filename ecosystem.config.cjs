const path = require('node:path');

const ROOT_DIR = __dirname;
const STUDIO_WEB_DIR = path.join(ROOT_DIR, 'studio-web');
const LOGS_DIR = path.join(ROOT_DIR, 'logs');

module.exports = {
  apps: [
    {
      name: 'saur-abah-studio',
      cwd: STUDIO_WEB_DIR,
      script: path.join(STUDIO_WEB_DIR, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
      args: 'server/index.ts',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      time: true,
      out_file: path.join(LOGS_DIR, 'pm2-studio-out.log'),
      error_file: path.join(LOGS_DIR, 'pm2-studio-error.log'),
      env: {
        NODE_ENV: 'production',
        NODE_OPTIONS: '--max-old-space-size=3072',
      },
    },
  ],
};
