
import React from 'react';

interface LogoProps {
  size?: 'small' | 'medium' | 'large';
  showSlogan?: boolean;
  className?: string;
  language?: 'en' | 'zh';
}

const Logo: React.FC<LogoProps> = ({ size = 'medium', showSlogan = false, className = '', language = 'en' }) => {
  // Size config
  const dims = {
    small: { icon: 24, text: 'text-lg', sub: 'text-[10px]', gap: 'gap-2' },
    medium: { icon: 32, text: 'text-xl', sub: 'text-xs', gap: 'gap-3' },
    large: { icon: 48, text: 'text-3xl', sub: 'text-sm', gap: 'gap-4' },
  };

  const current = dims[size];

  // Dynamic Styles based on Language
  const highlightClass = "font-black text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-pink-500";
  const mutedClass = "font-bold text-gray-500 dark:text-gray-400";

  // Synes always highlighted, '通感' highlighted only in ZH
  const enStyle = highlightClass; 
  const zhStyle = language === 'zh' ? highlightClass : mutedClass;

  return (
    <div className={`flex items-center ${current.gap} select-none ${className}`}>
      {/* Icon Graphic */}
      <div className="relative flex items-center justify-center shrink-0">
        <svg
          width={current.icon}
          height={current.icon}
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="drop-shadow-sm"
        >
          <defs>
            <linearGradient id="synes-gradient" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6366f1" /> {/* Indigo-500 */}
              <stop offset="50%" stopColor="#a855f7" /> {/* Purple-500 */}
              <stop offset="100%" stopColor="#ec4899" /> {/* Pink-500 */}
            </linearGradient>
          </defs>
          
          {/* Subtle Outer Ring for "Circle" feel */}
          <circle cx="24" cy="24" r="22" stroke="url(#synes-gradient)" strokeWidth="1.5" className="opacity-20" />

          {/* 
             Stylized 'S' Logo Path 
             Flows from top-right to bottom-left forming a dynamic S shape
          */}
          <path
            d="M 34 11 C 28 5 12 7 12 17 C 12 27 36 25 36 35 C 36 45 20 47 14 41"
            stroke="url(#synes-gradient)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            className="drop-shadow-md"
          />
          
          {/* Accents/Sparkles */}
          <circle cx="36" cy="10" r="2" fill="white" className="opacity-60" />
          <circle cx="12" cy="42" r="2" fill="white" className="opacity-60" />

        </svg>
      </div>

      {/* Text Branding */}
      <div className="flex flex-col justify-center leading-none">
        <div className="flex items-baseline gap-2 transition-all duration-300">
          {/* Primary: Synes (Left, Big) - ALWAYS Highlighted */}
          <h1 className={`tracking-tight transition-colors duration-300 ${current.text} ${enStyle}`}>
            Synes
          </h1>
          {/* Secondary: Chinese (Right, Small) - Highlighted if ZH */}
          <span className={`transition-colors duration-300 ${size === 'small' ? 'text-xs' : 'text-sm'} ${zhStyle}`}>
            通感
          </span>
        </div>
        {showSlogan && (
          <p className={`text-gray-500 dark:text-gray-400 font-medium tracking-wide mt-0.5 ${current.sub}`}>
            {language === 'zh' ? '让思想可见' : 'Make thoughts visible'}
          </p>
        )}
      </div>
    </div>
  );
};

export default Logo;
