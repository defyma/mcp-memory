#!/usr/bin/env node
/**
 * MCP stdio -> HTTP proxy.
 *
 * Usage:
 *   MCP_MEMORY_PROXY_URL="http://127.0.0.1:8787/mcp" \
 *   MCP_MEMORY_PROXY_TOKEN="your-bearer-token" \
 *   node mcp-memory-proxy.js
 *
 * Optional:
 *   MCP_MEMORY_PROXY_TIMEOUT_MS=30000
 *
 * Behavior:
 * - Reads line-delimited JSON-RPC from stdin
 * - POSTs each message to the remote MCP HTTP endpoint
 * - Writes a JSON-RPC response to stdout only for requests that include `id`
 * - Ignores notifications and malformed input lines
 */

const SERVER_URL = process.env.MCP_MEMORY_PROXY_URL || "";
const TOKEN = process.env.MCP_MEMORY_PROXY_TOKEN || "";
const TIMEOUT_MS = Number(process.env.MCP_MEMORY_PROXY_TIMEOUT_MS || "30000");

if (!SERVER_URL) {
  console.error(
    "MCP_MEMORY_PROXY_URL is required. Set it in the environment before starting this proxy."
  );
  process.exit(1);
}

if (!TOKEN) {
  console.error(
    "MCP_MEMORY_PROXY_TOKEN is required. Set it in the environment before starting this proxy."
  );
  process.exit(1);
}

async function postMessage(message) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(SERVER_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
        "User-Agent": "mcp-client/1.0",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify(message),
      signal: controller.signal,
    });

    const bodyText = (await response.text()).trim();

    if (!response.ok) {
      return {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: `HTTP ${response.status}: ${bodyText}`,
        },
      };
    }

    return bodyText ? JSON.parse(bodyText) : null;
  } catch (error) {
    const messageText =
      error?.name === "AbortError"
        ? `Request timed out after ${TIMEOUT_MS}ms`
        : String(error?.message || error);

    return {
      jsonrpc: "2.0",
      error: {
        code: -32603,
        message: messageText,
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

let buffer = "";
let pending = Promise.resolve();
let stdinEnded = false;

function drainAndExitIfDone() {
  if (!stdinEnded) {
    return;
  }

  pending
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

process.stdin.setEncoding("utf8");

process.stdin.on("data", async (chunk) => {
  buffer += chunk;

  while (true) {
    const newlineIndex = buffer.indexOf("\n");
    if (newlineIndex === -1) {
      break;
    }

    const line = buffer.slice(0, newlineIndex).trim();
    buffer = buffer.slice(newlineIndex + 1);

    if (!line) {
      continue;
    }

    let message;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }

    pending = pending.then(async () => {
      const response = await postMessage(message);

      if (response !== null && Object.prototype.hasOwnProperty.call(message, "id")) {
        if (!Object.prototype.hasOwnProperty.call(response, "id")) {
          response.id = message.id;
        }
        writeMessage(response);
      }
    });
  }

  drainAndExitIfDone();
});

process.stdin.on("end", () => {
  stdinEnded = true;
  drainAndExitIfDone();
});
