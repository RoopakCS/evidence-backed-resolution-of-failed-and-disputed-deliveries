import { useEffect, useState } from 'react';
import { fetchWithAuth } from '../api/authApi';

export function useProfilePhoto(version?: string | null, userId?: string) {
  const key = `${userId ?? ''}:${version ?? ''}`;
  const [photo, setPhoto] = useState<{ key: string; url: string }>();
  useEffect(() => {
    setPhoto(undefined);
    if (!version) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    let active = true;
    void (async () => {
      try {
        const response = await fetchWithAuth(`/api/users/me/photo?v=${encodeURIComponent(version)}`, { signal: controller.signal });
        if (!response.ok) return;
        const blob = await response.blob();
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPhoto({ key, url: objectUrl });
      } catch { /* Keep the initials fallback when offline or storage is unavailable. */ }
    })();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [version, key]);
  return photo?.key === key ? photo.url : undefined;
}
