# gemini-mcp

Server **Model Context Protocol (MCP)** berbasis **Streamable HTTP** yang menyediakan akses tool terminal dan sistem file pada direktori workspace lokal, dilengkapi autentikasi **OAuth 2.1 + PKCE** (Dynamic Client Registration) serta dukungan **Static Bearer Token**.

---

## Fitur Utama

- **Streamable HTTP Transport (`/mcp`)** dengan manajemen sesi (`mcp-session-id`).
- **OAuth 2.1 + PKCE & Dynamic Client Registration** untuk integrasi dengan MCP client berbasis web (seperti Gemini Web) maupun desktop.
- **Persistensi State OAuth** ke `.data/oauth-state.json` (izin `0600`), sehingga `client_id`, `access_token`, dan `refresh_token` tetap berlaku meskipun server di-restart.
- **Static Bearer Token** (`Authorization: Bearer <MCP_AUTH_TOKEN>`) untuk client yang mendukung custom header.
- **Web UI** untuk halaman status server (`GET /`) dan halaman persetujuan OAuth (`GET /authorize`), dengan dukungan mode terang/gelap otomatis.
- **Isolasi Workspace** — seluruh operasi file dan perintah dibatasi di dalam `WORKSPACE_ROOT`.

---

## Daftar Tools

| Tool          | Deskripsi                                       | Parameter Utama                                   |
| :------------ | :---------------------------------------------- | :------------------------------------------------ |
| `run_command` | Menjalankan perintah shell di dalam workspace   | `command`, `cwd` (opsional)                       |
| `list_dir`    | Menampilkan daftar file dan subdirektori        | `dirPath` (default `.`)                           |
| `read_file`   | Membaca isi file (mendukung rentang baris)      | `filePath`, `startLine`, `endLine`                |
| `write_file`  | Membuat atau menimpa file di dalam workspace    | `filePath`, `content`                             |
| `edit_file`   | Mengganti potongan teks persis di file yang ada | `filePath`, `target`, `replacement`, `replaceAll` |

> Output teks dibatasi hingga `50.000` karakter per hasil tool untuk menjaga ukuran respons tetap aman.

---

## Instalasi & Konfigurasi

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Buat file `.env` dari `.env.example`:**

   ```bash
   cp .env.example .env
   ```

3. **Sesuaikan variabel di `.env`:**

| Variabel             | Default                | Keterangan                                                                                        |
| :------------------- | :--------------------- | :------------------------------------------------------------------------------------------------ |
| `HOST`               | `127.0.0.1`            | Alamat bind HTTP server                                                                           |
| `PORT`               | `3000`                 | Port HTTP server                                                                                  |
| `PUBLIC_URL`         | `http://<HOST>:<PORT>` | URL publik server (wajib diisi jika memakai tunnel/reverse proxy, mis. `https://mcp.example.com`) |
| `WORKSPACE_ROOT`     | `process.cwd()`        | Direktori akar yang boleh diakses oleh tools                                                      |
| `MCP_AUTH_TOKEN`     | _(kosong)_             | Password OAuth consent & token Bearer statis. **Wajib diisi** jika server diekspos ke publik      |
| `COMMAND_TIMEOUT_MS` | `30000`                | Batas waktu eksekusi `run_command` (ms)                                                           |
| `CORS_ORIGIN`        | `*`                    | Nilai header `Access-Control-Allow-Origin`                                                        |
| `SESSION_TTL_MS`     | `1800000`              | Batas waktu idle sesi MCP sebelum dibersihkan otomatis (ms, default 30 menit)                     |

---

## Menjalankan Server

### Mode Development (auto-reload)

```bash
npm run dev
```

### Mode Production

```bash
npm run build
npm start
```

---

## Auto-Start di WSL (`systemd` User Service)

Jika WSL sudah mengaktifkan `systemd=true` di `/etc/wsl.conf`, Anda dapat menjalankan server secara otomatis di background menggunakan unit service `~/.config/systemd/user/gemini-mcp.service`:

```ini
[Unit]
Description=gemini-mcp server
After=network.target

[Service]
Type=simple
WorkingDirectory=/home/azure/gemini-mcp
ExecStart=/usr/bin/node /home/azure/gemini-mcp/dist/index.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
```

Aktifkan dan jalankan service:

```bash
systemctl --user daemon-reload
systemctl --user enable --now gemini-mcp
systemctl --user status gemini-mcp
```

Melihat log service:

```bash
journalctl --user -u gemini-mcp -f
```

Setelah mengubah kode di `src/`, build ulang dan restart service:

```bash
npm run build && systemctl --user restart gemini-mcp
```

---

## Auto-Start Cloudflare Tunnel (`cloudflared`)

Jika server diekspos ke publik lewat Cloudflare Tunnel (sesuai `PUBLIC_URL` di `.env`) dan `/etc/systemd/system/cloudflared.service` sudah terpasang dengan `--token-file /etc/cloudflared/token`, simpan token tunnel Anda agar `cloudflared` otomatis berjalan saat WSL dibuka:

```bash
sudo mkdir -p /etc/cloudflared
printf '%s' '<CLOUDFLARE_TUNNEL_TOKEN>' | sudo tee /etc/cloudflared/token >/dev/null
sudo chmod 600 /etc/cloudflared/token
sudo systemctl enable --now cloudflared
sudo systemctl status cloudflared
```

Melihat log `cloudflared`:

```bash
sudo journalctl -u cloudflared -f
```

Pastikan di **Cloudflare Zero Trust Dashboard → Networks → Tunnels → Public Hostname**, origin service mengarah ke `http://127.0.0.1:3000` (sama dengan `HOST` dan `PORT` di `.env`).

---

## Menghubungkan MCP Client

### 1. Client Web (OAuth 2.1 — mis. Gemini Web)

1. Masukkan URL endpoint MCP: `<PUBLIC_URL>/mcp` (contoh: `https://mcp.example.com/mcp`).
2. Saat popup otorisasi muncul, masukkan nilai `MCP_AUTH_TOKEN` dari `.env`, lalu klik **Approve access**.
3. Kredensial dan token akan tersimpan di `.data/oauth-state.json`, sehingga tidak perlu login ulang saat server restart selama token masih valid.

### 2. Client dengan Custom Header (Static Bearer Token)

Jika MCP client mendukung konfigurasi header HTTP langsung:

```json
{
  "mcpServers": {
    "gemini-mcp": {
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer <ISI_MCP_AUTH_TOKEN_DARI_.env>"
      }
    }
  }
}
```

---

## Endpoint HTTP

| Method & Path                                      | Fungsi                                                                                   |
| :------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| `GET /`                                            | Halaman status server dan daftar tool                                                    |
| `GET /health`                                      | Health check JSON                                                                        |
| `POST /mcp`, `GET /mcp`, `DELETE /mcp`             | Endpoint MCP Streamable HTTP (memerlukan Bearer Auth)                                    |
| `GET /authorize`, `POST /oauth/decision`           | Halaman & pemrosesan persetujuan OAuth 2.1                                               |
| `/.well-known/*`, `/register`, `/token`, `/revoke` | Endpoint metadata, registrasi client, token, dan pencabutan token OAuth 2.1 dari MCP SDK |

---

## Catatan Keamanan

- Jangan pernah mengosongkan `MCP_AUTH_TOKEN` jika `PUBLIC_URL` dapat diakses dari internet, karena halaman `/authorize` akan mengizinkan persetujuan akses tanpa password.
- Folder `.data/` dan file `.env` sudah dimasukkan ke `.gitignore` agar token dan rahasia tidak ikut ter-commit ke Git.
