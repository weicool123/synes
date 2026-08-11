
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowUpRight, ArrowDownLeft, RefreshCcw, Loader2, Calendar, Receipt } from 'lucide-react';
import { getTransactionHistory, TransactionRecord } from '../services/creditService';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const CreditHistoryModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const [history, setHistory] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // 每次打开弹窗，自动刷新数据
  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getTransactionHistory();
      setHistory(data);
    } catch (error) {
      console.error("加载明细失败", error);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  // 格式化时间辅助函数
  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleString('zh-CN', { 
      month: '2-digit', day: '2-digit', 
      hour: '2-digit', minute: '2-digit' 
    });
  };

  // 使用 createPortal 将弹窗渲染到 body 层级，确保位置正确
  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div className="bg-white dark:bg-gray-900 w-full max-w-lg rounded-2xl shadow-2xl flex flex-col max-h-[80vh] border border-gray-200 dark:border-gray-800 animate-in zoom-in-95 duration-200 overflow-hidden" onClick={e => e.stopPropagation()}>
        
        {/* 标题栏 */}
        <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50/80 dark:bg-gray-900/80 backdrop-blur-sm">
          <div className="flex items-center gap-2">
              <div className="p-1.5 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg text-indigo-600 dark:text-indigo-400">
                  <Receipt size={18} />
              </div>
              <h3 className="font-bold text-lg text-gray-900 dark:text-white">积分变动明细</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-full text-gray-500 dark:text-gray-400 transition-colors">
            <X size={20} />
          </button>
        </div>

        {/* 列表区域 */}
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar bg-gray-50 dark:bg-gray-950/50">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-gray-400 gap-3">
              <Loader2 className="animate-spin text-indigo-500" size={24} /> 
              <span className="text-xs">加载记录中...</span>
            </div>
          ) : history.length === 0 ? (
            <div className="py-16 text-center text-gray-400 text-sm flex flex-col items-center gap-3">
              <Calendar size={32} className="opacity-20" />
              暂无变动记录
            </div>
          ) : (
            <div className="space-y-2">
              {history.map((item) => {
                const isPositive = item.amount > 0;
                let icon = <ArrowDownLeft size={16} />;
                let bgColor = 'bg-orange-100 dark:bg-orange-900/20';
                let textColor = 'text-orange-600 dark:text-orange-400';

                if (item.type === 'recharge') {
                    icon = <ArrowUpRight size={16} />;
                    bgColor = 'bg-green-100 dark:bg-green-900/20';
                    textColor = 'text-green-600 dark:text-green-400';
                } else if (item.type === 'refund') {
                    icon = <RefreshCcw size={14} />;
                    bgColor = 'bg-blue-100 dark:bg-blue-900/20';
                    textColor = 'text-blue-600 dark:text-blue-400';
                }

                return (
                  <div key={item.id} className="flex justify-between items-center p-3 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl hover:shadow-sm hover:border-indigo-200 dark:hover:border-indigo-800 transition-all group">
                    
                    {/* 左侧：图标 + 描述 + 时间 */}
                    <div className="flex items-center gap-3.5 overflow-hidden">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${bgColor} ${textColor}`}>
                        {icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold text-gray-800 dark:text-gray-200 truncate pr-2" title={item.description}>
                          {item.description || (item.type === 'recharge' ? '充值' : '消费')}
                        </div>
                        <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                          {formatDate(item.created_at)}
                        </div>
                      </div>
                    </div>

                    {/* 右侧：金额 */}
                    <div className={`font-mono text-sm font-bold whitespace-nowrap px-2.5 py-1 rounded-md bg-gray-50 dark:bg-gray-800 ${isPositive ? 'text-green-600 dark:text-green-400' : 'text-orange-600 dark:text-orange-400'}`}>
                      {isPositive ? '+' : ''}{item.amount}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CreditHistoryModal;
