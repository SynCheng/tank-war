import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const workerDir = path.join(rootDir, 'worker');
const cfBin = path.join(rootDir, 'node_modules', 'cf', 'bin', 'cf');

const existingNodeOpts = process.env.NODE_OPTIONS || '';
const nodeOptions = existingNodeOpts.includes('--dns-result-order=')
  ? existingNodeOpts
  : `${existingNodeOpts} --dns-result-order=ipv4first`.trim();

const result = spawnSync(process.execPath, [cfBin, 'deploy', '--prebuilt'], {
  cwd: workerDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_OPTIONS: nodeOptions,
  },
});

process.exit(result.status ?? 1);
