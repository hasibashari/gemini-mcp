import { config } from './config/index.js';
import { createApp } from './server/app.js';

const { app, sessionManager, mcpResourceUrl } = createApp(config);

const server = app.listen(config.port, config.host, () => {
  console.log(`gemini-mcp v${config.version} listening on http://${config.host}:${config.port}`);
  console.log(`Public URL: ${config.publicUrl}`);
  console.log(`MCP endpoint: ${mcpResourceUrl.toString()}`);
  console.log(`Workspace root: ${config.workspaceRoot}`);
  if (!config.authToken) {
    console.warn(
      'WARNING: MCP_AUTH_TOKEN is not set! OAuth consent page will not require a password.',
    );
  }
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`Received ${signal}, shutting down gracefully...`);
  await sessionManager.closeAll();
  server.close(err => {
    if (err) {
      console.error('Error closing HTTP server:', err);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
