
import React, { useState, useEffect } from 'react';
import { useAssetUrl } from '../hooks/useAssetUrl';
import { cloudService } from '../services/cloudService';
import { Loader2, Video, AlertCircle } from 'lucide-react';

interface SmartVideoProps extends React.VideoHTMLAttributes<HTMLVideoElement> {
  src?: string;
}

export const SmartVideo: React.FC<SmartVideoProps> = ({ src, className, ...props }) => {
  const initialResolvedUrl = useAssetUrl(src);
  
  const [currentSrc, setCurrentSrc] = useState<string>('');
  const [hasError, setHasError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryAttempted, setRetryAttempted] = useState(false);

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

      if (!retryAttempted && !isRetrying) {
          console.log(`[SmartVideo] Video failed to load, attempting refresh for: ${src}`);
          setIsRetrying(true);
          setRetryAttempted(true);
          
          try {
              const refreshedUrl = await cloudService.resolveAssetUrl(src, true);
              if (refreshedUrl) {
                  setCurrentSrc(refreshedUrl);
                  setHasError(false); 
              } else {
                  setHasError(true);
              }
          } catch (e) {
              console.error("[SmartVideo] Retry failed:", e);
              setHasError(true);
          } finally {
              setIsRetrying(false);
          }
      } else {
          setHasError(true);
      }
  };

  // Case 1: No Source
  if (!src) {
      return (
          <div className={`flex items-center justify-center bg-gray-100 dark:bg-gray-800 text-gray-300 dark:text-gray-600 ${className}`}>
              <Video size={32} />
          </div>
      );
  }

  // Case 2: Loading
  if ((!currentSrc && !hasError) || isRetrying) {
      return (
          <div className={`flex flex-col items-center justify-center bg-black text-gray-500 gap-3 ${className}`}>
              <Loader2 size={24} className="animate-spin opacity-50" />
              <span className="text-[10px]">{isRetrying ? "Restoring Asset..." : "Loading Cloud Asset..."}</span>
          </div>
      );
  }

  // Case 3: Error
  if (hasError) {
      return (
          <div className={`flex flex-col items-center justify-center bg-black text-gray-600 gap-2 ${className}`}>
              <AlertCircle size={24} className="opacity-50" />
              <span className="text-[10px]">Asset Unavailable</span>
          </div>
      );
  }

  // Case 4: Render Video
  return (
    <video 
        src={currentSrc} 
        className={className} 
        onError={handleError}
        {...props} 
    />
  );
};
