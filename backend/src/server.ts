import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import { createApp } from './app.js';

async function main() {
  try {
    await connectDatabase(env.MONGODB_URI, {
      dbName: env.MONGODB_DB_NAME || undefined,
      retries: 3,
    });
    console.log(`Connected to MongoDB at ${env.MONGODB_URI.replace(/\/\/.*@/, '//***@')}`);
  } catch (err) {
    console.error('Failed to connect to MongoDB. Refusing to start without database:', err);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.PORT, env.HOST, () => {
    console.log(`Backend listening at http://${env.HOST}:${env.PORT}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[server] Port ${env.HOST}:${env.PORT} is already in use. Stop the existing listener before starting.`);
    } else {
      console.error('[server] HTTP server error:', err);
    }
    process.exit(1);
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  let activeRequests = 0;
  server.on('request', (_req, res) => {
    activeRequests++;
    let done = false;
    const dec = () => {
      if (!done) {
        done = true;
        activeRequests = Math.max(0, activeRequests - 1);
      }
    };
    res.once('finish', dec);
    res.once('close', dec);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] Received ${signal}, shutting down gracefully...`);

    const forceTimer = setTimeout(() => {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      process.exit(exitCode);
    }, 5000);
    forceTimer.unref();

    // Stop accepting new connections and close idle keep-alive sockets immediately
    const serverClosed = new Promise<void>((resolve) => {
      server.close(() => resolve());
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    });

    // Wait for in-flight HTTP/DB requests to settle (up to 3s) before disconnecting MongoDB
    const waitStart = Date.now();
    while (activeRequests > 0 && Date.now() - waitStart < 3000) {
      await new Promise((r) => setTimeout(r, 25));
    }

    await Promise.race([serverClosed, new Promise((r) => setTimeout(r, 1000))]);

    try {
      await disconnectDatabase();
    } catch (err) {
      console.error('[server] Error disconnecting MongoDB:', err);
    } finally {
      clearTimeout(forceTimer);
      process.exit(exitCode);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT', 0));
  process.on('SIGTERM', () => void shutdown('SIGTERM', 0));

  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled promise rejection:', reason);
  });

  process.on('uncaughtException', (err) => {
    console.error('[server] Uncaught exception:', err);
    void shutdown('uncaughtException', 1);
  });
}

main();
