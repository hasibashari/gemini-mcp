export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface PageLayoutOptions {
  title: string;
  body: string;
  script?: string;
}

function renderPageLayout({ title, body, script }: PageLayoutOptions): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg-canvas: light-dark(#f6f7f5, #121413);
      --bg-surface: light-dark(#ffffff, #1a1d1b);
      --bg-subtle: light-dark(#eff2ef, #222624);
      --ink-primary: light-dark(#141715, #edf0ed);
      --ink-secondary: light-dark(#525b55, #98a39c);
      --border-hairline: light-dark(#dce1dd, #2c322e);
      --border-strong: light-dark(#b7c0ba, #454d48);
      --accent: light-dark(#0e6ba8, #4ea8de);
      --accent-hover: light-dark(#0a5586, #6bb9e8);
      --accent-ink: light-dark(#ffffff, #0a141a);
      --danger: light-dark(#b42318, #f97066);
      --danger-bg: light-dark(#fef3f2, #2c1616);
      --danger-border: light-dark(#fecdca, #5c2624);
      --success: light-dark(#067647, #47cd89);
      --success-bg: light-dark(#ecfdf3, #13281e);
      --font-sans: "Inter", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --font-mono: "JetBrains Mono", "SFMono-Regular", ui-monospace, SFMono-Regular, Menlo, monospace;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      min-height: 100%;
    }

    body {
      font-family: var(--font-sans);
      background-color: var(--bg-canvas);
      background-image: radial-gradient(var(--border-hairline) 1px, transparent 1px);
      background-size: 20px 20px;
      color: var(--ink-primary);
      line-height: 1.5;
      display: grid;
      place-items: center;
      padding: 24px 16px;
      -webkit-font-smoothing: antialiased;
    }

    main.panel {
      width: min(520px, 100%);
      background-color: var(--bg-surface);
      border: 1px solid var(--border-hairline);
      border-radius: 10px;
      overflow: hidden;
    }

    .panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 24px;
      border-bottom: 1px solid var(--border-hairline);
      background-color: var(--bg-subtle);
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: var(--font-mono);
      font-size: 0.9375rem;
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    .brand-mark {
      width: 10px;
      height: 10px;
      border-radius: 2px;
      background-color: var(--accent);
      flex-shrink: 0;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.8125rem;
      font-weight: 500;
      color: var(--ink-secondary);
      padding: 4px 10px;
      border: 1px solid var(--border-hairline);
      border-radius: 999px;
      background-color: var(--bg-surface);
    }

    .badge-live {
      color: var(--success);
      background-color: var(--success-bg);
      border-color: transparent;
    }

    .dot-live {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: currentColor;
    }

    .panel-body {
      padding: 24px;
    }

    h1 {
      margin: 0 0 8px;
      font-size: 1.375rem;
      font-weight: 650;
      letter-spacing: -0.025em;
      line-height: 1.25;
    }

    .lead {
      margin: 0 0 20px;
      color: var(--ink-secondary);
      font-size: 0.95rem;
      max-width: 52ch;
    }

    .lead strong {
      color: var(--ink-primary);
      font-weight: 600;
    }

    .meta-list {
      margin: 0 0 24px;
      padding: 0;
      border-top: 1px solid var(--border-hairline);
    }

    .meta-row {
      display: grid;
      grid-template-columns: 112px 1fr;
      gap: 12px;
      align-items: center;
      padding: 11px 0;
      border-bottom: 1px solid var(--border-hairline);
      font-size: 0.875rem;
    }

    .meta-row dt {
      color: var(--ink-secondary);
      font-weight: 500;
    }

    .meta-row dd {
      margin: 0;
      font-family: var(--font-mono);
      font-size: 0.8125rem;
      word-break: break-all;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .alert-error {
      margin: 0 0 20px;
      padding: 12px 14px;
      border-radius: 8px;
      border: 1px solid var(--danger-border);
      background-color: var(--danger-bg);
      color: var(--danger);
      font-size: 0.875rem;
      font-weight: 500;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-bottom: 20px;
    }

    label {
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--ink-primary);
    }

    .hint {
      font-size: 0.8125rem;
      color: var(--ink-secondary);
    }

    .input-group {
      display: flex;
      align-items: stretch;
      border: 1px solid var(--border-strong);
      border-radius: 8px;
      background-color: var(--bg-canvas);
      overflow: hidden;
    }

    .input-group:focus-within {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
      border-color: var(--accent);
    }

    .input-group input {
      flex: 1;
      min-width: 0;
      min-height: 48px;
      padding: 10px 14px;
      border: 0;
      background: transparent;
      color: var(--ink-primary);
      font-family: var(--font-mono);
      font-size: max(1rem, 1em);
    }

    .input-group input:focus {
      outline: none;
    }

    .input-group:has(input:user-invalid) {
      border-color: var(--danger);
    }

    .toggle-secret {
      min-height: 48px;
      padding: 0 14px;
      border: 0;
      border-left: 1px solid var(--border-hairline);
      background-color: var(--bg-subtle);
      color: var(--ink-secondary);
      font: inherit;
      font-size: 0.8125rem;
      font-weight: 600;
      cursor: pointer;
    }

    .toggle-secret:hover {
      color: var(--ink-primary);
    }

    .actions {
      display: flex;
      gap: 10px;
      margin-top: 8px;
    }

    .btn {
      flex: 1;
      min-height: 48px;
      padding: 10px 16px;
      border-radius: 8px;
      border: 1px solid transparent;
      font: inherit;
      font-size: 0.9375rem;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-decoration: none;
    }

    .btn-primary {
      background-color: var(--accent);
      color: var(--accent-ink);
    }

    .btn-primary:hover {
      background-color: var(--accent-hover);
    }

    .btn-primary:disabled {
      opacity: 0.65;
      cursor: wait;
    }

    .btn-secondary {
      background-color: var(--bg-subtle);
      border-color: var(--border-hairline);
      color: var(--ink-primary);
    }

    .btn-secondary:hover {
      border-color: var(--border-strong);
    }

    .btn-copy {
      flex: 0 0 auto;
      min-height: 32px;
      padding: 4px 10px;
      font-size: 0.75rem;
      border-radius: 6px;
    }

    .tools-section {
      margin-top: 4px;
    }

    .tools-heading {
      margin: 0 0 10px;
      font-size: 0.875rem;
      font-weight: 600;
      color: var(--ink-primary);
    }

    .tools-list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .tools-list li {
      font-family: var(--font-mono);
      font-size: 0.8125rem;
      padding: 5px 10px;
      border-radius: 6px;
      background-color: var(--bg-subtle);
      border: 1px solid var(--border-hairline);
      color: var(--ink-primary);
    }

    button:focus-visible,
    a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    @media (max-width: 480px) {
      .panel-header, .panel-body {
        padding-inline: 18px;
      }

      .meta-row {
        grid-template-columns: 1fr;
        gap: 4px;
      }

      .actions {
        flex-direction: column-reverse;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      * {
        transition: none !important;
        animation: none !important;
      }
    }
  </style>
</head>
<body>
  <main class="panel">
    ${body}
  </main>
  ${script ? `<script>${script}</script>` : ''}
</body>
</html>`;
}

export interface AuthorizePageOptions {
  requestId: string;
  clientName: string;
  scopes: string[];
  workspaceRoot: string;
  requiresSecret: boolean;
  errorMessage?: string;
}

export function renderAuthorizePage(options: AuthorizePageOptions): string {
  const { requestId, clientName, scopes, workspaceRoot, requiresSecret, errorMessage } = options;
  const scopeText = scopes.length > 0 ? scopes.join(' ') : 'mcp:tools';

  const body = `
    <header class="panel-header">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"></span>
        <span>gemini-mcp</span>
      </div>
      <span class="badge">OAuth 2.1</span>
    </header>
    <div class="panel-body">
      <h1>Authorize client access</h1>
      <p class="lead"><strong>${escapeHtml(clientName)}</strong> requests permission to use your workspace and terminal tools.</p>

      <dl class="meta-list">
        <div class="meta-row">
          <dt>Scope</dt>
          <dd>${escapeHtml(scopeText)}</dd>
        </div>
        <div class="meta-row">
          <dt>Workspace</dt>
          <dd>${escapeHtml(workspaceRoot)}</dd>
        </div>
      </dl>

      ${
        errorMessage
          ? `<div class="alert-error" role="alert">${escapeHtml(errorMessage)}</div>`
          : ''
      }

      <form id="auth-form" method="POST" action="/oauth/decision">
        <input type="hidden" name="request_id" value="${escapeHtml(requestId)}" />
        ${
          requiresSecret
            ? `<div class="field">
                <label for="secret">MCP_AUTH_TOKEN <span aria-hidden="true">*</span></label>
                <div class="input-group">
                  <input
                    id="secret"
                    name="secret"
                    type="password"
                    required
                    autofocus
                    autocomplete="current-password"
                    autocorrect="off"
                    autocapitalize="none"
                    spellcheck="false"
                    enterkeyhint="done"
                    aria-describedby="secret-hint"
                    ${errorMessage ? 'aria-invalid="true"' : ''}
                  />
                  <button class="toggle-secret" type="button" id="toggle-secret" aria-controls="secret" aria-pressed="false">Show</button>
                </div>
                <span id="secret-hint" class="hint">Matches MCP_AUTH_TOKEN in your server .env file.</span>
              </div>`
            : ''
        }
        <div class="actions">
          <button class="btn btn-secondary" type="submit" name="decision" value="deny" formnovalidate>Deny</button>
          <button class="btn btn-primary" type="submit" name="decision" value="approve" id="approve-btn">Approve access</button>
        </div>
      </form>
    </div>`;

  const script = `
    const toggleBtn = document.getElementById('toggle-secret');
    const secretInput = document.getElementById('secret');
    if (toggleBtn && secretInput) {
      toggleBtn.addEventListener('click', () => {
        const isPassword = secretInput.type === 'password';
        secretInput.type = isPassword ? 'text' : 'password';
        toggleBtn.textContent = isPassword ? 'Hide' : 'Show';
        toggleBtn.setAttribute('aria-pressed', String(isPassword));
      });
    }

    const form = document.getElementById('auth-form');
    const approveBtn = document.getElementById('approve-btn');
    if (form && approveBtn) {
      form.addEventListener('submit', (event) => {
        const submitter = event.submitter;
        if (submitter === approveBtn && form.checkValidity()) {
          approveBtn.textContent = 'Approving...';
          requestAnimationFrame(() => {
            approveBtn.disabled = true;
          });
        }
      });
    }
  `;

  return renderPageLayout({
    title: 'Authorize gemini-mcp',
    body,
    script,
  });
}

export interface OAuthErrorPageOptions {
  title: string;
  message: string;
}

export function renderOAuthErrorPage({ title, message }: OAuthErrorPageOptions): string {
  const body = `
    <header class="panel-header">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"></span>
        <span>gemini-mcp</span>
      </div>
      <span class="badge">OAuth 2.1</span>
    </header>
    <div class="panel-body">
      <h1>${escapeHtml(title)}</h1>
      <p class="lead">${escapeHtml(message)}</p>
      <div class="actions">
        <a class="btn btn-secondary" href="/">Back to server status</a>
      </div>
    </div>`;

  return renderPageLayout({
    title: `${title} — gemini-mcp`,
    body,
  });
}

export interface StatusPageOptions {
  endpointUrl: string;
  workspaceRoot: string;
  authEnabled: boolean;
  tools: readonly string[];
  version?: string;
}

export function renderStatusPage(options: StatusPageOptions): string {
  const { endpointUrl, workspaceRoot, authEnabled, tools, version } = options;

  const body = `
    <header class="panel-header">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"></span>
        <span>gemini-mcp${version ? ` v${escapeHtml(version)}` : ''}</span>
      </div>
      <span class="badge badge-live">
        <span class="dot-live" aria-hidden="true"></span>
        Online
      </span>
    </header>
    <div class="panel-body">
      <h1>Local MCP Bridge</h1>
      <p class="lead">Streamable HTTP server with persistent OAuth 2.1 and PKCE.</p>

      <dl class="meta-list">
        <div class="meta-row">
          <dt>Endpoint</dt>
          <dd>
            <span id="endpoint-url">${escapeHtml(endpointUrl)}</span>
            <button class="btn btn-secondary btn-copy" type="button" id="copy-endpoint">Copy</button>
          </dd>
        </div>
        <div class="meta-row">
          <dt>Workspace</dt>
          <dd>${escapeHtml(workspaceRoot)}</dd>
        </div>
        <div class="meta-row">
          <dt>Auth mode</dt>
          <dd>${authEnabled ? 'OAuth 2.1 + MCP_AUTH_TOKEN' : 'OAuth 2.1 (no token required)'}</dd>
        </div>
      </dl>

      <div class="tools-section">
        <h2 class="tools-heading">Registered tools (${tools.length})</h2>
        <ul class="tools-list">
          ${tools.map(tool => `<li>${escapeHtml(tool)}</li>`).join('')}
        </ul>
      </div>
    </div>`;

  const script = `
    const copyBtn = document.getElementById('copy-endpoint');
    const endpointEl = document.getElementById('endpoint-url');
    if (copyBtn && endpointEl && navigator.clipboard) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(endpointEl.textContent || '');
          copyBtn.textContent = 'Copied';
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1800);
        } catch {
          copyBtn.textContent = 'Failed';
        }
      });
    }
  `;

  return renderPageLayout({
    title: 'gemini-mcp',
    body,
    script,
  });
}
