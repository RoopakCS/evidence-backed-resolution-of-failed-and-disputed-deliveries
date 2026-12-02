import type { Evidence } from '../types/deliveryAttempt';

export async function getAvailableEvidence(items: Evidence[]): Promise<Evidence[]> {
  // The evidence endpoint issues a download URL only after confirmation/hash verification.
  const candidates = items.filter(item => {
    if (!item.downloadUrl || !/^[a-f0-9]{64}$/i.test(item.contentHash)
      || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(item.mediaType)) return false;
    try {
      const url = new URL(item.downloadUrl);
      return url.protocol === 'https:' && !url.username && !url.password
        && ['api.cloudinary.com', 'res.cloudinary.com'].includes(url.hostname);
    } catch { return false; }
  });
  const loaded = await Promise.all(candidates.map(item => new Promise<boolean>(resolve => {
    const image = new Image();
    const finish = (available: boolean) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(available);
    };
    const timer = setTimeout(() => finish(false), 10000);
    image.onload = () => finish(image.naturalWidth > 0);
    image.onerror = () => finish(false);
    image.referrerPolicy = 'no-referrer';
    // Browser image loading sends no application Authorization header.
    image.src = item.downloadUrl!;
  })));
  return candidates.filter((_, index) => loaded[index]);
}
