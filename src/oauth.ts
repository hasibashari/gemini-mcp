import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Request, Response } from 'express';
import { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import { InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { AuthorizationParams, OAuthServerProvider } from '@modelcontextprotocol/sdk/server/auth/provider.js';
import { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import {
  OAuthClientInformationFull,
  OAuthTokenRevocationRequest,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { renderAuthorizePage, renderOAuthErrorPage } from './ui';

interface AuthCodeRecord {
  clientId: string;
  codeChallenge: string;
  redirectUri: string;
  scopes: string[];
  resource?: URL;
  expiresAt: number;
}

interface PendingAuthRequest {
  client: OAuthClientInformationFull;
  params: AuthorizationParams;
  expiresAt: number;
}

interface TokenRecord {
  clientId: string;
  scopes: string[];
  resource?: URL;
  expiresAt: number;
  refreshToken: string;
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

const ACCESS_TOKEN_TTL_SECONDS = 3600;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000;
const DEFAULT_OAUTH_STATE_PATH = path.resolve(process.cwd(), '.data', 'oauth-state.json');

/**
 * File-backed OAuth 2.1 server provider for MCP clients (supports Dynamic Client Registration + PKCE).
 */
export class GeminiMcpOAuthProvider implements OAuthServerProvider {
  private readonly clients = new Map<string, OAuthClientInformationFull>();
  private readonly pendingAuths = new Map<string, PendingAuthRequest>();
  private readonly authCodes = new Map<string, AuthCodeRecord>();
  private readonly accessTokens = new Map<string, TokenRecord>();
  private readonly refreshTokens = new Map<string, { clientId: string; scopes: string[]; resource?: URL }>();

  constructor(
    private readonly expectedSecret?: string,
    private readonly storagePath: string = DEFAULT_OAUTH_STATE_PATH,
    private readonly workspaceRoot: string = process.cwd()
  ) {
    this.loadState();
  }

  private loadState(): void {
    if (!fs.existsSync(this.storagePath)) return;

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedOAuthState>;
      const nowSec = Math.floor(Date.now() / 1000);

      for (const [clientId, client] of Object.entries(parsed.clients ?? {})) {
        this.clients.set(clientId, client);
      }

      for (const [token, record] of Object.entries(parsed.accessTokens ?? {})) {
        if (record.expiresAt < nowSec) continue;
        this.accessTokens.set(token, {
          clientId: record.clientId,
          scopes: record.scopes,
          resource: record.resource ? new URL(record.resource) : undefined,
          expiresAt: record.expiresAt,
          refreshToken: record.refreshToken,
        });
      }

      for (const [token, record] of Object.entries(parsed.refreshTokens ?? {})) {
        this.refreshTokens.set(token, {
          clientId: record.clientId,
          scopes: record.scopes,
          resource: record.resource ? new URL(record.resource) : undefined,
        });
      }
    } catch (error) {
      console.warn(`Failed to load OAuth state from ${this.storagePath}:`, error);
    }
  }

  private saveState(): void {
    const dir = path.dirname(this.storagePath);
    fs.mkdirSync(dir, { recursive: true });

    const state: PersistedOAuthState = {
      clients: Object.fromEntries(this.clients.entries()),
      accessTokens: Object.fromEntries(
        Array.from(this.accessTokens.entries()).map(([token, record]) => [
          token,
          {
            clientId: record.clientId,
            scopes: record.scopes,
            resource: record.resource?.toString(),
            expiresAt: record.expiresAt,
            refreshToken: record.refreshToken,
          },
        ])
      ),
      refreshTokens: Object.fromEntries(
        Array.from(this.refreshTokens.entries()).map(([token, record]) => [
          token,
          {
            clientId: record.clientId,
            scopes: record.scopes,
            resource: record.resource?.toString(),
          },
        ])
      ),
    };

    const tempPath = `${this.storagePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, this.storagePath);
  }

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: (clientId: string) => this.clients.get(clientId),
      registerClient: (client: Omit<OAuthClientInformationFull, 'client_id' | 'client_id_issued_at'>) => {
        const fullClient: OAuthClientInformationFull = {
          ...client,
          client_id: randomUUID(),
          client_id_issued_at: Math.floor(Date.now() / 1000),
        };
        this.clients.set(fullClient.client_id, fullClient);
        this.saveState();
        return fullClient;
      },
    };
  }

  async authorize(
    client: OAuthClientInformationFull,
    params: AuthorizationParams,
    res: Response
  ): Promise<void> {
    const requestId = randomUUID();
    this.pendingAuths.set(requestId, {
      client,
      params,
      expiresAt: Date.now() + PENDING_AUTH_TTL_MS,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderAuthorizePage({
        requestId,
        clientName: client.client_name || client.client_id,
        scopes: params.scopes ?? [],
        workspaceRoot: this.workspaceRoot,
        requiresSecret: Boolean(this.expectedSecret),
      })
    );
  }

  handleAuthorizeDecision = (req: Request, res: Response): void => {
    const { request_id: requestId, decision, secret } = req.body as {
      request_id?: string;
      decision?: string;
      secret?: string;
    };

    if (!requestId) {
      res.status(400).type('html').send(
        renderOAuthErrorPage({
          title: 'Missing authorization request',
          message: 'No request identifier was provided. Restart the OAuth login from your MCP client.',
        })
      );
      return;
    }

    const pending = this.pendingAuths.get(requestId);
    if (!pending || pending.expiresAt < Date.now()) {
      this.pendingAuths.delete(requestId);
      res.status(400).type('html').send(
        renderOAuthErrorPage({
          title: 'Authorization request expired',
          message: 'This login request has expired or was already used. Start a new connection from your MCP client.',
        })
      );
      return;
    }

    const redirectUrl = new URL(pending.params.redirectUri);

    if (decision !== 'approve') {
      this.pendingAuths.delete(requestId);
      redirectUrl.searchParams.set('error', 'access_denied');
      redirectUrl.searchParams.set('error_description', 'User denied access');
      if (pending.params.state) redirectUrl.searchParams.set('state', pending.params.state);
      res.redirect(redirectUrl.toString());
      return;
    }

    if (this.expectedSecret && secret !== this.expectedSecret) {
      res.status(403).type('html').send(
        renderAuthorizePage({
          requestId,
          clientName: pending.client.client_name || pending.client.client_id,
          scopes: pending.params.scopes ?? [],
          workspaceRoot: this.workspaceRoot,
          requiresSecret: true,
          errorMessage: 'Incorrect MCP_AUTH_TOKEN. Check your .env file and try again.',
        })
      );
      return;
    }

    this.pendingAuths.delete(requestId);

    const code = randomUUID();
    this.authCodes.set(code, {
      clientId: pending.client.client_id,
      codeChallenge: pending.params.codeChallenge,
      redirectUri: pending.params.redirectUri,
      scopes: pending.params.scopes ?? [],
      resource: pending.params.resource,
      expiresAt: Date.now() + AUTH_CODE_TTL_MS,
    });

    redirectUrl.searchParams.set('code', code);
    if (pending.params.state) {
      redirectUrl.searchParams.set('state', pending.params.state);
    }
    res.redirect(redirectUrl.toString());
  };

  async challengeForAuthorizationCode(
    client: OAuthClientInformationFull,
    authorizationCode: string
  ): Promise<string> {
    const record = this.authCodes.get(authorizationCode);
    if (!record || record.clientId !== client.client_id || record.expiresAt < Date.now()) {
      throw new Error('Invalid or expired authorization code');
    }
    return record.codeChallenge;
  }

  async exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    authorizationCode: string,
    _codeVerifier?: string,
    redirectUri?: string,
    resource?: URL
  ): Promise<OAuthTokens> {
    const record = this.authCodes.get(authorizationCode);
    if (!record || record.clientId !== client.client_id || record.expiresAt < Date.now()) {
      throw new Error('Invalid or expired authorization code');
    }

    if (redirectUri && record.redirectUri !== redirectUri) {
      throw new Error('redirect_uri mismatch');
    }

    this.authCodes.delete(authorizationCode);
    return this.issueTokens(client.client_id, record.scopes, resource ?? record.resource);
  }

  async exchangeRefreshToken(
    client: OAuthClientInformationFull,
    refreshToken: string,
    scopes?: string[],
    resource?: URL
  ): Promise<OAuthTokens> {
    const record = this.refreshTokens.get(refreshToken);
    if (!record || record.clientId !== client.client_id) {
      throw new Error('Invalid refresh token');
    }

    this.refreshTokens.delete(refreshToken);
    return this.issueTokens(client.client_id, scopes ?? record.scopes, resource ?? record.resource);
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    // Allow direct static MCP_AUTH_TOKEN as well as OAuth-issued tokens
    if (this.expectedSecret && token === this.expectedSecret) {
      return {
        token,
        clientId: 'static-bearer-client',
        scopes: ['mcp:tools'],
      };
    }

    const record = this.accessTokens.get(token);
    if (!record) {
      throw new InvalidTokenError('Invalid access token');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (record.expiresAt < nowSec) {
      this.accessTokens.delete(token);
      this.saveState();
      throw new InvalidTokenError('Access token expired');
    }

    return {
      token,
      clientId: record.clientId,
      scopes: record.scopes,
      expiresAt: record.expiresAt,
      resource: record.resource,
    };
  }

  async revokeToken(
    _client: OAuthClientInformationFull,
    request: OAuthTokenRevocationRequest
  ): Promise<void> {
    const existing = this.accessTokens.get(request.token);
    if (existing) {
      this.accessTokens.delete(request.token);
      this.refreshTokens.delete(existing.refreshToken);
      this.saveState();
      return;
    }
    if (this.refreshTokens.delete(request.token)) {
      this.saveState();
    }
  }

  private issueTokens(clientId: string, scopes: string[], resource?: URL): OAuthTokens {
    const accessToken = randomUUID();
    const refreshToken = randomUUID();
    const expiresAt = Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS;

    this.accessTokens.set(accessToken, {
      clientId,
      scopes,
      resource,
      expiresAt,
      refreshToken,
    });
    this.refreshTokens.set(refreshToken, { clientId, scopes, resource });
    this.saveState();

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: scopes.join(' '),
    };
  }
}
