import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(currentDir, '..');
const tscBin = path.resolve(apiRoot, '..', '..', 'node_modules', 'typescript', 'bin', 'tsc');

const initialBuild = spawn(process.execPath, [tscBin, '-p', 'tsconfig.build.json'], {
  cwd: apiRoot,
  stdio: 'inherit',
});

initialBuild.on('exit', (code) => {
  if (code !== 0) {
    process.exit(code ?? 1);
  }

  const tscWatch = spawn(
    process.execPath,
    [tscBin, '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput'],
    {
      cwd: apiRoot,
      stdio: 'inherit',
    },
  );

  const server = spawn(process.execPath, ['--watch', 'dist/main.js'], {
    cwd: apiRoot,
    stdio: 'inherit',
  });

  const shutdown = () => {
    tscWatch.kill();
    server.kill();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
});
