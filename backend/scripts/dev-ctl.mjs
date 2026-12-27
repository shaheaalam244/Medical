import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const APP_DIR = path.resolve(import.meta.dirname, '..');
const LOGS_DIR = path.join(APP_DIR, 'logs');
const LOG_FILE = path.join(LOGS_DIR, 'dev-backend.log');
const PORT = Number(process.env.PORT || 5200);
const READY_URL = `http://127.0.0.1:${PORT}/api/v1/ready`;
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
  return Boolean(cmd && (cmd.includes(APP_DIR) || cmd.includes('src/server.ts')));
}

async function waitForPortFree(port, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (getPortListeners(port).length === 0) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function waitForReady(timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(READY_URL, { headers: { Connection: 'close' } });
      await res.text();
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

async function stopListeners() {
  const pids = getPortListeners(PORT);
  for (const pid of pids) {
    if (!isProjectProcess(pid)) {
      throw new Error(`Port ${PORT} is in use by an unrelated process (PID ${pid}).`);
    }
  }
  for (const pid of pids) {
    try { process.kill(pid, 'SIGTERM'); } catch {}
  }
  const freed = await waitForPortFree(PORT, 5000);
  if (!freed) {
    for (const pid of getPortListeners(PORT)) {
      if (isProjectProcess(pid)) {
        try { process.kill(pid, 'SIGKILL'); } catch {}
      }
    }
    await waitForPortFree(PORT, 2000);
  }
}

async function startForeground() {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
  try {
    const st = fs.statSync(LOG_FILE);
    if (st.size > 2 * 1024 * 1024) {
      fs.renameSync(LOG_FILE, `${LOG_FILE}.1`);
    }
  } catch {}
  const logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });

  await stopListeners();

  const nodemonBin = path.join(APP_DIR, 'node_modules', '.bin', 'nodemon');
  const child = spawn(nodemonBin, ['--config', 'nodemon.json'], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=768',
    },
    stdio: ['inherit', 'pipe', 'pipe'],
  });

  let readyPrinted = false;

  const forwardLine = (line, isErr) => {
    logStream.write(`${line}\n`);
    const trimmed = line.trim();
    if (!trimmed) return;
    if (
      trimmed.startsWith('[nodemon]') ||
      trimmed.startsWith('Connected to MongoDB') ||
      trimmed.startsWith('Backend listening at')
    ) {
      return;
    }
    if (isErr || /error|exception|failed|eaddrinuse|warn/i.test(trimmed)) {
      process.stderr.write(`${line}\n`);
    }
  };

  let outBuf = '';
  child.stdout.on('data', (chunk) => {
    outBuf += chunk.toString();
    const lines = outBuf.split(/\r?\n/);
    outBuf = lines.pop() || '';
    for (const line of lines) forwardLine(line, false);
  });

  let errBuf = '';
  child.stderr.on('data', (chunk) => {
    errBuf += chunk.toString();
    const lines = errBuf.split(/\r?\n/);
    errBuf = lines.pop() || '';
    for (const line of lines) forwardLine(line, true);
  });

  let shuttingDown = false;
  const cleanupAndExit = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    try { child.kill(signal); } catch {}
    await waitForPortFree(PORT, 5000);
    logStream.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void cleanupAndExit('SIGINT'));
  process.on('SIGTERM', () => void cleanupAndExit('SIGTERM'));

  child.on('exit', (code) => {
    logStream.end();
    if (!shuttingDown) {
      if (!readyPrinted) {
        console.error(`Backend exited unexpectedly (code ${code ?? 1}). See ${LOG_FILE}`);
      }
      process.exit(code ?? 1);
    }
  });

  const ok = await waitForReady(30000);
  if (!ok) {
    console.error(`Backend failed readiness check on http://localhost:${PORT}. See ${LOG_FILE}`);
    try { child.kill('SIGTERM'); } catch {}
    process.exit(1);
  }

  readyPrinted = true;
  console.log('✓ Database connected');
  console.log('✓ Backend started successfully');
  console.log(`Local: http://localhost:${PORT}`);
}

(async () => {
  try {
    if (action === 'start') {
      await startForeground();
    } else if (action === 'stop') {
      await stopListeners();
      console.log(`✓ Stopped backend on port ${PORT}`);
    } else if (action === 'status') {
      const pids = getPortListeners(PORT);
      console.log(pids.length > 0 ? `✓ Backend running (PIDs: ${pids.join(', ')})` : 'Backend not running');
    } else {
      console.error(`Unknown action: ${action}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
})();
