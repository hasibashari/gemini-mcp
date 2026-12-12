import { randomUUID } from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import {
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthRouter,
} from '@modelcontextprotocol/sdk/server/auth/router.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { config } from './config';
import { GeminiMcpOAuthProvider } from './oauth';
import { registerWorkspaceTools } from './tools';
import { renderStatusPage } from './ui';

interface ActiveSession {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
}

const sessions = new Map<string, ActiveSession>();

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: 'gemini-mcp',
    version: '1.0.0',
  });
  registerWorkspaceTools(server, config);
  return server;
}

function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, mcp-session-id');
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id, WWW-Authenticate');

  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }

  next();
}

function jsonRpcError(res: Response, status: number, code: number, message: string): void {
  res.status(status).json({
    jsonrpc: '2.0',
    error: { code, message },
    id: null,
  });
}

const app = express();
app.set('trust proxy', 1);
app.use(corsMiddleware);

const issuerUrl = new URL(config.publicUrl);
const mcpResourceUrl = new URL('/mcp', issuerUrl);
const oauthProvider = new GeminiMcpOAuthProvider(config.authToken, undefined, config.workspaceRoot);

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
      tools: ['run_command', 'list_dir', 'read_file', 'write_file', 'edit_file'],
    })
  );
});

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    name: 'gemini-mcp',
    publicUrl: config.publicUrl,
    workspaceRoot: config.workspaceRoot,
    authEnabled: Boolean(config.authToken),
    oauthEnabled: true,
  });
});

app.post('/mcp', mcpBearerAuth, async (req, res) => {
  try {
    const sessionId = req.header('mcp-session-id');

    if (sessionId) {
      const existing = sessions.get(sessionId);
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

    const server = createMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: newSessionId => {
        sessions.set(newSessionId, { server, transport });
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
      }
    };

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error('Error handling POST /mcp:', error);
    if (!res.headersSent) {
      jsonRpcError(res, 500, -32603, 'Internal server error');
    }
  }
});

app.get('/mcp', mcpBearerAuth, async (req, res) => {
  const sessionId = req.header('mcp-session-id');
  if (!sessionId) {
    jsonRpcError(res, 400, -32000, 'Missing mcp-session-id header');
    return;
  }

  const existing = sessions.get(sessionId);
  if (!existing) {
    jsonRpcError(res, 404, -32001, 'Session not found');
    return;
  }

  await existing.transport.handleRequest(req, res);
});

app.delete('/mcp', mcpBearerAuth, async (req, res) => {
  const sessionId = req.header('mcp-session-id');
  if (!sessionId) {
    jsonRpcError(res, 400, -32000, 'Missing mcp-session-id header');
    return;
  }

  const existing = sessions.get(sessionId);
  if (!existing) {
    jsonRpcError(res, 404, -32001, 'Session not found');
    return;
  }

  await existing.transport.handleRequest(req, res);
  await existing.server.close();
  sessions.delete(sessionId);
});

app.listen(config.port, config.host, () => {
  console.log(`gemini-mcp listening on http://${config.host}:${config.port}`);
  console.log(`Public URL: ${config.publicUrl}`);
  console.log(`MCP endpoint: ${mcpResourceUrl.toString()}`);
  console.log(`Workspace root: ${config.workspaceRoot}`);
  if (!config.authToken) {
    console.warn(
      'WARNING: MCP_AUTH_TOKEN is not set! OAuth consent page will not require a password.',
    );
  }
});
