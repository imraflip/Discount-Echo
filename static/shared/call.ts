import { invoke } from '@forge/bridge';
import type { PanelApi, RegisterApi, Result } from '../../src/shared/api';
import { decode, encode } from '../../src/shared/codec';

type Api = PanelApi & RegisterApi;

/** Calls a server function. It never throws: a lost connection comes back as a failed result. */
export async function call<K extends keyof Api>(name: K, input: Api[K]['in']): Promise<Result<Api[K]['out']>> {
  try {
    const answer = await invoke(name, encode(input) as Record<string, unknown>);
    return decode(answer) as Result<Api[K]['out']>;
  } catch {
    return {
      ok: false,
      code: 'SERVER_ERROR',
      message: 'Discount Echo could not reach the server. Check your connection, then try again.',
    };
  }
}

export type Failure = Extract<Result<never>, { ok: false }>;
