import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Compass,
  FlaskConical,
  Hash,
  Headphones,
  Home,
  Menu,
  MessageCircleQuestion,
  Moon,
  Presentation,
  Quote,
  SpellCheck,
  Sun,
  X,
} from 'lucide-react';
import { Engine } from './core/engine';
import { setPreferredVoice } from './utils/tts';
import { GrammarPage } from './pages/GrammarPage';
import { GuidePage } from './pages/GuidePage';
import { HomePage } from './pages/HomePage';
import { ListeningPage } from './pages/ListeningPage';
import { NumbersPage } from './pages/NumbersPage';
import { PresentPage } from './pages/PresentPage';
import { QAPage } from './pages/QAPage';
import { SentencePage } from './pages/SentencePage';
import { StatsPage } from './pages/StatsPage';
import { VocabPage } from './pages/VocabPage';

export type PageId = 'home' | 'guide' | 'vocab' | 'grammar' | 'sentences' | 'numbers' | 'listening' | 'present' | 'qa' | 'stats';

const NAV_GROUPS: { title: string; items: { id: PageId; label: string; icon: typeof Home }[] }[] = [
  {
    title: 'はじめに',
    items: [
      { id: 'home', label: 'ホーム', icon: Home },
      { id: 'guide', label: '学習ガイド', icon: Compass },
    ],
  },
  {
    title: '積み上げる',
    items: [
      { id: 'vocab', label: '単語', icon: BookOpen },
      { id: 'grammar', label: '文法', icon: SpellCheck },
      { id: 'sentences', label: '例文・フレーズ', icon: Quote },
      { id: 'numbers', label: '数字・記号の読み方', icon: Hash },
    ],
  },
  {
    title: '聞く・話す',
    items: [
      { id: 'listening', label: '研究発表リスニング', icon: Headphones },
      { id: 'present', label: '発表練習', icon: Presentation },
      { id: 'qa', label: '質疑応答', icon: MessageCircleQuestion },
    ],
  },
  {
    title: '記録',
    items: [{ id: 'stats', label: '記録・設定', icon: BarChart3 }],
  },
];

const PAGE_KEY = 'research_english_page';

export function App({ engine: injected }: { engine?: Engine } = {}) {
  const engine = useMemo(() => injected ?? new Engine(), [injected]);
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState<PageId>(() => {
    try {
      const p = window.sessionStorage.getItem(PAGE_KEY) as PageId | null;
      return p && NAV_GROUPS.some((g) => g.items.some((i) => i.id === p)) ? p : 'home';
    } catch {
      return 'home';
    }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('research_english_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('research_english_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const bump = () => setVersion((v) => v + 1);
  const navigate = (id: PageId) => {
    setPage(id);
    setMenuOpen(false);
    try {
      window.sessionStorage.setItem(PAGE_KEY, id);
    } catch {
      // ignore
    }
    window.scrollTo?.(0, 0);
  };

  const dueByPage = useMemo(() => {
    return {
      vocab: engine.stats('vocab').due,
      grammar: engine.stats('grammar').due,
      sentences: engine.stats('sentence').due + engine.stats('phrase').due,
      numbers: engine.stats('reading').due,
      qa: engine.stats('qa').due,
    } as Partial<Record<PageId, number>>;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, version]);

  // 設定で選んだ読み上げの声を反映（毎回の描画で最新の設定に合わせる）
  setPreferredVoice(engine.settings().voice);

  const props = { engine, version, onDataChanged: bump };

  return (
    <div className="app-shell">
      <header className="mobile-header">
        <button type="button" className="btn btn-sm" onClick={() => setMenuOpen((o) => !o)} aria-label="メニュー">
          {menuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
        <strong style={{ fontSize: '0.95rem' }}>研究英語トレーナー</strong>
        <button type="button" className="btn btn-sm" onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))} aria-label="テーマ切替">
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </header>

      <div className={`mobile-backdrop ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)} />

      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">
            <FlaskConical size={18} />
          </div>
          <div>
            <div className="brand-title">研究英語トレーナー</div>
            <div className="brand-sub">基礎 → 金属組織制御の研究発表</div>
          </div>
        </div>

        {NAV_GROUPS.map((grp) => (
          <div className="nav-group" key={grp.title}>
            <div className="nav-group-title">{grp.title}</div>
            {grp.items.map((item) => {
              const Icon = item.icon;
              const due = dueByPage[item.id] ?? 0;
              return (
                <button key={item.id} type="button" className={`nav-btn ${page === item.id ? 'active' : ''}`} onClick={() => navigate(item.id)}>
                  <Icon size={17} />
                  <span>{item.label}</span>
                  {due > 0 && <span className="nav-badge">{due}</span>}
                </button>
              );
            })}
          </div>
        ))}

        <div className="sidebar-footer">
          <span className="muted" style={{ fontSize: '0.75rem' }}>記録はこの端末に保存</span>
          <button type="button" className="btn btn-sm" onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))} title="ライト / ダーク切替">
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </aside>

      <main className="main-content">
        {page === 'home' && <HomePage engine={engine} version={version} onNavigate={navigate} />}
        {page === 'guide' && <GuidePage />}
        {page === 'vocab' && <VocabPage {...props} />}
        {page === 'grammar' && <GrammarPage {...props} />}
        {page === 'sentences' && <SentencePage {...props} />}
        {page === 'numbers' && <NumbersPage {...props} />}
        {page === 'listening' && <ListeningPage {...props} />}
        {page === 'present' && <PresentPage {...props} />}
        {page === 'qa' && <QAPage {...props} />}
        {page === 'stats' && <StatsPage {...props} />}
      </main>
    </div>
  );
}
