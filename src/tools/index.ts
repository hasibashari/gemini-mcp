import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AppConfig } from '../config/index.js';
import { registerFilesystemTools } from './filesystem.js';
import { registerShellTools } from './shell.js';

export const REGISTERED_TOOLS = [
  'run_command',
  'list_dir',
  'read_file',
  'write_file',
  'edit_file',
] as const;

/**
 * Registers all workspace shell and filesystem tools on the given McpServer instance.
 */
export function registerWorkspaceTools(server: McpServer, config: AppConfig): void {
  registerShellTools(server, config);
  registerFilesystemTools(server, config);
}
