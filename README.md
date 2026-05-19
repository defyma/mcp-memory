# MCP Memory Deploy

Folder ini berisi scaffold deploy untuk `defyma/mcp-service:latest`.

## Isi Folder

- `docker-compose.yml`
  Deploy 2 container:
  - `mcp-memory` untuk backend
  - `nginx` untuk expose port publik + bearer auth
- `nginx.conf`
  Reverse proxy dan validasi `Authorization: Bearer ...`
- `.env.example`
  Template env minimal

## Kenapa Bearer Di Nginx

Deploy ini memakai bearer check di `nginx`, bukan di backend container.

Karena itu backend dijalankan dengan:

- `MCP_ALLOW_ANONYMOUS_ACCESS=true`
- `MCP_HTTP_HOST=0.0.0.0`

Lalu `nginx`:

- reject request tanpa bearer yang cocok
- strip header `Authorization` sebelum proxy ke backend
- render `nginx.conf` dari env saat container start

## Setup

1. Copy env:

```bash
cp .env.example .env
```

2. Generate token:

```bash
openssl rand -hex 32
```

3. Isi `.env`:

```env
BEARER_TOKEN=hasil-openssl
PORT=8787
```

4. Siapkan folder data:

```bash
mkdir -p data/chroma_db data/backups
```

## Jalankan

```bash
docker compose up -d
```

## Cek Status

Lihat container:

```bash
docker compose ps
```

Lihat log:

```bash
docker compose logs -f
```

Health check:

```bash
curl http://localhost:8787/health
```

Tes endpoint API lewat bearer:

```bash
curl http://localhost:8787/api/health \
  -H "Authorization: Bearer YOUR_TOKEN"
```

## MCP Client Config

Gunakan konfigurasi berikut saat connect ke service lokal ini:

- `type`: `http`
- `url`: `http://127.0.0.1:8787/mcp`
- Header `Authorization`: `Bearer YOUR_TOKEN`
- Header `Accept`: `application/json, text/event-stream`

## Install Di Codex

Tambahkan blok berikut ke `~/.codex/config.toml`:

```toml
[mcp_servers.memory_local]
url = "http://127.0.0.1:8787/mcp"
enabled = true
bearer_token_env_var = "CODEX_MCP_MEMORY_BEARER_TOKEN"
type = "http"
```

Lalu export token di shell:

```bash
export CODEX_MCP_MEMORY_BEARER_TOKEN="YOUR_TOKEN"
```

Kalau Codex dibuka dari desktop app, biasanya env juga perlu disuntik ke GUI session:

```bash
launchctl setenv CODEX_MCP_MEMORY_BEARER_TOKEN "YOUR_TOKEN"
```

## Install Di Gemini

Buat file `~/.gemini/antygravity/mcp_config.json` dengan isi seperti ini:

```json
{
  "mcpServers": {
    "memory_local": {
      "type": "http",
      "url": "http://127.0.0.1:8787/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN",
        "Accept": "application/json, text/event-stream"
      }
    }
  }
}
```

Kalau foldernya belum ada:

```bash
mkdir -p ~/.gemini/antygravity
```

## Install Di Claude

Untuk Claude, pakai proxy `stdio` lewat file `mcp-memory-proxy.js`.

Proxy ini khusus untuk Claude.

Tambahkan ke `~/.claude.json`:

```json
{
  "mcpServers": {
    "memory_local": {
      "command": "node",
      "args": [
        "/path/to/mcp-memory-proxy.js"
      ],
      "env": {
        "MCP_MEMORY_PROXY_URL": "http://127.0.0.1:8787/mcp",
        "MCP_MEMORY_PROXY_TOKEN": "YOUR_TOKEN"
      }
    }
  }
}
```

Catatan:

- ganti `/path/to/mcp-memory-proxy.js` dengan path file ini di mesin masing-masing

Intinya:

- Codex: bisa direct `http`
- Gemini: bisa direct `http`
- Claude: pakai `mcp-memory-proxy.js` via `stdio`

## Stop / Restart

Stop:

```bash
docker compose down
```

Restart:

```bash
docker compose restart
```

## Persistence

Data disimpan di bind mount host:

- `./data/chroma_db`
- `./data/backups`

Path SQLite di backend:

```text
/app/chroma_db/memory.db
```

## Catatan Penting

- Env yang dipakai deploy ini minimal sekali:
  - `BEARER_TOKEN`
  - `PORT`
- Jangan pindahkan bearer auth ke backend kecuali memang mau ubah pola deploy ini.
- Kalau port publik mau diganti, cukup ubah `PORT` di `.env`.
