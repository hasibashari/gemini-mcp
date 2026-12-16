# Panduan Kontribusi (`CONTRIBUTING.md`)

Terima kasih telah tertarik untuk berkontribusi pada **gemini-mcp**! Dokumen ini ditujukan bagi developer/kontributor yang ingin membantu mengembangkan proyek ini.

> Untuk panduan instalasi dan penggunaan bagi pengguna akhir, silakan lihat [README.md](README.md).

---

## Prasyarat Development

- **Node.js** (disarankan versi LTS terbaru) & **npm**
- **Git**

---

## Menyiapkan Environment Development

1. **Fork & clone repository:**
   ```bash
   git clone <URL_REPO_FORK_ANDA>
   cd gemini-mcp
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Buat file `.env` untuk pengujian lokal:**
   ```bash
   cp .env.example .env
   ```
   Sesuaikan nilai `WORKSPACE_ROOT` dan `MCP_AUTH_TOKEN` sesuai kebutuhan pengujian lokal Anda.

4. **Jalankan server dalam mode development (auto-reload):**
   ```bash
   npm run dev
   ```

5. **Pastikan build TypeScript berjalan tanpa error sebelum commit:**
   ```bash
   npm run build
   ```

---

## Struktur Proyek

```text
src/
├── index.ts                 # Entry point aplikasi & inisialisasi server
├── config/
│   └── index.ts             # Pembacaan konfigurasi environment (.env)
├── auth/
│   ├── oauth-provider.ts    # Implementasi OAuth 2.1 + PKCE & Dynamic Client Registration
│   └── state-store.ts       # Persistensi state OAuth ke .data/oauth-state.json
├── server/
│   ├── app.ts               # Setup Express, routing HTTP, & endpoint MCP
│   └── session-manager.ts   # Manajemen sesi Streamable HTTP (mcp-session-id)
├── tools/
│   ├── index.ts             # Registrasi seluruh MCP tools
│   ├── filesystem.ts        # Tool list_dir, read_file, write_file, edit_file
│   ├── shell.ts             # Tool run_command
│   └── workspace.ts         # Validasi & isolasi path terhadap WORKSPACE_ROOT
└── ui/
    └── pages.ts             # Template HTML halaman status (/) & persetujuan OAuth (/authorize)
```

---

## Alur Kontribusi (Pull Request)

1. Buat branch baru dari `main` dengan nama yang deskriptif:
   ```bash
   git checkout -b feat/nama-fitur
   # atau
   git checkout -b fix/deskripsi-bug
   ```
2. Lakukan perubahan kode dengan tetap menjaga:
   - Keamanan isolasi workspace (`WORKSPACE_ROOT`) pada setiap tool baru atau perubahan tool yang ada.
   - Tipe TypeScript yang ketat dan rapi (`npm run build` harus lolos tanpa error).
   - Jangan pernah men-commit file `.env` atau folder `.data/`.
3. Uji perubahan Anda secara lokal menggunakan `npm run dev` atau `npm run build && npm start`.
4. Commit perubahan dengan pesan yang jelas, lalu push ke branch Anda dan buka **Pull Request** dengan deskripsi:
   - Apa yang diubah dan mengapa.
   - Cara menguji perubahan tersebut.

---

## Melaporkan Bug atau Mengusulkan Fitur

Jika menemukan bug atau memiliki ide fitur baru, silakan buat **Issue** dengan menyertakan:
- Deskripsi masalah atau fitur yang diharapkan.
- Langkah-langkah untuk mereproduksi bug (jika ada).
- Log error yang relevan (pastikan tidak menyertakan token atau rahasia dari `.env`).
