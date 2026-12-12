import type { Http } from "../croquemotel/croquemotel-gateway.ts";

/** What the game answered to each read, by path. */
export type GameAnswers = Readonly<Record<string, unknown>>;

/**
 * Remembers what the game answered last to each read: the search worker,
 * which cannot ask the game itself, reads the same hotel from it.
 *
 * @spec search.in-worker
 */
export class RecordingHttp {
  readonly #http: Http;
  readonly #answers = new Map<string, unknown>();

  constructor(http: Http) {
    this.#http = http;
  }

  readonly http: Http = async (path, init) => {
    const response = await this.#http(path, init);
    if (!isRead(init) || !response.ok) return response;
    const body = await response.json();
    this.#answers.set(path, body);
    return { ok: response.ok, status: response.status, json: async () => body };
  };

  answers(): GameAnswers {
    return Object.fromEntries(this.#answers);
  }
}

/** Answers every read as the game did, and refuses everything else. */
export function replayedHttp(answers: GameAnswers): Http {
  return async (path, init) => {
    const isRecorded = isRead(init) && path in answers;
    return { ok: isRecorded, status: isRecorded ? 200 : 404, json: async () => (isRecorded ? answers[path] : { error: `Not recorded: ${path}` }) };
  };
}

function isRead(init: Parameters<Http>[1]): boolean {
  return (init?.method ?? "GET") === "GET";
}
