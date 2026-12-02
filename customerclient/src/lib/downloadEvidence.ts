import type { EvidenceAttachment } from '../types/chat';

export async function downloadEvidence(image: EvidenceAttachment, signal?: AbortSignal): Promise<void> {
  const url = new URL(image.url);
  if (url.protocol !== 'https:' || url.username || url.password
    || !['api.cloudinary.com', 'res.cloudinary.com'].includes(url.hostname)) throw new Error('Invalid image URL');
  const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string, string>)[image.mediaType];
  if (!extension) throw new Error('Unsupported image type');
  // This deliberately bypasses the authenticated API client; never send the portal JWT.
  const response = await fetch(url.href, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  if (!response.ok) throw new Error('Image download failed');
  const blob = await response.blob();
  if (!blob.size || (blob.type && !blob.type.startsWith('image/') && blob.type !== 'application/octet-stream'))
    throw new Error('The response is not an image');
  signal?.throwIfAborted();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `docket-evidence-${image.evidenceId.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80) || 'image'}.${extension}`;
  try {
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Allow the browser to start saving before releasing the temporary object URL.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
