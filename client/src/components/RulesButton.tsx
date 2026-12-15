import { createContext, useContext } from 'react';
import { BookOpen } from 'lucide-react';

export const RulesContext = createContext<(open: boolean) => void>(() => {});

export function RulesButton({ home = false }: { home?: boolean }) {
  const setOpen = useContext(RulesContext);
  return (
    <button
      type="button"
      className={home ? 'rules-fab' : 'rules-inline'}
      onClick={() => setOpen(true)}
      title="查看完整游戏规则"
      aria-label="查看游戏规则"
      aria-haspopup="dialog"
    >
      <span className="rules-fab-inner">
        <BookOpen size={16} />
        <span className="rules-fab-text">游戏规则</span>
      </span>
    </button>
  );
}
