/** The server's own explanation for a refusal, or the given sentence. */
export async function serverReason(response: Response, fallback: string): Promise<string> {
  const body = await response.json().catch(() => null) as { error?: unknown; message?: unknown } | null;
  const reason = body?.error ?? body?.message;
  return typeof reason === "string" && reason ? `${fallback.replace(/\.$/, "")} : ${reason}` : fallback;
}
