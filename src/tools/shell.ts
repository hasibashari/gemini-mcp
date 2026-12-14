import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { AppConfig } from '../config/index.js';
import { resolveWorkspacePath, textResult, truncateText } from './workspace.js';

const execAsync = promisify(exec);

function buildSanitizedEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.MCP_AUTH_TOKEN;
  return env;
}

export function registerShellTools(server: McpServer, config: AppConfig): void {
  server.registerTool(
    'run_command',
    {
      title: 'Run Terminal Command',
      description: 'Execute a shell command inside the configured workspace directory.',
      inputSchema: {
        command: z.string().min(1).describe('Shell command to execute'),
        cwd: z
          .string()
          .optional()
          .describe('Optional working directory relative to WORKSPACE_ROOT'),
      },
    },
    async ({ command, cwd }) => {
      try {
        const workDir = cwd
          ? await resolveWorkspacePath(cwd, config.workspaceRoot)
          : config.workspaceRoot;

        const { stdout, stderr } = await execAsync(command, {
          cwd: workDir,
          timeout: config.commandTimeoutMs,
          maxBuffer: 5 * 1024 * 1024,
          env: buildSanitizedEnv(),
        });

        const parts: string[] = [`cwd: ${workDir}`, 'exit_code: 0'];
        if (stdout) parts.push(`stdout:\n${truncateText(stdout)}`);
        if (stderr) parts.push(`stderr:\n${truncateText(stderr)}`);
        if (!stdout && !stderr) parts.push('(no output)');

        return textResult(parts.join('\n\n'));
      } catch (err: unknown) {
        const error = err as {
          code?: number | string;
          stdout?: string;
          stderr?: string;
          message?: string;
        };
        const details = [
          `Command failed: ${error.message ?? String(err)}`,
          error.code !== undefined ? `exit_code: ${error.code}` : '',
          error.stdout ? `stdout:\n${truncateText(error.stdout)}` : '',
          error.stderr ? `stderr:\n${truncateText(error.stderr)}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        return textResult(details, true);
      }
    },
  );
}
