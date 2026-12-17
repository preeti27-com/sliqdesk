import axios, { isAxiosError } from 'axios';

/** An error the UI can show as is. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Validation messages by field name. */
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

interface ErrorBody {
  error?: { code: string; message: string; details?: { field: string; message: string }[] };
}

const client = axios.create({ baseURL: '/api', timeout: 15_000 });

let onSessionEnded: () => void = () => undefined;
/** Called when any request finds that the session is no longer valid. */
export const setSessionEndedHandler = (handler: () => void) => {
  onSessionEnded = handler;
};

client.interceptors.response.use(undefined, (error: unknown) => {
  if (!isAxiosError<ErrorBody>(error) || !error.response) {
    throw new ApiError(
      0,
      'NETWORK',
      'Could not reach SliqDesk. Check your connection and try again.',
    );
  }
  const { status, data } = error.response;
  const body = data?.error;
  if (status === 401 && body?.code !== 'INVALID_CREDENTIALS') onSessionEnded();
  const fields: Record<string, string> = {};
  for (const detail of body?.details ?? []) fields[detail.field] ??= detail.message;
  throw new ApiError(
    status,
    body?.code ?? 'UNKNOWN',
    body?.message ?? 'Something went wrong. Please try again.',
    fields,
  );
});

type Params = Record<string, string | number | boolean | undefined>;
interface Envelope<T, M> {
  data: T;
  meta: M;
}

export const api = {
  get: async <T>(path: string, params?: Params) =>
    (await client.get<Envelope<T, undefined>>(path, { params })).data.data,
  /** For list endpoints: returns the rows together with their paging details. */
  list: async <T, M>(path: string, params?: Params) =>
    (await client.get<Envelope<T[], M>>(path, { params })).data,
  post: async <T>(path: string, body?: object) =>
    (await client.post<Envelope<T, undefined>>(path, body)).data.data,
  patch: async <T>(path: string, body?: object) =>
    (await client.patch<Envelope<T, undefined>>(path, body)).data.data,
  delete: async <T>(path: string) => (await client.delete<Envelope<T, undefined>>(path)).data.data,
};

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.';
export const fieldErrors = (error: unknown) => (error instanceof ApiError ? error.fields : {});
