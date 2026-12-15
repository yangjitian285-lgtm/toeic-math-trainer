import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Brain,
  CalendarPlus,
  ClipboardList,
  GraduationCap,
  Map as MapIcon,
  Menu,
  Mic,
  Moon,
  Settings,
  Sigma,
  Sun,
  Timer,
  TrendingUp,
  X,
} from 'lucide-react';
import { createDrillSession, type DrillSessionState } from './components/DrillRunner';
import type { ItemTypeKey, TrainingKind } from './math/config';
import { Engine } from './math/engine';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DiagnosticPage } from './pages/DiagnosticPage';
import { DrillPage } from './pages/DrillPage';
import { LogPage } from './pages/LogPage';
import { MockPage } from './pages/MockPage';
import { StrategyPage, type StrategyNav } from './pages/StrategyPage';
import { TrainingPage } from './pages/TrainingPage';
import { NotebookPage } from './pages/NotebookPage';
import { SettingsPage } from './pages/SettingsPage';
import { TheoryPage } from './pages/TheoryPage';
import { WordlistPage } from './pages/WordlistPage';

type PageId =
  | 'dashboard'
  | 'strategy'
  | 'drill'
  | 'training'
  | 'mock'
  | 'diagnostic'
  | 'notebook'
  | 'wordlist'
  | 'log'
  | 'analytics'
  | 'settings'
  | 'theory';

const NAV_GROUPS: {
  title: string;
  items: { id: PageId; label: string; icon: typeof Activity }[];
}[] = [
  {
    title: '学習',
    items: [
      { id: 'dashboard', label: 'ダッシュボード', icon: TrendingUp },
      { id: 'strategy', label: '攻略ロードマップ', icon: MapIcon },
      { id: 'drill', label: '学習ドリル', icon: GraduationCap },
      { id: 'training', label: 'トレーニング', icon: Mic },
      { id: 'mock', label: 'ミニ模試', icon: Timer },
      { id: 'diagnostic', label: '実力診断 (CAT)', icon: Brain },
      { id: 'notebook', label: '間違いノート', icon: ClipboardList },
      { id: 'wordlist', label: '単語帳', icon: BookOpen },
    ],
  },
  {
    title: '記録と分析',
    items: [
      { id: 'log', label: '学習記録・模試', icon: CalendarPlus },
      { id: 'analytics', label: 'データ分析', icon: BarChart3 },
    ],
  },
  {
    title: 'その他',
    items: [
      { id: 'settings', label: '設定・データ', icon: Settings },
      { id: 'theory', label: '数理モデル解説', icon: Sigma },
    ],
  },
];

export function App() {
  const engine = useMemo(() => new Engine(), []);
  const [version, setVersion] = useState(0);
  const [page, setPage] = useState<PageId>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);

  const [drillMode, setDrillMode] = useState<ItemTypeKey | 'review'>('vocab');
  const [drillSession, setDrillSession] = useState<DrillSessionState | null>(null);
  const [diagSession, setDiagSession] = useState<DrillSessionState | null>(null);
  const [noteSession, setNoteSession] = useState<DrillSessionState | null>(null);
  const [mockSession, setMockSession] = useState<DrillSessionState | null>(null);
  const [trainingTab, setTrainingTab] = useState<TrainingKind>('dictation');

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('toeic_theme');
      if (saved === 'dark' || saved === 'light') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('toeic_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const bump = () => setVersion((v) => v + 1);

  const totalDue = useMemo(() => {
    const due = engine.dueCounts(Date.now() / 86400000);
    return Object.values(due).reduce((a, b) => a + b, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, version]);

  const launchDrillFromDashboard = (mode: ItemTypeKey | 'review') => {
    setDrillMode(mode);
    const units = engine.buildSession(mode);
    if (units.length > 0) {
      setDrillSession(createDrillSession(mode, units));
    }
    setPage('drill');
    setMenuOpen(false);
  };

  const navigate = (id: PageId) => {
    setPage(id);
    setMenuOpen(false);
  };

  const launchTraining = (kind: TrainingKind) => {
    setTrainingTab(kind);
    setPage('training');
    setMenuOpen(false);
  };

  const strategyNavigate = (nav: StrategyNav) => {
    if (nav.page === 'training') launchTraining(nav.tab);
    else if (nav.page === 'drill') {
      setDrillMode(nav.mode);
      setPage('drill');
    } else navigate(nav.page);
  };

  const nQuestions = useMemo(() => Object.keys(engine.items).length, [engine]);

  return (
    <div className="app-shell">
      {/* Mobile Header */}
      <header className="mobile-header">
        <button type="button" className="btn btn-sm" onClick={() => setMenuOpen((o) => !o)} aria-label="メニュー">
          {menuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
        <strong style={{ fontSize: '0.95rem' }}>TOEIC 数理最適化トレーナー</strong>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          aria-label="テーマ切替"
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </header>

      <div className={`mobile-backdrop ${menuOpen ? 'open' : ''}`} onClick={() => setMenuOpen(false)} />

      {/* Sidebar */}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">
            <TrendingUp size={18} />
          </div>
          <div>
            <div className="brand-title">TOEIC 数理トレーナー</div>
            <div className="brand-sub">IRT × FSRS × Kalman</div>
          </div>
        </div>

        {NAV_GROUPS.map((grp) => (
          <div className="nav-group" key={grp.title}>
            <div className="nav-group-title">{grp.title}</div>
            {grp.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-btn ${page === item.id ? 'active' : ''}`}
                  onClick={() => navigate(item.id)}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                  {item.id === 'drill' && totalDue > 0 && <span className="nav-badge">{totalDue}</span>}
                </button>
              );
            })}
          </div>
        ))}

        <div className="sidebar-footer">
          <span className="muted" style={{ fontSize: '0.75rem' }}>ローカル保存 (全{nQuestions}問)</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title="ライト / ダーク切替"
          >
            {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </aside>

      {/* Main Page View */}
      <main className="main-content">
        {page === 'dashboard' && (
          <DashboardPage
            engine={engine}
            onLaunchDrill={launchDrillFromDashboard}
            onLaunchTraining={launchTraining}
            onOpenStrategy={() => navigate('strategy')}
          />
        )}
        {page === 'strategy' && <StrategyPage engine={engine} onNavigate={strategyNavigate} />}
        {page === 'training' && <TrainingPage engine={engine} onDataChanged={bump} initialTab={trainingTab} />}
        {page === 'mock' && (
          <MockPage engine={engine} session={mockSession} onUpdateSession={setMockSession} onDataChanged={bump} />
        )}
        {page === 'drill' && (
          <DrillPage
            engine={engine}
            session={drillSession}
            onUpdateSession={setDrillSession}
            defaultMode={drillMode}
            onModeChange={setDrillMode}
            onDataChanged={bump}
          />
        )}
        {page === 'diagnostic' && (
          <DiagnosticPage
            engine={engine}
            session={diagSession}
            onUpdateSession={setDiagSession}
            onDataChanged={bump}
          />
        )}
        {page === 'notebook' && (
          <NotebookPage
            engine={engine}
            session={noteSession}
            onUpdateSession={setNoteSession}
            onDataChanged={bump}
          />
        )}
        {page === 'wordlist' && <WordlistPage engine={engine} version={version} />}
        {page === 'log' && <LogPage engine={engine} onDataChanged={bump} />}
        {page === 'analytics' && <AnalyticsPage engine={engine} onDataChanged={bump} />}
        {page === 'settings' && <SettingsPage engine={engine} onDataChanged={bump} />}
        {page === 'theory' && <TheoryPage />}
      </main>
    </div>
  );
}
