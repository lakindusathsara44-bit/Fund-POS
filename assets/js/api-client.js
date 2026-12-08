const API_BASE_URL = "https://fund-pos-api.onrender.com";
const TOKEN_KEY = "fund-pos-session";

export function getApiBase() { return API_BASE_URL; }
export function getToken() { return sessionStorage.getItem(TOKEN_KEY) || ""; }
export function setToken(value) { sessionStorage.setItem(TOKEN_KEY, value); }
export function clearSession() { sessionStorage.removeItem(TOKEN_KEY); }

export async function api(path, options = {}) {
  const base = getApiBase();
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (options.body !== undefined && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let response;
  try {
    response = await fetch(base + "/api" + path, {
      ...options,
      headers,
      body: options.body === undefined || options.body instanceof FormData ? options.body : JSON.stringify(options.body),
      cache: "no-store"
    });
  } catch {
    throw new Error("Cannot connect to the Fund-POS server. No API URL needs to be entered. The server may not be deployed yet or may be temporarily unavailable. Please contact the Head Admin.");
  }
  if (!response.ok) {
    let message = "Request failed (" + response.status + ")";
    try { message = (await response.json()).error || message; } catch {}
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  const type = response.headers.get("content-type") || "";
  return type.includes("application/json") ? response.json() : response.text();
}

export async function downloadCsv(path) {
  const base = getApiBase();
  const response = await fetch(base + "/api" + path, {
    headers: { Authorization: "Bearer " + getToken() },
    cache: "no-store"
  });
  if (!response.ok) {
    let message = "CSV export failed";
    try { message = (await response.json()).error || message; } catch {}
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "fund-pos-sales.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function connectEvents(onUpdate, onStatus) {
  let stopped = false;
  let controller;

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function run() {
    let retryDelay = 1000;
    while (!stopped) {
      controller = new AbortController();
      try {
        const response = await fetch(getApiBase() + "/api/events", {
          headers: { Authorization: "Bearer " + getToken(), Accept: "text/event-stream" },
          cache: "no-store",
          signal: controller.signal
        });
        if (!response.ok || !response.body) throw new Error("Realtime connection unavailable");

        retryDelay = 1000;
        onStatus?.(true);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!stopped && !controller.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";
          for (const frame of frames) {
            if (frame.startsWith("event: update")) onUpdate?.();
          }
        }
      } catch {
        // Retry transient network and edge-runtime disconnects automatically.
      } finally {
        if (!stopped) onStatus?.(false);
      }

      if (!stopped) {
        await wait(retryDelay);
        retryDelay = Math.min(retryDelay * 2, 15000);
      }
    }
  }

  void run();
  return () => {
    stopped = true;
    controller?.abort();
  };
}
