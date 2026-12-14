import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { AppConfig } from '../config/index.js';
import { registerWorkspaceTools } from '../tools/index.js';

export interface ActiveSession {
  server: McpServer;
  transport: StreamableHTTPServerTransport;
  lastActivityAt: number;
}

/**
 * Manages active MCP Streamable HTTP sessions, idle expiration, and shutdown cleanup.
 */
export class McpSessionManager {
  private readonly sessions = new Map<string, ActiveSession>();
  private readonly sweepTimer: NodeJS.Timeout;

  constructor(private readonly config: AppConfig) {
    const intervalMs = Math.min(config.sessionTtlMs, 5 * 60 * 1000);
    this.sweepTimer = setInterval(() => {
      void this.pruneExpired();
    }, intervalMs);
    this.sweepTimer.unref();
  }

  get size(): number {
    return this.sessions.size;
  }

  get(sessionId: string): ActiveSession | undefined {
    const session = this.sessions.get(sessionId);
    if (session) {
      session.lastActivityAt = Date.now();
    }
    return session;
  }

  async create(): Promise<ActiveSession> {
    const server = new McpServer({
      name: 'gemini-mcp',
      version: this.config.version,
    });
    registerWorkspaceTools(server, this.config);

    let session!: ActiveSession;
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: newSessionId => {
        session = {
          server,
          transport,
          lastActivityAt: Date.now(),
        };
        this.sessions.set(newSessionId, session);
      },
    });

    transport.onclose = () => {
      if (transport.sessionId) {
        this.sessions.delete(transport.sessionId);
      }
    };

    await server.connect(transport);
    return {
      server,
      transport,
      lastActivityAt: Date.now(),
    };
  }

  async close(sessionId: string): Promise<void> {
    const existing = this.sessions.get(sessionId);
    if (!existing) return;

    this.sessions.delete(sessionId);
    await existing.server.close();
  }

  async pruneExpired(): Promise<void> {
    const cutoff = Date.now() - this.config.sessionTtlMs;
    const expiredIds: string[] = [];

    for (const [sessionId, session] of this.sessions.entries()) {
      if (session.lastActivityAt < cutoff) {
        expiredIds.push(sessionId);
      }
    }

    await Promise.allSettled(expiredIds.map(id => this.close(id)));
  }

  async closeAll(): Promise<void> {
    clearInterval(this.sweepTimer);
    const ids = Array.from(this.sessions.keys());
    await Promise.allSettled(ids.map(id => this.close(id)));
  }
}
