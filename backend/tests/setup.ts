import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

const isolatedUploadsDir = path.join(os.tmpdir(), `sp-vitest-uploads-${process.pid}`);
fs.mkdirSync(path.join(isolatedUploadsDir, 'public'), { recursive: true });
fs.mkdirSync(path.join(isolatedUploadsDir, 'private'), { recursive: true });

process.env.NODE_ENV = 'test';
process.env.UPLOADS_DIR = isolatedUploadsDir;

afterAll(() => {
  try {
    fs.rmSync(isolatedUploadsDir, { recursive: true, force: true });
  } catch {
    // ignore temp cleanup failure
  }
});
