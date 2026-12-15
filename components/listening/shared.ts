import type { CSSProperties } from "react";
export const stack: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  gap: "var(--space-lg)",
  minWidth: 0,
};
export const card: CSSProperties = {
  ...stack,
  padding: "var(--space-xl)",
  overflowWrap: "anywhere",
};
export const row: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "var(--space-sm)",
};
export async function api<T>(
  path: string,
  method = "GET",
  body?: FormData | object,
): Promise<T> {
  const res = await fetch("/api/listening/" + path, {
    method,
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed.");
  return data;
}
