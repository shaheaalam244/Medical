import mongoose from 'mongoose';

let connectPromise: Promise<void> | null = null;
let disconnectPromise: Promise<void> | null = null;
let listenersRegistered = false;

export async function connectDatabase(
  uri: string,
  options?: { dbName?: string; retries?: number; retryDelayMs?: number }
): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  if (connectPromise) {
    return connectPromise;
  }

  mongoose.set('strictQuery', true);
  if (!listenersRegistered) {
    listenersRegistered = true;
    mongoose.connection.on('error', (err) => {
      console.error('[db] MongoDB connection error:', err);
    });
  }

  const maxRetries = options?.retries ?? 3;
  const retryDelayMs = options?.retryDelayMs ?? 1500;

  connectPromise = (async () => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await mongoose.connect(uri, {
          ...(options?.dbName ? { dbName: options.dbName } : {}),
          serverSelectionTimeoutMS: 8000,
          socketTimeoutMS: 45000,
          maxPoolSize: 20,
          minPoolSize: 2,
        });
        return;
      } catch (err) {
        lastError = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Unable to connect to MongoDB after retries');
  })();

  try {
    await connectPromise;
  } finally {
    connectPromise = null;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }
  if (disconnectPromise) {
    return disconnectPromise;
  }

  disconnectPromise = (async () => {
    if (connectPromise) {
      await connectPromise.catch(() => undefined);
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  })();

  try {
    await disconnectPromise;
  } finally {
    disconnectPromise = null;
  }
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}
