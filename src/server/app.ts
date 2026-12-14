import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import {
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthRouter,
} from '@modelcontextprotocol/sdk/server/auth/router.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { GeminiMcpOAuthProvider } from '../auth/oauth-provider.js';
import type { AppConfig } from '../config/index.js';
import { REGISTERED_TOOLS } from '../tools/index.js';
import { renderStatusPage } from '../ui/pages.js';
import { McpSessionManager } from './session-manager.js';

export interface CreateAppOptions {
  oauthStoragePath?: string;
}

export interface AppInstance {
  app: Express;
  sessionManager: McpSessionManager;
  oauthProvider: GeminiMcpOAuthProvider;
  mcpResourceUrl: URL;
}

function createCorsMiddleware(corsOrigin: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, mcp-session-id');
    res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id, WWW-Authenticate');

    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }

    next();
  };
}

function jsonRpcError(res: Response, status: number, code: number, message: string): void {
  res.status(status).json({
    jsonrpc: '2.0',
    error: { code, message },
    id: null,
  });
}

/**
 * Builds the Express application with OAuth 2.1, status UI, health check, and MCP Streamable HTTP routes.
 */
export function createApp(config: AppConfig, options: CreateAppOptions = {}): AppInstance {
  const app = express();
  app.set('trust proxy', 1);
  app.use(createCorsMiddleware(config.corsOrigin));

  const issuerUrl = new URL(config.publicUrl);
  const mcpResourceUrl = new URL('/mcp', issuerUrl);
  const oauthProvider = new GeminiMcpOAuthProvider(
    config.authToken,
    options.oauthStoragePath,
    config.workspaceRoot,
  );
  const sessionManager = new McpSessionManager(config);

  app.use(
    mcpAuthRouter({
      provider: oauthProvider,
      issuerUrl,
      resourceServerUrl: mcpResourceUrl,
      resourceName: 'gemini-mcp',
      scopesSupported: ['mcp:tools'],
    }),
  );

  app.post(
    '/oauth/decision',
    express.urlencoded({ extended: false }),
    oauthProvider.handleAuthorizeDecision,
  );

  app.use(express.json({ limit: '4mb' }));

  const mcpBearerAuth = requireBearerAuth({
    verifier: oauthProvider,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpResourceUrl),
  });

  app.get('/', (_req, res) => {
    res.type('html').send(
      renderStatusPage({
        endpointUrl: mcpResourceUrl.toString(),
        workspaceRoot: config.workspaceRoot,
        authEnabled: Boolean(config.authToken),
        tools: REGISTERED_TOOLS,
        version: config.version,
      }),
    );
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      name: 'gemini-mcp',
      version: config.version,
      publicUrl: config.publicUrl,
      workspaceRoot: config.workspaceRoot,
      authEnabled: Boolean(config.authToken),
      oauthEnabled: true,
      activeSessions: sessionManager.size,
    });
  });

  app.post('/mcp', mcpBearerAuth, async (req, res) => {
    try {
      const sessionId = req.header('mcp-session-id');

      if (sessionId) {
        const existing = sessionManager.get(sessionId);
        if (!existing) {
          jsonRpcError(res, 404, -32001, 'Session not found');
          return;
        }
        await existing.transport.handleRequest(req, res, req.body);
        return;
      }

      if (!isInitializeRequest(req.body)) {
        jsonRpcError(
          res,
          400,
          -32000,
          'Bad Request: missing mcp-session-id for non-initialize request',
        );
        return;
      }

      const session = await sessionManager.create();
      await session.transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('Error handling POST /mcp:', error);
      if (!res.headersSent) {
        jsonRpcError(res, 500, -32603, 'Internal server error');
      }
    }
  });

  app.get('/mcp', mcpBearerAuth, async (req, res) => {
    try {
      const sessionId = req.header('mcp-session-id');
      if (!sessionId) {
        jsonRpcError(res, 400, -32000, 'Missing mcp-session-id header');
        return;
      }

      const existing = sessionManager.get(sessionId);
      if (!existing) {
        jsonRpcError(res, 404, -32001, 'Session not found');
        return;
      }

      await existing.transport.handleRequest(req, res);
    } catch (error) {
      console.error('Error handling GET /mcp:', error);
      if (!res.headersSent) {
        jsonRpcError(res, 500, -32603, 'Internal server error');
      }
    }
  });

  app.delete('/mcp', mcpBearerAuth, async (req, res) => {
    try {
      const sessionId = req.header('mcp-session-id');
      if (!sessionId) {
        jsonRpcError(res, 400, -32000, 'Missing mcp-session-id header');
        return;
      }

      const existing = sessionManager.get(sessionId);
      if (!existing) {
        jsonRpcError(res, 404, -32001, 'Session not found');
        return;
      }

      await existing.transport.handleRequest(req, res);
      await sessionManager.close(sessionId);
    } catch (error) {
      console.error('Error handling DELETE /mcp:', error);
      if (!res.headersSent) {
        jsonRpcError(res, 500, -32603, 'Internal server error');
      }
    }
  });

  return { app, sessionManager, oauthProvider, mcpResourceUrl };
}
