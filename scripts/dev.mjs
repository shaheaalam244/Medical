import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

const BACKEND_PORT = 5200;
const FRONTEND_PORT = 3200;
const action = process.argv[2] || 'start';

function getPortListeners(port) {
  try {
    const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    });
    return out
      .split(/\s+/)
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);
  } catch {
    return [];
  }
}

function getProcessCommand(pid) {
  try {
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim();
  } catch {
    return '';
  }
}

function isProjectProcess(pid) {
  const cmd = getProcessCommand(pid);
  return Boolean(
    cmd &&
      (cmd.includes(ROOT_DIR) ||
        cmd.includes('src/server.ts') ||
        cmd.includes('next-server'))
  );
}

async function waitForPortFree(port, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (getPortListeners(port).length === 0) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function stopAll() {
  for (const port of [FRONTEND_PORT, BACKEND_PORT]) {
    const pids = getPortListeners(port);
    for (const pid of pids) {
      if (!isProjectProcess(pid)) {
        throw new Error(`Port ${port} is occupied by an unrelated process (PID ${pid}).`);
      }
    }
    for (const pid of pids) {
      try { process.kill(pid, 'SIGTERM'); } catch {}
    }
    await waitForPortFree(port, 5000);
  }
  console.log('✓ Stopped frontend and backend servers');
}

async function startForegroundAll() {
  await stopAll();

  const beChild = spawn('node', [path.join(BACKEND_DIR, 'scripts', 'dev-ctl.mjs'), 'start'], {
    cwd: BACKEND_DIR,
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  beChild.stdout.on('data', (d) => process.stdout.write(d));
  beChild.stderr.on('data', (d) => process.stderr.write(d));

  // Wait for backend readiness before starting frontend
  const startBe = Date.now();
  let beReady = false;
  while (Date.now() - startBe < 30000) {
    try {
      const res = await fetch(`http://127.0.0.1:${BACKEND_PORT}/api/v1/ready`, {
        headers: { Connection: 'close' },
      });
      await res.text();
      if (res.ok) {
        beReady = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }

  if (!beReady) {
    try { beChild.kill('SIGTERM'); } catch {}
    throw new Error(`Backend failed readiness check on http://localhost:${BACKEND_PORT}`);
  }

  const feChild = spawn('node', [path.join(FRONTEND_DIR, 'scripts', 'dev-ctl.mjs'), 'start'], {
    cwd: FRONTEND_DIR,
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  feChild.stdout.on('data', (d) => process.stdout.write(d));
  feChild.stderr.on('data', (d) => process.stderr.write(d));

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    try { feChild.kill(signal); } catch {}
    try { beChild.kill(signal); } catch {}
    await Promise.all([waitForPortFree(FRONTEND_PORT, 5000), waitForPortFree(BACKEND_PORT, 5000)]);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  beChild.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`Backend exited unexpectedly (code ${code ?? 1}).`);
      void shutdown('SIGTERM');
    }
  });
  feChild.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`Frontend exited unexpectedly (code ${code ?? 1}).`);
      void shutdown('SIGTERM');
    }
  });
}

async function printStatus() {
  const nextPkg = JSON.parse(
    fs.readFileSync(path.join(FRONTEND_DIR, 'node_modules', 'next', 'package.json'), 'utf8')
  );
  console.log(
    JSON.stringify(
      {
        nodeVersion: process.version,
        nextVersion: nextPkg.version,
        backend: { port: BACKEND_PORT, listeners: getPortListeners(BACKEND_PORT) },
        frontend: { port: FRONTEND_PORT, listeners: getPortListeners(FRONTEND_PORT) },
      },
      null,
      2
    )
  );
}

async function cleanArtifacts() {
  await stopAll();
  const targets = [
    path.join(FRONTEND_DIR, '.next-dev'),
    path.join(FRONTEND_DIR, '.next'),
    path.join(FRONTEND_DIR, 'tsconfig.tsbuildinfo'),
    path.join(BACKEND_DIR, 'dist'),
    path.join(BACKEND_DIR, 'tsconfig.tsbuildinfo'),
  ];
  for (const t of targets) {
    fs.rmSync(t, { recursive: true, force: true });
  }
  console.log('✓ Cleaned generated dev/build artifacts');
}

(async () => {
  try {
    if (action === 'start') {
      await startForegroundAll();
    } else if (action === 'stop') {
      await stopAll();
    } else if (action === 'status') {
      await printStatus();
    } else if (action === 'clean') {
      await cleanArtifacts();
    } else {
      console.error(`Unknown action: ${action}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
})();
