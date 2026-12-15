export { card, row, stack } from "@/components/listening/shared";
export async function api<T>(
  path: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const res = await fetch("/api/speaking/" + path, {
    method,
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(new Error(data.error || "Request failed."), {
      transcript: data.transcript,
    });
  return data;
}
