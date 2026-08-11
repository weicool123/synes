
import { useState, useEffect } from 'react';
import { cloudService } from '../services/cloudService';

export const useAssetUrl = (pathOrUrl: string | undefined | null) => {
  const [resolvedUrl, setResolvedUrl] = useState<string>('');

  useEffect(() => {
    let isMounted = true;

    const resolve = async () => {
      // 0. Reset if input is empty
      if (!pathOrUrl) {
        if (isMounted) setResolvedUrl('');
        return;
      }

      // 1. If it's already a usable URL (Blob/Http/Data), use it directly
      if (pathOrUrl.startsWith('blob:') || pathOrUrl.startsWith('http') || pathOrUrl.startsWith('data:')) {
        if (isMounted) setResolvedUrl(pathOrUrl);
        return;
      }

      // 2. If it is a Key (Storage Path), try to resolve via cloudService
      // This handles IndexedDB caching and Presigned URL fetching
      try {
        const url = await cloudService.resolveAssetUrl(pathOrUrl);
        if (isMounted && url) {
            setResolvedUrl(url);
        }
      } catch (e) {
        console.error("[useAssetUrl] Resolution failed:", e);
        // Keep empty string on error so SmartImage shows placeholder or error state
      }
    };

    resolve();

    return () => { isMounted = false; };
  }, [pathOrUrl]);

  return resolvedUrl;
};
