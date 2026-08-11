
import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { ChevronRight, Zap } from 'lucide-react';

interface Banner {
  id: string;
  image_url: string;
  link_url?: string;
}

interface BannerCarouselProps {
  onRechargeRequest?: () => void;
}

const BannerCarousel: React.FC<BannerCarouselProps> = ({ onRechargeRequest }) => {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const loadBanners = async () => {
      // 生产环境关键：只拉取 is_active = true 的数据
      const { data } = await supabase
        .from('app_banners')
        .select('id, image_url, link_url')
        .eq('is_active', true)
        .order('sort_order', { ascending: false })
        .order('created_at', { ascending: false });

      if (data) setBanners(data);
    };
    loadBanners();
  }, []);

  // 自动播放逻辑
  useEffect(() => {
    if (banners.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex(prev => (prev + 1) % banners.length);
    }, 5000); // 5秒轮播
    return () => clearInterval(interval);
  }, [banners.length]);

  const handleClick = (e: React.MouseEvent, link?: string) => {
      if (!link) {
          e.preventDefault();
          return;
      }
      if (link === 'internal://recharge') {
          e.preventDefault();
          onRechargeRequest?.();
      }
      // Normal external links will proceed naturally via href
  };

  // 空状态不渲染
  if (banners.length === 0) return null;

  return (
    // 使用 aspect-ratio 占位，防止图片加载时页面跳动 (Layout Shift)
    // REMOVED SHADOW: shadow-sm hover:shadow-md transition-shadow
    <div className="relative w-full aspect-[2/1] md:aspect-[3/1] rounded-2xl overflow-hidden bg-gray-100 group mb-8">
      {banners.map((banner, index) => (
        <a
          key={banner.id}
          href={banner.link_url === 'internal://recharge' ? '#' : (banner.link_url || undefined)}
          target={banner.link_url === 'internal://recharge' ? undefined : "_blank"}
          rel="noreferrer"
          className={`absolute inset-0 w-full h-full transition-opacity duration-700 ease-in-out ${
            index === currentIndex ? 'opacity-100 z-10' : 'opacity-0 z-0'
          }`}
          onClick={(e) => handleClick(e, banner.link_url)}
          style={{ cursor: banner.link_url ? 'pointer' : 'default' }}
        >
          <img 
            src={banner.image_url} 
            alt="Banner" 
            className="w-full h-full object-cover"
            loading={index === 0 ? "eager" : "lazy"} // 首图预加载，其他懒加载
          />
          
          {/* 如果有链接，显示一个小提示图标 */}
          {banner.link_url && (
            <div className="absolute bottom-4 right-4 bg-white/90 text-black text-xs px-3 py-1.5 rounded-full flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity font-bold shadow-lg">
              {banner.link_url === 'internal://recharge' ? (
                  <>立即充值 <Zap size={12} className="text-orange-500 fill-orange-500"/></>
              ) : (
                  <>了解更多 <ChevronRight size={12}/></>
              )}
            </div>
          )}
        </a>
      ))}

      {/* 指示点 (只有多张图才显示) */}
      {banners.length > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex gap-1.5">
          {banners.map((_, idx) => (
            <button
              key={idx}
              onClick={(e) => { e.preventDefault(); setCurrentIndex(idx); }}
              className={`h-1.5 rounded-full transition-all shadow-sm ${
                idx === currentIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default BannerCarousel;
