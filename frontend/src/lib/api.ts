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

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {}),
    },
  });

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
