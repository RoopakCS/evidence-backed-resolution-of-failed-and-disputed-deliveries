import { AuthApiError, parseErrorResponse } from './authApi.ts';

export async function parseApiResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new AuthApiError(await parseErrorResponse(response));
  }

  return (await response.json()) as T;
}
