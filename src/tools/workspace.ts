import fs from 'node:fs/promises';
import path from 'node:path';

export const MAX_OUTPUT_CHARS = 50_000;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

function isWithinRoot(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

async function resolveExistingAncestor(targetPath: string): Promise<string> {
  let current = targetPath;
  while (true) {
    try {
      return await fs.realpath(current);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') throw err;
      const parent = path.dirname(current);
      if (parent === current) throw err;
      current = parent;
    }
  }
}

/**
 * Resolves a user-supplied path and verifies both lexical and realpath containment inside workspaceRoot.
 */
export async function resolveWorkspacePath(
  targetPath: string,
  workspaceRoot: string,
): Promise<string> {
  const resolved = path.resolve(workspaceRoot, targetPath);
  if (!isWithinRoot(resolved, workspaceRoot)) {
    throw new Error(
      `Access denied: path "${targetPath}" is outside WORKSPACE_ROOT (${workspaceRoot})`,
    );
  }

  const realRoot = await fs.realpath(workspaceRoot);
  const realTarget = await resolveExistingAncestor(resolved);
  if (!isWithinRoot(realTarget, realRoot)) {
    throw new Error(
      `Access denied: path "${targetPath}" resolves outside WORKSPACE_ROOT (${workspaceRoot})`,
    );
  }

  return resolved;
}

export function truncateText(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n\n... [truncated ${text.length - MAX_OUTPUT_CHARS} chars]`;
}

export function textResult(text: string, isError = false) {
  return {
    content: [{ type: 'text' as const, text }],
    ...(isError ? { isError: true } : {}),
  };
}
