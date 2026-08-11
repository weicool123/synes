
import React, { useState, useEffect } from 'react';
import { useAssetUrl } from '../hooks/useAssetUrl';
import { cloudService } from '../services/cloudService';
import { Loader2, Image as ImageIcon, RefreshCw } from 'lucide-react';

interface SmartImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string;
  fallbackSrc?: string; // Optional static fallback if resolution fails
}

export const SmartImage: React.FC<SmartImageProps> = ({ src, fallbackSrc, className, alt, style, ...props }) => {
  // Use hook for initial resolution
  const initialResolvedUrl = useAssetUrl(src);
  
  // Local state to handle retries and final URL
  const [currentSrc, setCurrentSrc] = useState<string>('');
  const [hasError, setHasError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryAttempted, setRetryAttempted] = useState(false);

  // Sync with hook result initially or when src changes
  useEffect(() => {
      if (initialResolvedUrl) {
          setCurrentSrc(initialResolvedUrl);
          setHasError(false);
          setRetryAttempted(false);
          setIsRetrying(false);
      }
  }, [initialResolvedUrl, src]);

  const handleError = async () => {
      if (!src) {
          setHasError(true);
          return;
      }

      // If we haven't tried to refresh yet, try once
      if (!retryAttempted && !isRetrying) {
          console.log(`[SmartImage] Image failed to load, attempting refresh for: ${src}`);
          setIsRetrying(true);
          setRetryAttempted(true);
          
          try {
              // Force refresh from Cloud/DB (Bypass memory cache)
              const refreshedUrl = await cloudService.resolveAssetUrl(src, true);
              if (refreshedUrl) {
                  setCurrentSrc(refreshedUrl);
                  // Reset error since we have a new URL to try
                  setHasError(false); 
              } else {
                  setHasError(true);
              }
          } catch (e) {
              console.error("[SmartImage] Retry failed:", e);
              setHasError(true);
          } finally {
              setIsRetrying(false);
          }
      } else {
          // Already retried or currently retrying, mark as final error
          setHasError(true);
      }
  };

  // Case 1: No Source
  if (!src) {
      if (fallbackSrc) return <img src={fallbackSrc} className={className} alt={alt} style={style} {...props} />;
      return (
          <div className={`flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-300 dark:text-gray-600 ${className}`} style={style}>
              <ImageIcon size={20} />
          </div>
      );
  }

  // Case 2: Loading (Initial or Retry)
  if ((!currentSrc && !hasError) || isRetrying) {
      return (
          <div className={`flex items-center justify-center bg-gray-200 dark:bg-gray-800 text-gray-400 animate-pulse ${className}`} style={style}>
              <Loader2 size={20} className="animate-spin opacity-50" />
          </div>
      );
  }

  // Case 3: Final Error
  if (hasError) {
       if (fallbackSrc) return <img src={fallbackSrc} className={className} alt={alt} style={style} {...props} />;
       return (
           <div className={`flex flex-col items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-400 gap-1 ${className}`} style={style} title="Image Failed">
               <ImageIcon size={24} className="opacity-50" />
               {/* Optional manual retry button if critical? For now keeping it simple */}
           </div>
       );
  }

  // Case 4: Render Image
  return (
    <img 
        src={currentSrc} 
        className={className} 
        alt={alt} 
        style={style}
        onError={handleError}
        {...props} 
    />
  );
};
