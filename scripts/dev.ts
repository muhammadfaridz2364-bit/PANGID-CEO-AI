export {};

/** Runs the Bun API server and Vite dev server together. */
const server = Bun.spawn(['bun', '--hot', 'server/index.ts'], {
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
  env: { ...process.env },
});

const vite = Bun.spawn(['bun', 'x', 'vite'], {
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
  env: { ...process.env },
});

const shutdown = () => {
  try {
    server.kill();
  } catch {
    /* ignore */
  }
  try {
    vite.kill();
  } catch {
    /* ignore */
  }
};

process.on('SIGINT', () => {
  shutdown();
  process.exit(0);
});
process.on('SIGTERM', () => {
  shutdown();
  process.exit(0);
});

await Promise.all([server.exited, vite.exited]);
process.exit(0);
