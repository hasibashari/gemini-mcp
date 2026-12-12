import { randomUUID } from 'node:crypto';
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

const ACCESS_TOKEN_TTL_SECONDS = 3600;
const AUTH_CODE_TTL_MS = 5 * 60 * 1000;
const PENDING_AUTH_TTL_MS = 10 * 60 * 1000;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * In-memory OAuth 2.1 server provider for MCP clients (supports Dynamic Client Registration + PKCE).
 */
export class GeminiMcpOAuthProvider implements OAuthServerProvider {
  private readonly clients = new Map<string, OAuthClientInformationFull>();
  private readonly pendingAuths = new Map<string, PendingAuthRequest>();
  private readonly authCodes = new Map<string, AuthCodeRecord>();
  private readonly accessTokens = new Map<string, TokenRecord>();
  private readonly refreshTokens = new Map<string, { clientId: string; scopes: string[]; resource?: URL }>();

  constructor(private readonly expectedSecret?: string) {}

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

    const clientName = escapeHtml(client.client_name || client.client_id);
    const requiresSecret = Boolean(this.expectedSecret);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize gemini-mcp</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; display: grid; place-items: center; min-height: 100vh; margin: 0; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; width: min(420px, 90vw); box-shadow: 0 10px 30px rgba(0,0,0,0.4); }
    h1 { margin: 0 0 8px; font-size: 1.25rem; }
    p { color: #94a3b8; font-size: 0.95rem; line-height: 1.5; }
    label { display: block; margin: 16px 0 6px; font-size: 0.85rem; color: #cbd5e1; }
    input[type="password"] { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; font-size: 0.95rem; }
    .actions { display: flex; gap: 10px; margin-top: 20px; }
    button { flex: 1; padding: 10px 14px; border-radius: 8px; border: 0; font-weight: 600; cursor: pointer; }
    .approve { background: #3b82f6; color: #fff; }
    .deny { background: #334155; color: #e2e8f0; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Authorize gemini-mcp</h1>
    <p><strong>${clientName}</strong> requests access to your local workspace &amp; terminal tools.</p>
    <form method="POST" action="/oauth/decision">
      <input type="hidden" name="request_id" value="${escapeHtml(requestId)}" />
      ${
        requiresSecret
          ? '<label for="secret">MCP_AUTH_TOKEN (from .env)</label><input id="secret" name="secret" type="password" required autofocus placeholder="Enter your MCP_AUTH_TOKEN" />'
          : ''
      }
      <div class="actions">
        <button class="deny" type="submit" name="decision" value="deny">Deny</button>
        <button class="approve" type="submit" name="decision" value="approve">Approve</button>
      </div>
    </form>
  </div>
</body>
</html>`);
  }

  handleAuthorizeDecision = (req: Request, res: Response): void => {
    const { request_id: requestId, decision, secret } = req.body as {
      request_id?: string;
      decision?: string;
      secret?: string;
    };

    if (!requestId) {
      res.status(400).send('Missing request_id');
      return;
    }

    const pending = this.pendingAuths.get(requestId);
    if (!pending || pending.expiresAt < Date.now()) {
      this.pendingAuths.delete(requestId);
      res.status(400).send('Authorization request expired or not found');
      return;
    }

    this.pendingAuths.delete(requestId);
    const redirectUrl = new URL(pending.params.redirectUri);

    if (decision !== 'approve') {
      redirectUrl.searchParams.set('error', 'access_denied');
      redirectUrl.searchParams.set('error_description', 'User denied access');
      if (pending.params.state) redirectUrl.searchParams.set('state', pending.params.state);
      res.redirect(redirectUrl.toString());
      return;
    }

    if (this.expectedSecret && secret !== this.expectedSecret) {
      res.status(403).send('Invalid MCP_AUTH_TOKEN. Go back and try again.');
      return;
    }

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
      return;
    }
    this.refreshTokens.delete(request.token);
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

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refreshToken,
      scope: scopes.join(' '),
    };
  }
}
