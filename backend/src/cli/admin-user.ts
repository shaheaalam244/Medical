import readline from 'node:readline';
import { Writable } from 'node:stream';
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { AdminUser } from '../models/AdminUser.js';
import { Session } from '../models/Session.js';
import { hashPassword } from '../utils/security.js';

function promptVisible(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const mutableStdout = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });
    const rl = readline.createInterface({
      input: process.stdin,
      output: mutableStdout,
      terminal: true,
    });
    process.stdout.write(question);
    muted = true;
    rl.question('', (ans) => {
      muted = false;
      process.stdout.write('\n');
      rl.close();
      resolve(ans);
    });
  });
}

async function run() {
  const action = process.argv[2] || 'create';
  if (action !== 'create' && action !== 'reset') {
    console.error('Usage: npm run admin:create | npm run admin:reset');
    process.exit(1);
  }

  await connectDatabase(env.MONGODB_URI);

  try {
    const existing = await AdminUser.findOne({ singletonKey: 'SOLE_ADMIN' });
    if (action === 'create' && existing) {
      console.error(
        `Sole administrator "${existing.username}" already exists. Use "npm run admin:reset" to reset.`
      );
      process.exit(1);
    }

    const username =
      process.env.ADMIN_USERNAME ||
      (await promptVisible(`Admin username [${existing?.username || 'admin'}]: `)) ||
      existing?.username ||
      'admin';

    const displayName =
      process.env.ADMIN_DISPLAY_NAME ||
      (await promptVisible(`Display name [${existing?.displayName || 'Store Administrator'}]: `)) ||
      existing?.displayName ||
      'Store Administrator';

    let password = process.env.ADMIN_PASSWORD || '';
    if (!password) {
      password = await promptHidden('Enter password (min 10 chars, hidden): ');
      const confirm = await promptHidden('Confirm password (hidden): ');
      if (password !== confirm) {
        console.error('Passwords do not match.');
        process.exit(1);
      }
    }

    if (password.length < 10) {
      console.error('Password must be at least 10 characters.');
      process.exit(1);
    }

    const passwordHash = await hashPassword(password);

    if (existing) {
      existing.username = username.toLowerCase();
      existing.displayName = displayName;
      existing.passwordHash = passwordHash;
      existing.mustChangePassword = false;
      await existing.save();
      await Session.updateMany({ adminId: existing._id, revokedAt: null }, { revokedAt: new Date() });
      console.log(`Updated sole administrator "${existing.username}" and revoked active sessions.`);
    } else {
      const created = await AdminUser.create({
        singletonKey: 'SOLE_ADMIN',
        username: username.toLowerCase(),
        displayName,
        passwordHash,
        mustChangePassword: false,
      });
      console.log(`Created sole administrator "${created.username}".`);
    }
  } finally {
    await disconnectDatabase();
  }
}

run().catch((err) => {
  console.error('Admin CLI failed:', err);
  process.exit(1);
});
