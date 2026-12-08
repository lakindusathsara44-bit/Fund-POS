const API_KEY = "fund-pos-api-url";
const TOKEN_KEY = "fund-pos-session";

export function getApiBase() {
  return (localStorage.getItem(API_KEY) || "").replace(/\/+$/, "");
}
export function setApiBase(value) {
  const url = String(value || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\//i.test(url) && !/^http:\/\/localhost(?::\d+)?$/i.test(url)) {
    throw new Error("Use an HTTPS API URL (localhost is allowed for development).");
  }
  localStorage.setItem(API_KEY, url);
}
export function getToken() { return sessionStorage.getItem(TOKEN_KEY) || ""; }
export function setToken(value) { sessionStorage.setItem(TOKEN_KEY, value); }
export function clearSession() { sessionStorage.removeItem(TOKEN_KEY); }

export async function api(path, options = {}) {
  const base = getApiBase();
  if (!base) throw new Error("Set the Fund-POS API URL in Settings before signing in.");
  const headers = new Headers(options.headers || {});
  const token = getToken();
  if (token) headers.set("Authorization", "Bearer " + token);
  if (options.body !== undefined && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(base + "/api" + path, {
    ...options,
    headers,
    body: options.body === undefined || options.body instanceof FormData ? options.body : JSON.stringify(options.body),
    cache: "no-store"
  });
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

export async function connectEvents(onUpdate, onStatus) {
  const controller = new AbortController();
  const base = getApiBase();
  let connected = false;
  (async () => {
    try {
      const response = await fetch(base + "/api/events", {
        headers: { Authorization: "Bearer " + getToken(), Accept: "text/event-stream" },
        cache: "no-store",
        signal: controller.signal
      });
      if (!response.ok || !response.body) throw new Error("Realtime connection unavailable");
      connected = true;
      onStatus?.(true);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split("\n\n");
        buffer = frames.pop() || "";
        for (const frame of frames) {
          if (frame.startsWith("event: update")) onUpdate?.();
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) onStatus?.(false);
    } finally {
      if (connected) onStatus?.(false);
    }
  })();
  return () => controller.abort();
}
