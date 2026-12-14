import fs from 'node:fs';
import path from 'node:path';
import type { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js';

export interface TokenRecord {
  clientId: string;
  scopes: string[];
  resource?: URL;
  expiresAt: number;
  refreshToken: string;
}

export interface RefreshTokenRecord {
  clientId: string;
  scopes: string[];
  resource?: URL;
}

interface SerializedTokenRecord {
  clientId: string;
  scopes: string[];
  resource?: string;
  expiresAt: number;
  refreshToken: string;
}

interface SerializedRefreshRecord {
  clientId: string;
  scopes: string[];
  resource?: string;
}

interface PersistedOAuthState {
  clients: Record<string, OAuthClientInformationFull>;
  accessTokens: Record<string, SerializedTokenRecord>;
  refreshTokens: Record<string, SerializedRefreshRecord>;
}

export interface OAuthStateMaps {
  clients: Map<string, OAuthClientInformationFull>;
  accessTokens: Map<string, TokenRecord>;
  refreshTokens: Map<string, RefreshTokenRecord>;
}

export const DEFAULT_OAUTH_STATE_PATH = path.resolve(process.cwd(), '.data', 'oauth-state.json');

/**
 * Atomic JSON file store for OAuth 2.1 clients, access tokens, and refresh tokens.
 */
export class OAuthStateStore {
  constructor(private readonly storagePath: string = DEFAULT_OAUTH_STATE_PATH) {}

  load(maps: OAuthStateMaps): void {
    if (!fs.existsSync(this.storagePath)) return;

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedOAuthState>;
      const nowSec = Math.floor(Date.now() / 1000);

      for (const [clientId, client] of Object.entries(parsed.clients ?? {})) {
        maps.clients.set(clientId, client);
      }

      for (const [token, record] of Object.entries(parsed.accessTokens ?? {})) {
        if (record.expiresAt < nowSec) continue;
        maps.accessTokens.set(token, {
          clientId: record.clientId,
          scopes: record.scopes,
          resource: record.resource ? new URL(record.resource) : undefined,
          expiresAt: record.expiresAt,
          refreshToken: record.refreshToken,
        });
      }

      for (const [token, record] of Object.entries(parsed.refreshTokens ?? {})) {
        maps.refreshTokens.set(token, {
          clientId: record.clientId,
          scopes: record.scopes,
          resource: record.resource ? new URL(record.resource) : undefined,
        });
      }
    } catch (error) {
      console.warn(`Failed to load OAuth state from ${this.storagePath}:`, error);
    }
  }

  save(maps: OAuthStateMaps): void {
    const dir = path.dirname(this.storagePath);
    fs.mkdirSync(dir, { recursive: true });

    const state: PersistedOAuthState = {
      clients: Object.fromEntries(maps.clients.entries()),
      accessTokens: Object.fromEntries(
        Array.from(maps.accessTokens.entries()).map(([token, record]) => [
          token,
          {
            clientId: record.clientId,
            scopes: record.scopes,
            resource: record.resource?.toString(),
            expiresAt: record.expiresAt,
            refreshToken: record.refreshToken,
          },
        ]),
      ),
      refreshTokens: Object.fromEntries(
        Array.from(maps.refreshTokens.entries()).map(([token, record]) => [
          token,
          {
            clientId: record.clientId,
            scopes: record.scopes,
            resource: record.resource?.toString(),
          },
        ]),
      ),
    };

    const tempPath = `${this.storagePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, this.storagePath);
  }
}
