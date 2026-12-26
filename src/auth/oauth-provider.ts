import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import { InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type {
  AuthorizationParams,
  OAuthServerProvider,
} from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type {
  OAuthClientInformationFull,
  OAuthTokenRevocationRequest,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { renderAuthorizePage, renderOAuthErrorPage } from '../ui/pages.js';
import {
  DEFAULT_OAUTH_STATE_PATH,
  OAuthStateStore,
  type RefreshTokenRecord,
  type TokenRecord,
} from './state-store.js';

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

const ACCESS_TOKEN_TTL_SECONDS = 3600;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000;
const MAX_TRANSIENT_ENTRIES = 1000;

function timingSafeMatch(actual: string, expected: string): boolean {
  const actualHash = createHash('sha256').update(actual).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return timingSafeEqual(actualHash, expectedHash);
}

function pruneExpired<T extends { expiresAt: number }>(map: Map<string, T>, now: number): void {
  for (const [key, entry] of map.entries()) {
    if (entry.expiresAt < now) {
      map.delete(key);
    }
  }
}

/**
 * File-backed OAuth 2.1 server provider for MCP clients (Dynamic Client Registration + PKCE).
 */
export class GeminiMcpOAuthProvider implements OAuthServerProvider {
  private readonly clients = new Map<string, OAuthClientInformationFull>();
  private readonly pendingAuths = new Map<string, PendingAuthRequest>();
  private readonly authCodes = new Map<string, AuthCodeRecord>();
  private readonly accessTokens = new Map<string, TokenRecord>();
  private readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  private readonly store: OAuthStateStore;

  constructor(
    private readonly expectedSecret?: string,
    storagePath: string = DEFAULT_OAUTH_STATE_PATH,
    private readonly workspaceRoot: string = process.cwd(),
  ) {
    this.store = new OAuthStateStore(storagePath);
    this.store.load({
      clients: this.clients,
      accessTokens: this.accessTokens,
      refreshTokens: this.refreshTokens,
    });
  }

  private persistState(): void {
    this.store.save({
      clients: this.clients,
      accessTokens: this.accessTokens,
      refreshTokens: this.refreshTokens,
    });
  }

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: (clientId: string) => this.clients.get(clientId),
      registerClient: (
        client: Omit<OAuthClientInformationFull, 'client_id' | 'client_id_issued_at'>,
      ) => {
        const fullClient: OAuthClientInformationFull = {
          ...client,
          client_id: randomUUID(),
          client_id_issued_at: Math.floor(Date.now() / 1000),
        };
        this.clients.set(fullClient.client_id, fullClient);
        this.persistState();
        return fullClient;
      },
    };
  }

  async authorize(
    client: OAuthClientInformationFull,
    params: AuthorizationParams,
    res: Response,
  ): Promise<void> {
    const now = Date.now();
    pruneExpired(this.pendingAuths, now);
    if (this.pendingAuths.size >= MAX_TRANSIENT_ENTRIES) {
      const oldestKey = this.pendingAuths.keys().next().value;
      if (oldestKey) this.pendingAuths.delete(oldestKey);
    }

    const requestId = randomUUID();
    this.pendingAuths.set(requestId, {
      client,
      params,
      expiresAt: now + PENDING_AUTH_TTL_MS,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderAuthorizePage({
        requestId,
        clientName: client.client_name || client.client_id,
        scopes: params.scopes ?? [],
        workspaceRoot: this.workspaceRoot,
        requiresSecret: Boolean(this.expectedSecret),
      }),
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
          message:
            'No request identifier was provided. Restart the OAuth login from your MCP client.',
        }),
      );
      return;
    }

    const now = Date.now();
    const pending = this.pendingAuths.get(requestId);
    if (!pending || pending.expiresAt < now) {
      this.pendingAuths.delete(requestId);
      res.status(400).type('html').send(
        renderOAuthErrorPage({
          title: 'Authorization request expired',
          message:
            'This login request has expired or was already used. Start a new connection from your MCP client.',
        }),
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

    if (this.expectedSecret && (!secret || !timingSafeMatch(secret, this.expectedSecret))) {
      res.status(403).type('html').send(
        renderAuthorizePage({
          requestId,
          clientName: pending.client.client_name || pending.client.client_id,
          scopes: pending.params.scopes ?? [],
          workspaceRoot: this.workspaceRoot,
          requiresSecret: true,
          errorMessage: 'Incorrect MCP_AUTH_TOKEN. Check your .env file and try again.',
        }),
      );
      return;
    }

    this.pendingAuths.delete(requestId);
    pruneExpired(this.authCodes, now);

    const code = randomUUID();
    this.authCodes.set(code, {
      clientId: pending.client.client_id,
      codeChallenge: pending.params.codeChallenge,
      redirectUri: pending.params.redirectUri,
      scopes: pending.params.scopes ?? [],
      resource: pending.params.resource,
      expiresAt: now + AUTH_CODE_TTL_MS,
    });

    redirectUrl.searchParams.set('code', code);
    if (pending.params.state) {
      redirectUrl.searchParams.set('state', pending.params.state);
    }
    res.redirect(redirectUrl.toString());
  };

  async challengeForAuthorizationCode(
    client: OAuthClientInformationFull,
    authorizationCode: string,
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
    resource?: URL,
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
    resource?: URL,
  ): Promise<OAuthTokens> {
    const record = this.refreshTokens.get(refreshToken);
    if (!record || record.clientId !== client.client_id) {
      throw new Error('Invalid refresh token');
    }

    this.refreshTokens.delete(refreshToken);
    return this.issueTokens(client.client_id, scopes ?? record.scopes, resource ?? record.resource);
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    if (this.expectedSecret && timingSafeMatch(token, this.expectedSecret)) {
      return {
        token,
        clientId: 'static-bearer-client',
        scopes: ['mcp:tools'],
        expiresAt: Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS,
      };
    }

    const record = this.accessTokens.get(token);
    if (!record) {
      throw new InvalidTokenError('Invalid access token');
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (record.expiresAt < nowSec) {
      this.accessTokens.delete(token);
      this.persistState();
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
    request: OAuthTokenRevocationRequest,
  ): Promise<void> {
    const existing = this.accessTokens.get(request.token);
    if (existing) {
      this.accessTokens.delete(request.token);
      this.pruneRefreshTokensForClient(existing.clientId);
      this.persistState();
      return;
    }

    const existingRefresh = this.refreshTokens.get(request.token);
    if (existingRefresh) {
      for (const [accessToken, record] of this.accessTokens.entries()) {
        if (record.refreshToken === request.token) {
          this.accessTokens.delete(accessToken);
        }
      }
      this.pruneRefreshTokensForClient(existingRefresh.clientId);
      this.persistState();
    }
  }

  private pruneRefreshTokensForClient(clientId: string): void {
    for (const [token, record] of this.refreshTokens.entries()) {
      if (record.clientId === clientId) {
        this.refreshTokens.delete(token);
      }
    }
  }

  private issueTokens(clientId: string, scopes: string[], resource?: URL): OAuthTokens {
    const nowSec = Math.floor(Date.now() / 1000);
    pruneExpired(this.accessTokens, nowSec);
    this.pruneRefreshTokensForClient(clientId);

    const accessToken = randomUUID();
    const refreshToken = randomUUID();
    const expiresAt = nowSec + ACCESS_TOKEN_TTL_SECONDS;

    this.accessTokens.set(accessToken, {
      clientId,
      scopes,
      resource,
      expiresAt,
      refreshToken,
    });
    this.refreshTokens.set(refreshToken, { clientId, scopes, resource });
    this.persistState();

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: scopes.join(' '),
    };
  }
}
