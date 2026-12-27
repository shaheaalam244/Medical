import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const APP_DIR = path.resolve(import.meta.dirname, '..');
const LOGS_DIR = path.join(APP_DIR, 'logs');
const LOG_FILE = path.join(LOGS_DIR, 'dev-frontend.log');
const PORT = Number(process.env.PORT || 3200);
const READY_URL = `http://127.0.0.1:${PORT}/`;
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
  return Boolean(cmd && (cmd.includes(APP_DIR) || cmd.includes('next-server')));
}

async function waitForPortFree(port, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (getPortListeners(port).length === 0) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function waitForReady(timeoutMs = 35000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(READY_URL, { headers: { Connection: 'close' } });
      await res.text();
      if (res.ok) return true;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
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

const NOISE_PATTERNS = [
  /^▲\s*Next\.js/,
  /^-\s*(Local|Network|Environments|Experiments):/,
  /^·\s*optimizePackageImports/,
  /^✓\s*(Starting|Ready in|Compiled)/,
  /^○\s*Compiling/,
  /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\//,
];

function isNoisyNextLine(line) {
  const trimmed = line.replace(/\x1b\[[0-9;]*m/g, '').trim();
  if (!trimmed) return true;
  return NOISE_PATTERNS.some((re) => re.test(trimmed));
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

  const nextBin = path.join(APP_DIR, 'node_modules', '.bin', 'next');
  const child = spawn(nextBin, ['dev', '-H', '127.0.0.1', '-p', String(PORT)], {
    cwd: APP_DIR,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(PORT),
      WATCHPACK_POLLING: 'false',
      NEXT_TELEMETRY_DISABLED: '1',
      NODE_OPTIONS: process.env.NODE_OPTIONS || '--max-old-space-size=1536',
    },
    stdio: ['inherit', 'pipe', 'pipe'],
  });

  let readyPrinted = false;

  const forwardLine = (line, isErr) => {
    logStream.write(`${line}\n`);
    if (isNoisyNextLine(line)) return;
    if (isErr || /error|exception|failed|eaddrinuse|⨯|warn/i.test(line)) {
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
        console.error(`Frontend exited unexpectedly (code ${code ?? 1}). See ${LOG_FILE}`);
      }
      process.exit(code ?? 1);
    }
  });

  const ok = await waitForReady(35000);
  if (!ok) {
    console.error(`Frontend failed readiness check on http://localhost:${PORT}. See ${LOG_FILE}`);
    try { child.kill('SIGTERM'); } catch {}
    process.exit(1);
  }

  readyPrinted = true;
  console.log('✓ Frontend started successfully');
  console.log(`Local: http://localhost:${PORT}`);
}

(async () => {
  try {
    if (action === 'start') {
      await startForeground();
    } else if (action === 'stop') {
      await stopListeners();
      console.log(`✓ Stopped frontend on port ${PORT}`);
    } else if (action === 'status') {
      const pids = getPortListeners(PORT);
      console.log(pids.length > 0 ? `✓ Frontend running (PIDs: ${pids.join(', ')})` : 'Frontend not running');
    } else {
      console.error(`Unknown action: ${action}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
})();
