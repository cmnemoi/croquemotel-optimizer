import type { Http, HttpResponse } from "../../../src/infrastructure/croquemotel/croquemotel-gateway.ts";

type Reply = { status: number; body: unknown } | Error;

/** Answers the adapter like the game's HTTP API would, and remembers every request. */
export class FakeGameServer {
  readonly requests: Array<{ method: string; path: string; body: unknown }> = [];
  readonly #replies = new Map<string, Reply>();

  replies(method: string, path: string, reply: Reply): this {
    this.#replies.set(`${method} ${path}`, reply);
    return this;
  }

  readonly http: Http = async (path, init) => {
    const method = init?.method ?? "GET";
    this.requests.push({ method, path, body: init?.body === undefined ? undefined : JSON.parse(init.body) });
    const reply = this.#replies.get(`${method} ${path}`) ?? { status: 404, body: { error: `No route ${method} ${path}` } };
    if (reply instanceof Error) throw reply;
    const response: HttpResponse = { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
    return response;
  };
}
