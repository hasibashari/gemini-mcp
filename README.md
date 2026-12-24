<div align="center">

# gemini-mcp

**A Streamable HTTP [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server providing workspace-scoped shell and filesystem tools with OAuth 2.1 + PKCE and Static Bearer authentication.**

[![Version](https://img.shields.io/badge/version-2.0.0-blue.svg)](package.json)
[![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366f1.svg)](https://modelcontextprotocol.io)
[![OAuth 2.1](https://img.shields.io/badge/auth-OAuth%202.1%20%2B%20PKCE-10b981.svg)](#connecting-mcp-clients)
[![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178c6.svg)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**English** | [Bahasa Indonesia](README.id.md)

[Features](#features) · [Quick Start](#quick-start) · [Configuration](#configuration) · [Tools](#available-tools) · [Clients](#connecting-mcp-clients) · [Deployment](#deployment) · [Security](#security)

</div>

---

## Features

- **Streamable HTTP Transport (`/mcp`)** with stateful session management via `mcp-session-id` and automatic idle session cleanup.
- **OAuth 2.1 + PKCE & Dynamic Client Registration** built on the official MCP SDK for web-based clients (e.g., Gemini Web) and desktop clients.
- **Persistent OAuth State** stored in `.data/oauth-state.json` (`0600` permissions), so registered clients, access tokens, and refresh tokens survive server restarts.
- **Static Bearer Token** (`Authorization: Bearer <MCP_AUTH_TOKEN>`) for clients that support custom HTTP headers.
- **Strict Workspace Isolation** — every file and shell operation is validated against `WORKSPACE_ROOT` using both lexical and `realpath` containment checks.
- **Built-in Web UI** with a server status dashboard (`GET /`) and an OAuth consent screen (`GET /authorize`), supporting automatic light/dark mode.
- **Sanitized Command Execution** — `MCP_AUTH_TOKEN` is stripped from the environment of commands executed via `run_command`.
- **Zod-Validated Configuration** — environment variables are parsed and validated on startup.

---

## Prerequisites

- **Node.js** (latest LTS recommended) and **npm**
- **Git**
- _(Optional)_ **Cloudflare Tunnel (`cloudflared`)** or another reverse proxy with HTTPS if exposing the server publicly

---

## Quick Start

1. **Clone the repository:**

   ```bash
   git clone https://github.com/hasibashari/gemini-mcp.git
   cd gemini-mcp
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Create a `.env` file from the template:**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and configure at least `WORKSPACE_ROOT` and `MCP_AUTH_TOKEN` (see [Configuration](#configuration)).

4. **Start the server:**

   ```bash
   # Development mode (auto-reload with tsx)
   npm run dev

   # Production mode
   npm run build
   npm start
   ```

5. **Verify it is running:**

   Open `http://127.0.0.1:3000` in your browser for the status page, or check the health endpoint:

   ```bash
   curl http://127.0.0.1:3000/health
   ```

---

## Configuration

Variables are loaded from `.env` at startup without overriding existing environment variables.

| Variable             | Default                | Constraints / Notes                                                                                    |
| :------------------- | :--------------------- | :----------------------------------------------------------------------------------------------------- |
| `HOST`               | `127.0.0.1`            | HTTP server bind address                                                                               |
| `PORT`               | `3000`                 | HTTP server port (`1`–`65535`)                                                                         |
| `PUBLIC_URL`         | `http://<HOST>:<PORT>` | Public base URL (required behind a tunnel or reverse proxy, e.g., `https://mcp.example.com`)           |
| `WORKSPACE_ROOT`     | `process.cwd()`        | Root directory accessible to MCP tools                                                                 |
| `MCP_AUTH_TOKEN`     | _(empty)_              | Secret for OAuth consent & static Bearer auth. **Required** when exposed to the internet               |
| `COMMAND_TIMEOUT_MS` | `30000`                | Timeout for `run_command` in milliseconds (`1000`–`600000`)                                            |
| `CORS_ORIGIN`        | `*`                    | Value for the `Access-Control-Allow-Origin` response header                                            |
| `SESSION_TTL_MS`     | `1800000`              | Idle timeout before an MCP session is cleaned up in milliseconds (minimum `60000`, default 30 minutes) |

---

## Available Tools

| Tool          | Description                                              | Parameters                                                         |
| :------------ | :------------------------------------------------------- | :----------------------------------------------------------------- |
| `run_command` | Execute a shell command inside the workspace             | `command` (required), `cwd` (optional, relative to workspace root) |
| `list_dir`    | List files and subdirectories in a workspace path        | `dirPath` (default `"."`)                                          |
| `read_file`   | Read file contents (supports 1-based line ranges)        | `filePath` (required), `startLine` (optional), `endLine` (optional)|
| `write_file`  | Create or overwrite a file (creates parent dirs as needed) | `filePath` (required), `content` (required)                      |
| `edit_file`   | Replace an exact text snippet inside an existing file    | `filePath`, `target`, `replacement`, `replaceAll` (default `false`)|

**Built-in limits:**
- Tool text outputs are truncated at **50,000 characters** (`MAX_OUTPUT_CHARS`).
- `read_file` rejects files larger than **5 MB** (`MAX_FILE_BYTES`).
- `run_command` has a **5 MB** `maxBuffer` and respects `COMMAND_TIMEOUT_MS`.

---

## Connecting MCP Clients

### 1. Web / OAuth 2.1 Clients (e.g., Gemini Web)

1. Add the MCP endpoint URL in your client:
   ```text
   <PUBLIC_URL>/mcp
   ```
   Example: `https://mcp.example.com/mcp`
2. When the authorization popup appears, enter your `MCP_AUTH_TOKEN` from `.env` and click **Approve access**.
3. Issued clients and tokens are persisted in `.data/oauth-state.json`, so you stay signed in across server restarts while tokens remain valid.

### 2. Static Bearer Token Clients

If your MCP client supports custom HTTP headers:

```json
{
  "mcpServers": {
    "gemini-mcp": {
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_MCP_AUTH_TOKEN>"
      }
    }
  }
}
```

---

## HTTP Endpoints

| Method & Path                                      | Description                                                                           |
| :------------------------------------------------- | :------------------------------------------------------------------------------------ |
| `GET /`                                            | Web status dashboard displaying server details and registered tools                   |
| `GET /health`                                      | JSON health check (status, version, `publicUrl`, `workspaceRoot`, active sessions)    |
| `POST /mcp`, `GET /mcp`, `DELETE /mcp`             | MCP Streamable HTTP endpoint (requires Bearer Auth)                                   |
| `GET /authorize`, `POST /oauth/decision`           | OAuth 2.1 consent page and decision handler                                           |
| `/.well-known/*`, `/register`, `/token`, `/revoke` | OAuth 2.1 metadata, Dynamic Client Registration, token exchange, and revocation routes|

---

## Deployment

### Auto-Start on WSL (`systemd` User Service)

If `systemd=true` is enabled in `/etc/wsl.conf`, create `~/.config/systemd/user/gemini-mcp.service` (adjust paths to match your setup):

```ini
[Unit]
Description=gemini-mcp server
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/gemini-mcp
ExecStart=/usr/bin/node /path/to/gemini-mcp/dist/index.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
```

Enable, start, and inspect the service:

```bash
systemctl --user daemon-reload
systemctl --user enable --now gemini-mcp
systemctl --user status gemini-mcp
journalctl --user -u gemini-mcp -f
```

After changing source code in `src/`, rebuild and restart:

```bash
npm run build && systemctl --user restart gemini-mcp
```

### Auto-Start Cloudflare Tunnel (`cloudflared`)

If exposing the server publicly via Cloudflare Tunnel (matching `PUBLIC_URL` in `.env`) with a systemd unit configured to read `--token-file /etc/cloudflared/token`:

```bash
sudo mkdir -p /etc/cloudflared
printf '%s' '<CLOUDFLARE_TUNNEL_TOKEN>' | sudo tee /etc/cloudflared/token >/dev/null
sudo chmod 600 /etc/cloudflared/token
sudo systemctl enable --now cloudflared
sudo systemctl status cloudflared
```

View logs:

```bash
sudo journalctl -u cloudflared -f
```

In **Cloudflare Zero Trust Dashboard → Networks → Tunnels → Public Hostname**, point the origin service to `http://127.0.0.1:3000` (matching `HOST` and `PORT` in `.env`).

---

## Project Structure

```text
src/
├── index.ts                 # Application entry point & server bootstrap
├── config/
│   └── index.ts             # .env loader & Zod configuration validation
├── auth/
│   ├── oauth-provider.ts    # OAuth 2.1 + PKCE & Dynamic Client Registration
│   └── state-store.ts       # Persistent OAuth state (.data/oauth-state.json)
├── server/
│   ├── app.ts               # Express app, CORS, OAuth & MCP HTTP routes
│   └── session-manager.ts   # Streamable HTTP session lifecycle & TTL cleanup
├── tools/
│   ├── index.ts             # Tool registration hub
│   ├── filesystem.ts        # list_dir, read_file, write_file, edit_file
│   ├── shell.ts             # run_command
│   └── workspace.ts         # Path resolution, realpath isolation, output limits
└── ui/
    └── pages.ts             # Status (/) and OAuth consent (/authorize) HTML pages
```

---

## Security

- **Always set `MCP_AUTH_TOKEN`** when `PUBLIC_URL` is reachable from the internet. Leaving it empty allows unauthenticated approval on `/authorize`.
- **Keep secrets out of Git.** Both `.env` and `.data/` are already listed in `.gitignore`.
- **Timing-safe comparisons** are used for token verification (`crypto.timingSafeEqual` over SHA-256 digests).
- **Access tokens expire after 1 hour** (`3600s`) and support refresh tokens and revocation.
- **Workspace containment** checks both lexical paths and `realpath` ancestors to block path traversal and symlink escapes.
- **Environment sanitization** removes `MCP_AUTH_TOKEN` before spawning shell commands in `run_command`.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for development setup, coding guidelines, and the pull request workflow.

---

## License

This project is licensed under the **MIT License**. See [LICENSE](LICENSE) for details.
