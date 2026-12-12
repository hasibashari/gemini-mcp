import fs from 'node:fs';
import path from 'node:path';

/**
 * Loads key=value pairs from a local .env file without overriding existing env vars.
 */
function loadDotEnv(envPath: string): void {
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv(path.resolve(process.cwd(), '.env'));

export interface AppConfig {
  host: string;
  port: number;
  publicUrl: string;
  workspaceRoot: string;
  authToken: string | undefined;
  commandTimeoutMs: number;
}

const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);
const parsedTimeout = Number.parseInt(process.env.COMMAND_TIMEOUT_MS ?? '30000', 10);
const host = process.env.HOST || '127.0.0.1';
const port = Number.isFinite(parsedPort) ? parsedPort : 3000;

export const config: AppConfig = {
  host,
  port,
  publicUrl: (process.env.PUBLIC_URL?.trim() || `http://${host}:${port}`).replace(/\/+$/, ''),
  workspaceRoot: path.resolve(process.env.WORKSPACE_ROOT || process.cwd()),
  authToken: process.env.MCP_AUTH_TOKEN?.trim() || undefined,
  commandTimeoutMs: Number.isFinite(parsedTimeout) ? parsedTimeout : 30000,
};
