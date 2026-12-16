import { useCallback, useEffect, useState } from 'react';

export class ApiFailure extends Error {
  code: string;
  status: number;

  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

let onSignedOut = () => {};

/** The shop the platform owner is working on. Staff are always in their own shop. */
let pickedShop = '';
export const pickShop = (id: string) => {
  pickedShop = id;
};
export const setSignedOutHandler = (handler: () => void) => {
  onSignedOut = handler;
};

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(`/admin/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body && !isForm ? { 'content-type': 'application/json' } : {}),
      ...(pickedShop ? { 'x-shop-id': pickedShop } : {}),
    },
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') onSignedOut();
    throw new ApiFailure(data?.error ?? 'server_error', response.status);
  }
  return data as T;
}

/** Loads a resource, and reloads it whenever `path` changes or `reload` is called. */
export function useResource<T = any>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    return api<T>(path).then(
      (result) => {
        setData(result);
        setError(null);
      },
      (failure: ApiFailure) => setError(failure.code),
    );
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}
