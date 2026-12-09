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

export async function uploadMyProfilePhoto(photo: File): Promise<UserResponse> {
  if (photo.size === 0 || photo.size > 5 * 1024 * 1024) {
    throw new AuthApiError({ statusCode: 400, message: 'Choose a JPEG, PNG or WebP photo smaller than 5 MB.' });
  }
  if (photo.type && !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
    throw new AuthApiError({ statusCode: 400, message: 'Choose a JPEG, PNG or WebP photo.' });
  }
  const form = new FormData();
  form.append('photo', photo);
  const response = await fetchWithAuth('/api/users/me/photo', { method: 'POST', body: form });
  if (!response.ok) throw new AuthApiError(await parseErrorResponse(response));
  const user = await response.json() as UserResponse;
  updateStoredUser(user);
  return user;
}
