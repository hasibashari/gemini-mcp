import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

function readPackageVersion(): string {
  try {
    const pkgUrl = new URL('../../package.json', import.meta.url);
    const raw = fs.readFileSync(pkgUrl, 'utf8');
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version ?? '2.0.0';
  } catch {
    return '2.0.0';
  }
}

export const APP_VERSION = readPackageVersion();

/**
 * Loads key=value pairs from a local .env file without overriding existing env vars.
 */
export function loadDotEnv(envPath: string): void {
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

const envSchema = z.object({
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  PUBLIC_URL: z.string().trim().url().optional(),
  WORKSPACE_ROOT: z.string().trim().min(1).optional(),
  MCP_AUTH_TOKEN: z.string().trim().optional(),
  COMMAND_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(30_000),
  CORS_ORIGIN: z.string().trim().min(1).default('*'),
  SESSION_TTL_MS: z.coerce.number().int().min(60_000).default(30 * 60 * 1000),
});

export interface AppConfig {
  version: string;
  host: string;
  port: number;
  publicUrl: string;
  workspaceRoot: string;
  authToken: string | undefined;
  commandTimeoutMs: number;
  corsOrigin: string;
  sessionTtlMs: number;
}

/**
 * Parses and validates application configuration from environment variables.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const normalizedEnv: Record<string, string | undefined> = {};
  for (const [key, val] of Object.entries(env)) {
    normalizedEnv[key] = val === '' ? undefined : val;
  }

  const parsed = envSchema.parse(normalizedEnv);
  const publicUrl = (parsed.PUBLIC_URL || `http://${parsed.HOST}:${parsed.PORT}`).replace(
    /\/+$/,
    '',
  );

  return {
    version: APP_VERSION,
    host: parsed.HOST,
    port: parsed.PORT,
    publicUrl,
    workspaceRoot: path.resolve(parsed.WORKSPACE_ROOT || process.cwd()),
    authToken: parsed.MCP_AUTH_TOKEN || undefined,
    commandTimeoutMs: parsed.COMMAND_TIMEOUT_MS,
    corsOrigin: parsed.CORS_ORIGIN,
    sessionTtlMs: parsed.SESSION_TTL_MS,
  };
}

loadDotEnv(path.resolve(process.cwd(), '.env'));

export const config: AppConfig = loadConfig(process.env);
