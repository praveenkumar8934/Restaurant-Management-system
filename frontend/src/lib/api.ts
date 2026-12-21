function cleanPublicUrl(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || "").trim().replace(/^['"]+|['"]+$/g, "").replace(/\/+$/, "");
  return cleaned || fallback;
}

export const API_URL = cleanPublicUrl(
  process.env.NEXT_PUBLIC_API_URL,
  "http://localhost:4000"
);

export const SOCKET_URL = cleanPublicUrl(
  process.env.NEXT_PUBLIC_SOCKET_URL,
  "http://localhost:4000"
);

export function resolveImageUrl(url: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("data:")) {
    return url;
  }
  return `${API_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

function isRetriableRequest(path: string, method?: string, body?: BodyInit | null): boolean {
  const m = (method || "GET").toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return true;
  if (path.startsWith("/api/auth/")) return true;
  if (typeof body === "string" && body.includes("idempotencyKey")) return true;
  return false;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const maxAttempts = isRetriableRequest(path, rest.method, rest.body) ? 4 : 1;
  const retryDelays = [1200, 2500, 4500];

  let res: Response | null = null;
  let lastNetworkErr: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      res = await fetch(`${API_URL}${path}`, {
        ...rest,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(headers || {}),
        },
      });
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt] || 3000));
        continue;
      }
      lastNetworkErr = null;
      break;
    } catch (err) {
      lastNetworkErr = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt] || 3000));
        continue;
      }
    }
  }

  if (!res) {
    const rawMsg = lastNetworkErr instanceof Error ? lastNetworkErr.message : "";
    const isNetworkDrop =
      !rawMsg ||
      rawMsg.toLowerCase().includes("failed to fetch") ||
      rawMsg.toLowerCase().includes("network") ||
      rawMsg.toLowerCase().includes("load failed");
    throw new Error(
      isNetworkDrop
        ? "Server is waking up or unreachable right now. Please wait a few seconds and try again."
        : rawMsg
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `Request failed (${res.status})`) as Error & {
      status?: number;
      data?: unknown;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}
