export interface GoogleDriveFileInfo {
  isDrive: boolean;
  fileId: string | null;
  isFolder: boolean;
}

export interface VideoEmbedInfo {
  provider: 'google_drive' | 'youtube' | 'vimeo' | 'direct' | 'invalid';
  embedUrl: string | null;
  fileId?: string;
  isFolder?: boolean;
}

export function extractGoogleDriveFileInfo(rawUrl: string): GoogleDriveFileInfo {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { isDrive: false, fileId: null, isFolder: false };

  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isDrive =
      host === 'drive.google.com' ||
      host.endsWith('.drive.google.com') ||
      host === 'docs.google.com';

    if (!isDrive) {
      return { isDrive: false, fileId: null, isFolder: false };
    }

    if (/\/folders\//i.test(u.pathname)) {
      return { isDrive: true, fileId: null, isFolder: true };
    }

    const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    if (fileMatch) {
      return { isDrive: true, fileId: fileMatch[1], isFolder: false };
    }

    const queryId = u.searchParams.get('id');
    if (queryId && /^[a-zA-Z0-9_-]{10,}$/.test(queryId)) {
      return { isDrive: true, fileId: queryId, isFolder: false };
    }

    return { isDrive: true, fileId: null, isFolder: false };
  } catch {
    return { isDrive: false, fileId: null, isFolder: false };
  }
}

export function getVideoEmbedInfo(rawUrl: string): VideoEmbedInfo {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { provider: 'invalid', embedUrl: null };

  const drive = extractGoogleDriveFileInfo(trimmed);
  if (drive.isDrive) {
    if (drive.isFolder || !drive.fileId) {
      return {
        provider: 'invalid',
        embedUrl: null,
        isFolder: drive.isFolder,
      };
    }
    return {
      provider: 'google_drive',
      embedUrl: `https://drive.google.com/file/d/${drive.fileId}/preview`,
      fileId: drive.fileId,
    };
  }

  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();

    if (host.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return { provider: 'youtube', embedUrl: `https://www.youtube.com/embed/${v}` };
      if (u.pathname.includes('/embed/')) return { provider: 'youtube', embedUrl: trimmed };
      const shortsMatch = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]+)/);
      if (shortsMatch) {
        return { provider: 'youtube', embedUrl: `https://www.youtube.com/embed/${shortsMatch[1]}` };
      }
    }

    if (host === 'youtu.be') {
      const id = u.pathname.replace('/', '').split('/')[0];
      if (id) return { provider: 'youtube', embedUrl: `https://www.youtube.com/embed/${id}` };
    }

    if (host.includes('vimeo.com')) {
      const segments = u.pathname.split('/').filter(Boolean);
      const id = segments[segments.length - 1];
      if (id && /^\d+$/.test(id)) {
        return { provider: 'vimeo', embedUrl: `https://player.vimeo.com/video/${id}` };
      }
    }

    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return { provider: 'direct', embedUrl: null };
    }
    return { provider: 'invalid', embedUrl: null };
  } catch {
    return { provider: 'invalid', embedUrl: null };
  }
}
