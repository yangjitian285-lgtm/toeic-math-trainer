import { BookOpen, Flame, Headphones, Hash, MessageCircleQuestion, Presentation, Quote, SpellCheck, Target } from 'lucide-react';
import { SpeakIcon } from '../components/speech';
import { CONTENT, STAGES, STAGE_BY_KEY } from '../core/content';
import { daysBetween, todayStr, type Engine } from '../core/engine';
import { hashString } from '../utils/tts';
import type { PageId } from '../App';

interface Props {
  engine: Engine;
  version: number;
  onNavigate: (p: PageId) => void;
}

export function HomePage({ engine, onNavigate }: Props) {
  const s = engine.settings();
  const today = engine.todayMinutes();
  const goal = s.goalMinutes;
  const streak = engine.streak();
  const totalDue = engine.totalDue();
  const cur = engine.currentStage();
  const daysToTalk = s.talkDate ? daysBetween(todayStr(), s.talkDate) : null;

  const vocab = engine.stats('vocab', s.focus);
  const sent = engine.stats('sentence');
  const phr = engine.stats('phrase');
  const gram = engine.stats('grammar');
  const read = engine.stats('reading');
  const qa = engine.stats('qa');
  const nextTalk = CONTENT.talks.find((t) => engine.practices('listening', t.id).length === 0);
  const slidesDone = CONTENT.presentation.slides.filter((sl) => engine.practices('speaking', sl.id).length > 0).length;

  const phraseOfDay = CONTENT.phrases[hashString(todayStr()) % CONTENT.phrases.length];

  const menu: { icon: typeof BookOpen; title: string; detail: string; page: PageId; badge?: number }[] = [
    {
      icon: BookOpen,
      title: '単語（基礎 + 研究語彙を交互に）',
      detail: `復習 ${vocab.due} 語 ・ 新出あと ${engine.newRemaining('vocab')} 語（現在のおすすめ段階: ${STAGE_BY_KEY[cur].short}）`,
      page: 'vocab',
      badge: vocab.due,
    },
    {
      icon: Quote,
      title: '論文の例文・発表フレーズで瞬間英作文',
      detail: `復習 ${sent.due + phr.due} ・ 未学習 ${sent.total - sent.seen + phr.total - phr.seen}`,
      page: 'sentences',
      badge: sent.due + phr.due,
    },
    {
      icon: SpellCheck,
      title: '文法（研究の英文で 10 問）',
      detail: `復習 ${gram.due} ・ 解いた ${gram.seen}/${gram.total}`,
      page: 'grammar',
      badge: gram.due,
    },
    {
      icon: Hash,
      title: '数字・単位・記号を英語で読む',
      detail: `復習 ${read.due} ・ 学習済み ${read.seen}/${read.total}`,
      page: 'numbers',
      badge: read.due,
    },
    {
      icon: Headphones,
      title: '研究発表リスニング',
      detail: nextTalk ? `次: Lv.${nextTalk.level} ${nextTalk.title_ja}` : 'すべて 1 回以上聞きました。シャドーイング・ディクテーションで仕上げ',
      page: 'listening',
    },
    {
      icon: Presentation,
      title: '発表練習（模範原稿 → 自分の原稿）',
      detail: `日→英で練習したスライド ${slidesDone}/${CONTENT.presentation.slides.length}${daysToTalk !== null && daysToTalk >= 0 ? ` ・ 発表まであと ${daysToTalk} 日` : ''}`,
      page: 'present',
    },
    {
      icon: MessageCircleQuestion,
      title: '質疑応答（聞いて答える）',
      detail: `復習 ${qa.due} ・ 練習済み ${qa.seen}/${qa.total}`,
      page: 'qa',
      badge: qa.due,
    },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">ホーム</h1>
          <div className="page-caption">基礎英語から、積層造形 HfMoNbTaTi 耐火高エントロピー合金の熱処理・組織変化の研究発表まで</div>
        </div>
      </div>

      <div className="grid grid-kpi" style={{ marginBottom: 16 }}>
        <div className="kpi-card">
          <div className="kpi-label"><Target size={14} /> 今日の学習</div>
          <div className="kpi-value">{Math.round(today)} <span className="kpi-unit">/ {goal} 分</span></div>
          <div className="prog-track" style={{ height: 6, marginTop: 6 }}>
            <div className="prog-fill" style={{ width: `${Math.min(100, (today / Math.max(goal, 1)) * 100)}%` }} />
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label"><Flame size={14} /> 連続学習</div>
          <div className="kpi-value">{streak} <span className="kpi-unit">日</span></div>
          <div className="kpi-sub">累計 {engine.activeDays()} 日 ・ {Math.round(engine.totalMinutes() / 60 * 10) / 10} 時間</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">復習待ち（全体）</div>
          <div className="kpi-value">{totalDue}</div>
          <div className="kpi-sub">忘れかけている項目。最優先で</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">発表予定日</div>
          <div className="kpi-value">{daysToTalk !== null ? (daysToTalk >= 0 ? `あと ${daysToTalk} 日` : '終了') : '未設定'}</div>
          <div className="kpi-sub">{s.talkDate ? s.talkDate : '「記録・設定」で学会の日付を登録できます'}</div>
        </div>
      </div>

      <div className="grid grid-32">
        <div className="card">
          <h2 className="section-title">今日のメニュー</h2>
          <div className="action-list">
            {menu.map((m, i) => {
              const Icon = m.icon;
              return (
                <button key={m.title} type="button" className="action-row action-btn" onClick={() => onNavigate(m.page)}>
                  <span className="action-num">{i + 1}</span>
                  <Icon size={18} />
                  <span style={{ flex: 1, textAlign: 'left' }}>
                    <strong>{m.title}</strong>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>{m.detail}</div>
                  </span>
                  {m.badge ? <span className="nav-badge">{m.badge}</span> : null}
                </button>
              );
            })}
          </div>
          <p className="muted" style={{ fontSize: '0.8rem', marginBottom: 0 }}>
            時間がない日は 1（単語の復習）だけでも OK。復習を溜めないことが一番効きます。
          </p>
        </div>

        <div className="card">
          <h2 className="section-title">基礎 → 研究発表 のはしご</h2>
          <div className="ladder">
            {STAGES.map((st) => {
              const p = engine.stageProgress(st.key);
              const stt = engine.stageStats(st.key);
              return (
                <div key={st.key} className={`ladder-row ${st.key === cur ? 'ladder-now' : ''}`}>
                  <span className="stage-n" style={{ background: st.color }}>{st.n}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                      <span style={{ fontWeight: 600 }}>{st.short}{st.key === cur ? ' ← いまここ' : ''}</span>
                      <span className="muted">{stt.mastered}/{stt.total}</span>
                    </div>
                    <div className="prog-track" style={{ height: 6 }}>
                      <div className="prog-fill" style={{ width: `${p * 100}%`, background: st.color }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="phrase-of-day">
            <div className="muted" style={{ fontSize: '0.75rem' }}>今日のフレーズ</div>
            <div className="phrase-en">
              {phraseOfDay.en} <SpeakIcon text={phraseOfDay.en} rate={s.rate} />
            </div>
            <div className="muted">{phraseOfDay.ja}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
