<div align="center">

# gemini-mcp

**Server [Model Context Protocol (MCP)](https://modelcontextprotocol.io) berbasis Streamable HTTP yang menyediakan tool terminal dan sistem file pada workspace lokal, dilengkapi autentikasi OAuth 2.1 + PKCE serta Static Bearer Token.**

[![Version](https://img.shields.io/badge/version-2.0.0-blue.svg)](package.json)
[![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-6366f1.svg)](https://modelcontextprotocol.io)
[![OAuth 2.1](https://img.shields.io/badge/auth-OAuth%202.1%20%2B%20PKCE-10b981.svg)](#menghubungkan-mcp-client)
[![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178c6.svg)](tsconfig.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[English](README.md) | **Bahasa Indonesia**

[Fitur](#fitur-utama) · [Mulai Cepat](#mulai-cepat) · [Konfigurasi](#konfigurasi) · [Tools](#daftar-tools) · [Client](#menghubungkan-mcp-client) · [Deployment](#deployment) · [Keamanan](#catatan-keamanan)

</div>

---

## Fitur Utama

- **Streamable HTTP Transport (`/mcp`)** dengan manajemen sesi menggunakan `mcp-session-id` dan pembersihan otomatis sesi yang idle.
- **OAuth 2.1 + PKCE & Dynamic Client Registration** berbasis MCP SDK resmi untuk integrasi dengan MCP client berbasis web (mis. Gemini Web) maupun desktop.
- **Persistensi State OAuth** yang disimpan ke `.data/oauth-state.json` (izin `0600`), sehingga `client_id`, `access_token`, dan `refresh_token` tetap berlaku meskipun server di-restart.
- **Static Bearer Token** (`Authorization: Bearer <MCP_AUTH_TOKEN>`) untuk client yang mendukung custom header HTTP.
- **Isolasi Workspace Ketat** — seluruh operasi file dan perintah divalidasi agar tetap di dalam `WORKSPACE_ROOT` menggunakan pengecekan path leksikal dan `realpath`.
- **Web UI Bawaan** untuk halaman status server (`GET /`) dan halaman persetujuan OAuth (`GET /authorize`), dengan dukungan mode terang/gelap otomatis.
- **Sanitasi Environment Perintah** — `MCP_AUTH_TOKEN` otomatis dihapus dari environment saat `run_command` dijalankan.
- **Validasi Konfigurasi dengan Zod** — seluruh variabel environment divalidasi saat server dijalankan.

---

## Prasyarat

- **Node.js** (disarankan versi LTS terbaru) dan **npm**
- **Git**
- _(Opsional)_ **Cloudflare Tunnel (`cloudflared`)** atau reverse proxy HTTPS lain jika server ingin diekspos ke publik

---

## Mulai Cepat

1. **Clone repository:**

   ```bash
   git clone https://github.com/hasibashari/gemini-mcp.git
   cd gemini-mcp
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Buat file `.env` dari template:**

   ```bash
   cp .env.example .env
   ```

   Edit `.env` dan sesuaikan minimal `WORKSPACE_ROOT` serta `MCP_AUTH_TOKEN` (lihat [Konfigurasi](#konfigurasi)).

4. **Jalankan server:**

   ```bash
   # Mode development (auto-reload dengan tsx)
   npm run dev

   # Mode production
   npm run build
   npm start
   ```

5. **Pastikan server berjalan:**

   Buka `http://127.0.0.1:3000` di browser untuk melihat halaman status, atau cek endpoint health check:

   ```bash
   curl http://127.0.0.1:3000/health
   ```

---

## Konfigurasi

Variabel dimuat dari `.env` saat startup tanpa menimpa variabel environment yang sudah ada.

| Variabel             | Default                | Batasan / Keterangan                                                                               |
| :------------------- | :--------------------- | :------------------------------------------------------------------------------------------------- |
| `HOST`               | `127.0.0.1`            | Alamat bind HTTP server                                                                            |
| `PORT`               | `3000`                 | Port HTTP server (`1`–`65535`)                                                                     |
| `PUBLIC_URL`         | `http://<HOST>:<PORT>` | URL publik server (wajib diisi jika memakai tunnel/reverse proxy, mis. `https://mcp.example.com`)  |
| `WORKSPACE_ROOT`     | `process.cwd()`        | Direktori akar yang boleh diakses oleh MCP tools                                                   |
| `MCP_AUTH_TOKEN`     | _(kosong)_             | Password OAuth consent & token Bearer statis. **Wajib diisi** jika server diekspos ke internet     |
| `COMMAND_TIMEOUT_MS` | `30000`                | Batas waktu eksekusi `run_command` dalam milidetik (`1000`–`600000`)                               |
| `CORS_ORIGIN`        | `*`                    | Nilai header respons `Access-Control-Allow-Origin`                                                 |
| `SESSION_TTL_MS`     | `1800000`              | Batas waktu idle sesi MCP sebelum dibersihkan otomatis (ms, minimum `60000`, default 30 menit)     |

---

## Daftar Tools

| Tool          | Deskripsi                                                | Parameter Utama                                                      |
| :------------ | :------------------------------------------------------- | :------------------------------------------------------------------- |
| `run_command` | Menjalankan perintah shell di dalam workspace            | `command` (wajib), `cwd` (opsional, relatif terhadap workspace root) |
| `list_dir`    | Menampilkan daftar file dan subdirektori                 | `dirPath` (default `"."`)                                            |
| `read_file`   | Membaca isi file (mendukung rentang baris berbasis 1)    | `filePath` (wajib), `startLine` (opsional), `endLine` (opsional)     |
| `write_file`  | Membuat atau menimpa file (membuat folder induk otomatis)| `filePath` (wajib), `content` (wajib)                                |
| `edit_file`   | Mengganti potongan teks persis di dalam file yang ada    | `filePath`, `target`, `replacement`, `replaceAll` (default `false`)  |

**Batasan bawaan:**
- Output teks hasil tool dipotong hingga maksimal **50.000 karakter** (`MAX_OUTPUT_CHARS`).
- `read_file` menolak file berukuran lebih dari **5 MB** (`MAX_FILE_BYTES`).
- `run_command` memiliki `maxBuffer` **5 MB** dan mengikuti batas `COMMAND_TIMEOUT_MS`.

---

## Menghubungkan MCP Client

### 1. Client Web / OAuth 2.1 (mis. Gemini Web)

1. Masukkan URL endpoint MCP pada client Anda:
   ```text
   <PUBLIC_URL>/mcp
   ```
   Contoh: `https://mcp.example.com/mcp`
2. Saat popup otorisasi muncul, masukkan nilai `MCP_AUTH_TOKEN` dari `.env`, lalu klik **Approve access**.
3. Client dan token akan tersimpan di `.data/oauth-state.json`, sehingga tidak perlu login ulang saat server di-restart selama token masih valid.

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
| `GET /`                                            | Halaman dashboard status server dan daftar tool yang terdaftar                           |
| `GET /health`                                      | Health check JSON (status, versi, `publicUrl`, `workspaceRoot`, sesi aktif)              |
| `POST /mcp`, `GET /mcp`, `DELETE /mcp`             | Endpoint MCP Streamable HTTP (memerlukan Bearer Auth)                                    |
| `GET /authorize`, `POST /oauth/decision`           | Halaman dan pemrosesan persetujuan OAuth 2.1                                             |
| `/.well-known/*`, `/register`, `/token`, `/revoke` | Endpoint metadata, registrasi client dinamis, pertukaran token, dan pencabutan OAuth 2.1 |

---

## Deployment

### Auto-Start di WSL (`systemd` User Service)

Jika WSL sudah mengaktifkan `systemd=true` di `/etc/wsl.conf`, buat file `~/.config/systemd/user/gemini-mcp.service` (sesuaikan path dengan lokasi proyek Anda):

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

Aktifkan, jalankan, dan pantau service:

```bash
systemctl --user daemon-reload
systemctl --user enable --now gemini-mcp
systemctl --user status gemini-mcp
journalctl --user -u gemini-mcp -f
```

Setelah mengubah kode di `src/`, build ulang dan restart service:

```bash
npm run build && systemctl --user restart gemini-mcp
```

### Auto-Start Cloudflare Tunnel (`cloudflared`)

Jika server diekspos ke publik lewat Cloudflare Tunnel (sesuai `PUBLIC_URL` di `.env`) dan `/etc/systemd/system/cloudflared.service` sudah terpasang dengan `--token-file /etc/cloudflared/token`:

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

## Struktur Proyek

```text
src/
├── index.ts                 # Entry point aplikasi & inisialisasi server
├── config/
│   └── index.ts             # Loader .env & validasi konfigurasi dengan Zod
├── auth/
│   ├── oauth-provider.ts    # OAuth 2.1 + PKCE & Dynamic Client Registration
│   └── state-store.ts       # Persistensi state OAuth (.data/oauth-state.json)
├── server/
│   ├── app.ts               # Aplikasi Express, CORS, routing OAuth & MCP
│   └── session-manager.ts   # Manajemen sesi Streamable HTTP & pembersihan TTL
├── tools/
│   ├── index.ts             # Registrasi seluruh MCP tools
│   ├── filesystem.ts        # Tool list_dir, read_file, write_file, edit_file
│   ├── shell.ts             # Tool run_command
│   └── workspace.ts         # Validasi path, isolasi realpath, dan batas output
└── ui/
    └── pages.ts             # Halaman HTML status (/) & persetujuan OAuth (/authorize)
```

---

## Catatan Keamanan

- **Selalu isi `MCP_AUTH_TOKEN`** jika `PUBLIC_URL` dapat diakses dari internet. Jika dikosongkan, halaman `/authorize` akan mengizinkan persetujuan akses tanpa password.
- **Jangan commit file rahasia.** File `.env` dan folder `.data/` sudah terdaftar di `.gitignore`.
- **Perbandingan token timing-safe** menggunakan `crypto.timingSafeEqual` terhadap hash SHA-256.
- **Access token kedaluwarsa dalam 1 jam** (`3600` detik) serta mendukung refresh token dan pencabutan token (revocation).
- **Isolasi workspace** memeriksa path leksikal dan `realpath` direktori induk untuk mencegah path traversal dan symlink escape.
- **Sanitasi environment** menghapus `MCP_AUTH_TOKEN` sebelum menjalankan perintah shell melalui `run_command`.

---

## Kontribusi

Kontribusi sangat diterima! Silakan baca [CONTRIBUTING.md](CONTRIBUTING.md) untuk panduan setup development, aturan kode, dan alur Pull Request.

---

## Lisensi

Proyek ini menggunakan lisensi **MIT**. Lihat [LICENSE](LICENSE) untuk detailnya.
