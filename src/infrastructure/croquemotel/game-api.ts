export type HttpResponse = { ok: boolean; status: number; json(): Promise<unknown> };
/** The part of `fetch` the adapter needs, so that tests can answer in the game's place. */
export type Http = (path: string, init?: { method: string; body: string }) => Promise<HttpResponse>;

/** The game's HTTP API: what it answers, or an error that says why it refused. */
export class GameApi {
  readonly #http: Http;

  constructor(http: Http) {
    this.#http = http;
  }

  async read(path: string): Promise<unknown> {
    const response = await this.#http(path);
    if (!response.ok) throw new Error(`The game refused to show the hotel: ${await reasonOf(response)}`);
    return response.json();
  }

  async send(method: "POST" | "PATCH", path: string, body: unknown): Promise<void> {
    const response = await this.#http(path, { method, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(await reasonOf(response));
  }
}

async function reasonOf(response: HttpResponse): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; message?: string } | null;
    return body?.error ?? body?.message ?? `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}
