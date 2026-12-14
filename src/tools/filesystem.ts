import fs from 'node:fs/promises';
import path from 'node:path';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { AppConfig } from '../config/index.js';
import {
  MAX_FILE_BYTES,
  resolveWorkspacePath,
  textResult,
  truncateText,
} from './workspace.js';

export function registerFilesystemTools(server: McpServer, config: AppConfig): void {
  server.registerTool(
    'list_dir',
    {
      title: 'List Directory',
      description: 'List files and subdirectories in a workspace path.',
      inputSchema: {
        dirPath: z.string().default('.').describe('Directory path relative to WORKSPACE_ROOT'),
      },
    },
    async ({ dirPath }) => {
      try {
        const target = await resolveWorkspacePath(dirPath, config.workspaceRoot);
        const entries = await fs.readdir(target, { withFileTypes: true });
        const lines = entries
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(entry => `${entry.isDirectory() ? '[DIR] ' : '[FILE]'} ${entry.name}`);

        return textResult(lines.length > 0 ? lines.join('\n') : '(empty directory)');
      } catch (err: unknown) {
        return textResult(`Failed to list directory: ${(err as Error).message}`, true);
      }
    },
  );

  server.registerTool(
    'read_file',
    {
      title: 'Read File',
      description: 'Read the contents of a file inside the workspace.',
      inputSchema: {
        filePath: z.string().min(1).describe('File path relative to WORKSPACE_ROOT'),
        startLine: z.number().int().min(1).optional().describe('Optional 1-based start line'),
        endLine: z.number().int().min(1).optional().describe('Optional 1-based end line'),
      },
    },
    async ({ filePath, startLine, endLine }) => {
      try {
        const target = await resolveWorkspacePath(filePath, config.workspaceRoot);
        const stats = await fs.stat(target);
        if (stats.size > MAX_FILE_BYTES) {
          return textResult(
            `Failed to read file: file size (${stats.size} bytes) exceeds ${MAX_FILE_BYTES} bytes limit`,
            true,
          );
        }

        const content = await fs.readFile(target, 'utf8');

        if (startLine !== undefined || endLine !== undefined) {
          const lines = content.split(/\r?\n/);
          const start = Math.max(1, startLine ?? 1);
          const end = Math.min(lines.length, endLine ?? lines.length);
          const slice = lines
            .slice(start - 1, end)
            .map((line, idx) => `${start + idx}: ${line}`)
            .join('\n');
          return textResult(truncateText(slice));
        }

        return textResult(truncateText(content));
      } catch (err: unknown) {
        return textResult(`Failed to read file: ${(err as Error).message}`, true);
      }
    },
  );

  server.registerTool(
    'write_file',
    {
      title: 'Write File',
      description: 'Create or overwrite a file inside the workspace.',
      inputSchema: {
        filePath: z.string().min(1).describe('File path relative to WORKSPACE_ROOT'),
        content: z.string().describe('Full content to write to the file'),
      },
    },
    async ({ filePath, content }) => {
      try {
        const target = await resolveWorkspacePath(filePath, config.workspaceRoot);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, content, 'utf8');
        return textResult(`Successfully wrote ${target}`);
      } catch (err: unknown) {
        return textResult(`Failed to write file: ${(err as Error).message}`, true);
      }
    },
  );

  server.registerTool(
    'edit_file',
    {
      title: 'Edit File',
      description: 'Replace an exact text snippet inside an existing workspace file.',
      inputSchema: {
        filePath: z.string().min(1).describe('File path relative to WORKSPACE_ROOT'),
        target: z.string().min(1).describe('Exact existing text to replace'),
        replacement: z.string().describe('Replacement text'),
        replaceAll: z
          .boolean()
          .optional()
          .default(false)
          .describe('Replace all occurrences if true'),
      },
    },
    async ({ filePath, target, replacement, replaceAll }) => {
      try {
        const resolved = await resolveWorkspacePath(filePath, config.workspaceRoot);
        const content = await fs.readFile(resolved, 'utf8');

        if (!content.includes(target)) {
          return textResult(`Target text not found in ${filePath}`, true);
        }

        const occurrences = content.split(target).length - 1;
        if (occurrences > 1 && !replaceAll) {
          return textResult(
            `Target text matched ${occurrences} times in ${filePath}. Provide more context or set replaceAll=true.`,
            true,
          );
        }

        const updated = replaceAll
          ? content.split(target).join(replacement)
          : content.replace(target, () => replacement);

        await fs.writeFile(resolved, updated, 'utf8');
        return textResult(
          `Successfully updated ${resolved} (${replaceAll ? occurrences : 1} replacement(s))`,
        );
      } catch (err: unknown) {
        return textResult(`Failed to edit file: ${(err as Error).message}`, true);
      }
    },
  );
}
