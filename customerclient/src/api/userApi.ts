import { AuthApiError, fetchWithAuth, parseErrorResponse, updateStoredUser } from './authApi';
import type { UpdateProfileRequest, UserResponse } from '../types/auth';

export async function getMyProfile(): Promise<UserResponse> {
  const response = await fetchWithAuth('/api/users/me', {
    method: 'GET',
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorResponse(response));
  }

  const user = (await response.json()) as UserResponse;
  updateStoredUser(user);
  return user;
}

export async function updateMyProfile(payload: UpdateProfileRequest): Promise<UserResponse> {
  const response = await fetchWithAuth('/api/users/me', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new AuthApiError(await parseErrorResponse(response));
  }

  const user = (await response.json()) as UserResponse;
  updateStoredUser(user);
  return user;
}
