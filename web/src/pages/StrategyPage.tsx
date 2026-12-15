import { ExternalLink, Flag, Target } from 'lucide-react';
import { HorizontalBarChart, PALETTE } from '../components/Charts';
import type { TrainingKind } from '../math/config';
import type { Engine } from '../math/engine';

export type StrategyNav =
  | { page: 'training'; tab: TrainingKind }
  | { page: 'mock' }
  | { page: 'drill'; mode: 'vocab' | 'part5' | 'part3' | 'part7' }
  | { page: 'analytics' };

interface Props {
  engine: Engine;
  onNavigate: (nav: StrategyNav) => void;
}

interface Phase {
  key: string;
  range: [number, number];
  title: string;
  theme: string;
  focus: string[];
  exit: string;
}

const PHASES: Phase[] = [
  {
    key: 'p1',
    range: [10, 495],
    title: 'フェーズ 1: 土台づくり',
    theme: '中学文法 + 基礎語彙で「読めば分かる」状態に',
    focus: [
      '単語 Lv.400〜600 を毎日（新出 10〜20 語 + 期限到来の復習）。1 秒で意味が出なければ NG 扱い',
      'Part 5 の文法（品詞・動詞の形・前置詞 vs 接続詞）を分野別に。解説を自分の言葉で説明できるまで',
      'Part 1・2 で「音と意味の一致」。聞き取れない文はディクテーション',
    ],
    exit: 'Part 5 正答率 60%・単語 Lv.600 の 7 割が「定着」',
  },
  {
    key: 'p2',
    range: [495, 600],
    title: 'フェーズ 2: リスニング先行',
    theme: '伸びやすいリスニングで先に点を取る（L は R より短時間で伸びやすい）',
    focus: [
      'Part 3・4: 設問先読み → 解答 → 同じ素材でディクテーション → オーバーラッピング → シャドーイング（0.8x→1.0x→1.2x）',
      '単語 Lv.600〜730。例文の音声もセットで覚える',
      'Part 5 を本番ペース（20 秒/問）で。時間を測る習慣をつける',
    ],
    exit: 'Part 3・4 正答率 65%・ディクテーション 80%（1.0x）',
  },
  {
    key: 'p3',
    range: [600, 730],
    title: 'フェーズ 3: 処理速度（700 点の壁）',
    theme: '「分かる」を「時間内に解ける」へ。リーディング完走が最大のテーマ',
    focus: [
      '速読で 150 wpm（理解度 70% 以上）を目指す。Part 7 は 1 問 1 分、マルチパッセージはシングル設問から',
      '公式問題集を 3 周: 1 周目 本番形式 → 2 周目 精読・音読・シャドーイング → 3 周目 時間短縮',
      'ミニ模試で時間配分を確認し、「時間切れによる期待失点」を 0 に近づける',
      '単語 Lv.730。失点原因タグで「語彙」が多い Part を集中補強',
    ],
    exit: '模試で 730 点・Part 7 を完走',
  },
  {
    key: 'p4',
    range: [730, 990],
    title: 'フェーズ 4: 精度と難問',
    theme: '失点の質を変える（言い換え・NOT 問題・文挿入・トリプルパッセージ）',
    focus: [
      '単語 Lv.860・言い換え（パラフレーズ）の蓄積',
      'Part 7 の 2 択で外した問題の根拠を本文から特定する復習',
      'ケアレス（設問の読み違い・マークずれ）の撲滅',
    ],
    exit: '模試で 860 点',
  },
];

const SOURCES: { label: string; url: string; note: string }[] = [
  { label: 'ENGLISH JOURNAL: TOEIC 目標スコア別の学習時間', url: 'https://ej.alc.co.jp/tag/TOEIC/toeic-study-hours', note: '400→600 約 450 時間、600→800 約 500 時間' },
  { label: 'Scordia: TOEIC study guide（OUP の学習時間表）', url: 'https://scordia.net/blog/toeic-study-guide', note: '100 点上げるのに約 200〜325 時間' },
  { label: 'ENGLISH JOURNAL: 405 点から 730 点への飛躍ルート', url: 'https://ej.alc.co.jp/tag/STUDY/20250531-eigonoyama02', note: '公式問題集 Part 3・4 を遅めの速度で 5 回シャドーイング → 等倍 → 1.2x → 1.5x' },
  { label: 'note: 目標スコア別「勉強の順番」と時間戦略', url: 'https://note.com/kakomon1/n/nf4278d2cbd73', note: '失点の理由を見つけ、理由に合う練習へ変える' },
  { label: 'ゴウトレ: シャドーイングの 4 つの手順と研究', url: 'https://goutore.jp/toeic/articles/shadowing', note: '聞く → 文で確かめる → 見ながら声に出す → 見ずに追う（Hamada, 2016）' },
  { label: 'TEC: Part 7 の時間配分', url: 'https://tec-eigo.jp/blog/toeic-part7', note: 'Part 5・6 で約 20 分、Part 7 に約 55 分' },
  { label: 'TOEIC Service List (Browne & Culligan)', url: 'https://www.newgeneralservicelist.com/toeic-service-list', note: 'NGSL + TSL で TOEIC 頻出語の大半をカバー' },
  { label: 'X: 単語は「1 秒で意味が浮かばなければ NG」', url: 'https://x.com/_ym00x/status/1711701402626744485', note: '瞬発力が処理速度を決める' },
  { label: 'X: Part 7 を完走する 3 ステップ', url: 'https://x.com/englishosaru/status/2044293544039641168', note: '設問先読み・Part 5/6 を 20 分・難問に固執しない' },
  { label: 'X: 爆速スコアアップの順番', url: 'https://x.com/englishosaru/status/2088006852294615254', note: '文法の土台 → 単語帳の高速回転 → 公式問題集の精読・音読' },
  { label: 'GitHub: open-spaced-repetition/ts-fsrs', url: 'https://github.com/open-spaced-repetition/ts-fsrs', note: 'FSRS（本アプリの記憶モデル）の公式実装' },
  { label: 'GitHub: wordy-english', url: 'https://github.com/thang9797/wordy-english', note: 'ディクテーションの単語差分・音声認識によるシャドーイング採点の先行例' },
];

export function StrategyPage({ engine, onNavigate }: Props) {
  const dash = engine.dashboard();
  const s = engine.S;
  const cur = dash.kalman.mean;
  const gap = Math.max(s.target_score - cur, 0);
  const loss = engine.lossMap();
  const pace = engine.paceReport();
  const causes = engine.causeStats();
  const phaseIdx = PHASES.findIndex((p) => cur < p.range[1]);
  const curPhase = phaseIdx >= 0 ? phaseIdx : PHASES.length - 1;
  const litLo = (gap / 100) * 200;
  const litHi = (gap / 100) * 325;
  const hModel = dash.kalman.hours_to_target;
  const totalLost = loss.reduce((a, r) => a + r.lostPts, 0);

  // 今週の重点（データから自動生成）
  const actions: { title: string; why: string; nav: StrategyNav; label: string }[] = [];
  if (pace.lostPts !== null && pace.lostPts >= 10) {
    actions.push({
      title: `リーディング完走: 速読 ${Math.round(pace.wpm ?? 0)} → ${Math.round(Math.min(pace.wpmNeeded ?? 150, 250))} wpm`,
      why: `時間切れで約 ${Math.round(pace.lostPts)} 点を失う見込み（Part 7 到達率 ${Math.round((pace.reach ?? 0) * 100)}%）。`,
      nav: { page: 'training', tab: 'speed' },
      label: '速読へ',
    });
  } else if (pace.wpm === null) {
    actions.push({
      title: '読解速度（wpm）を計測する',
      why: '時間切れによる失点はリーディングで最大の失点源になりがち。まず現状を測る。',
      nav: { page: 'training', tab: 'speed' },
      label: '速読へ',
    });
  }
  const top = loss[0];
  if (top) {
    const navFor: Record<string, StrategyNav> = {
      P1: { page: 'training', tab: 'dictation' },
      P2: { page: 'training', tab: 'dictation' },
      P3: { page: 'training', tab: 'shadowing' },
      P4: { page: 'training', tab: 'shadowing' },
      P5: { page: 'drill', mode: 'part5' },
      P6: { page: 'drill', mode: 'part5' },
      P7: { page: 'drill', mode: 'part7' },
    };
    actions.push({
      title: `最大の失点源: ${top.label}`,
      why: `期待失点 ${top.lost.toFixed(1)} 問 ≈ ${Math.round(top.lostPts)} 点（正答率 ${Math.round(top.acc * 100)}%）。`,
      nav: navFor[top.part],
      label: '対策へ',
    });
  }
  const topCause = causes.byCause[0];
  if (topCause && topCause.n > 0) {
    actions.push({
      title: `失点原因 No.1: ${topCause.label}（${Math.round(topCause.share * 100)}%）`,
      why: topCause.rx,
      nav: { page: 'analytics' },
      label: '詳しく',
    });
  } else {
    actions.push({
      title: '間違えた問題に「失点原因」を付ける',
      why: '解答後に 1 タップ。原因の分布から練習メニューを処方します。',
      nav: { page: 'drill', mode: 'part5' },
      label: 'ドリルへ',
    });
  }
  actions.push({
    title: 'ミニ模試で時間配分を点検（週 1 回）',
    why: '本番ルールで解き、Part 別の失点と時間切れを確認する。',
    nav: { page: 'mock' },
    label: '模試へ',
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title title-icon">
            <Target size={22} /> {s.target_score} 点 攻略ロードマップ
          </h1>
          <div className="page-caption">
            Web 記事・学習研究・X の体験談・GitHub の先行実装を横断して調べた「点が伸びる順番」を、あなたのデータで個人化しています。
          </div>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="kpi-card">
          <div className="kpi-label">現在の推定スコア</div>
          <div className="kpi-value">{Math.round(cur)}</div>
          <div className="muted">± {Math.round(1.96 * dash.kalman.sd)}（95%）</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">目標までの差</div>
          <div className="kpi-value">{Math.round(gap)} 点</div>
          <div className="muted">目標 {s.target_score}・試験まで {dash.days_left} 日</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">必要学習時間（モデル）</div>
          <div className="kpi-value">{hModel !== null && Number.isFinite(hModel) ? `${Math.round(hModel)} 時間` : '—'}</div>
          <div className="muted">文献の目安 {Math.round(litLo)}〜{Math.round(litHi)} 時間</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">必要な 1 日の学習時間</div>
          <div className="kpi-value">{dash.required_min !== null ? `${Math.round(dash.required_min)} 分` : '—'}</div>
          <div className="muted">達成確率 {Math.round(s.target_prob * 100)}% を確保するには</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 className="section-title title-icon">
          <Flag size={18} /> 今週の重点（データから自動生成）
        </h2>
        <div className="action-list">
          {actions.slice(0, 4).map((a, i) => (
            <div key={i} className="action-row">
              <div className="action-num">{i + 1}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700 }}>{a.title}</div>
                <div className="muted">{a.why}</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => onNavigate(a.nav)}>
                {a.label}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2 className="section-title">失点の住所（Part 別の期待失点）</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            推定能力から各 Part の正答率を予測し、失う問題数 × 1 問あたりの点数で「どこで何点落としているか」を算出（合計 約 {Math.round(totalLost)} 点）。
          </p>
          <HorizontalBarChart
            rows={loss.map((r) => ({
              label: r.label,
              value: totalLost > 0 ? r.lostPts / totalLost : 0,
              sub: `${r.lost.toFixed(1)} 問 ≈ ${Math.round(r.lostPts)} 点`,
              color: r.section === 'L' ? PALETTE[0] : PALETTE[1],
            }))}
          />
          <div className="muted" style={{ marginTop: 8 }}>バーは全失点に占める割合。青 = リスニング、橙 = リーディング。</div>
        </div>
        <div className="card">
          <h2 className="section-title">リーディングの時間配分モデル</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>Part</th><th>あなたのペース</th><th>本番で使う時間</th><th>理想</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td>Part 5（30 問）</td>
                  <td>{pace.p5Sec !== null ? `${pace.p5Sec.toFixed(0)} 秒/問` : '未計測（20 秒と仮定）'}</td>
                  <td>{pace.t5.toFixed(0)} 分</td>
                  <td>10 分</td>
                </tr>
                <tr>
                  <td>Part 6（16 問）</td>
                  <td>{pace.p6Sec !== null ? `${pace.p6Sec.toFixed(0)} 秒/問` : '未計測（37 秒と仮定）'}</td>
                  <td>{pace.t6.toFixed(0)} 分</td>
                  <td>10 分</td>
                </tr>
                <tr>
                  <td>Part 7（54 問）</td>
                  <td>{pace.wpm !== null ? `${Math.round(pace.wpm)} wpm` : '未計測'}</td>
                  <td>{pace.t7.toFixed(0)} 分（必要 {pace.need7 !== null ? `${pace.need7.toFixed(0)} 分` : '—'}）</td>
                  <td>55 分</td>
                </tr>
              </tbody>
            </table>
          </div>
          {pace.advice.map((a, i) => (
            <div key={i} className="alert alert-info" style={{ marginTop: 8 }}>{a}</div>
          ))}
          <div className="muted">
            Part 7 の総語数（本文 + 設問）は構成からの概算 約 6,600 語、探し読みの係数 1.25 を仮定。到達できない問題は 1/4 の確率で当たるとして期待失点を計算。
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h2 className="section-title">フェーズ別ロードマップ</h2>
        <div className="phase-list">
          {PHASES.map((p, i) => (
            <div key={p.key} className={`phase ${i === curPhase ? 'phase-now' : i < curPhase ? 'phase-done' : ''}`}>
              <div className="phase-head">
                <strong>{p.title}</strong>
                <span className="pill pill-gray">
                  {p.range[0] <= 10 ? '〜' : `${p.range[0]}〜`}
                  {p.range[1] >= 990 ? '' : p.range[1]} 点
                </span>
                {i === curPhase && <span className="pill pill-amber">いまここ</span>}
              </div>
              <div className="muted" style={{ margin: '4px 0 6px' }}>{p.theme}</div>
              <ul className="tight-list">
                {p.focus.map((f, j) => (
                  <li key={j}>{f}</li>
                ))}
              </ul>
              <div style={{ fontSize: '0.82rem' }}>
                <strong>次へ進む目安:</strong> {p.exit}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2 className="section-title">本番の解き方（定番の戦略）</h2>
          <ul className="tight-list">
            <li><strong>Part 1・2:</strong> Part 1 の Directions 中に Part 3 の先読みはしない（Part 1 の写真を先に見る）。Part 2 は冒頭の疑問詞が命</li>
            <li><strong>Part 3・4:</strong> 音声の前に 3 問の設問を読む。答えは会話の順番に出る。図表問題は図を先に見る</li>
            <li><strong>Part 5:</strong> 選択肢を先に見て「品詞・文法・語彙」を判定 → 文法なら空欄の前後だけで解く。1 問 20 秒</li>
            <li><strong>Part 6:</strong> 文挿入は前後の文の指示語・接続語が鍵。1 セット約 2.5 分</li>
            <li><strong>Part 7:</strong> 設問 → 本文の順。マルチパッセージは片方の文書で解ける設問から。1 問に 2 分以上かけない</li>
            <li><strong>塗り絵:</strong> 誤答の減点はない。残り 1 分で未回答を同じ記号ですべて塗る</li>
          </ul>
        </div>
        <div className="card">
          <h2 className="section-title">効く学習法の根拠</h2>
          <ul className="tight-list">
            <li><strong>分散学習・検索練習:</strong> 忘れかけで思い出すほど記憶が強化される → FSRS で復習日を最適化</li>
            <li><strong>望ましい困難:</strong> 正答率 65% 前後の問題が最も学習効率が高い → 出題レベルを自動調整</li>
            <li><strong>シャドーイング:</strong> 音の聞き分け（音韻処理）を改善（Hamada, 2016）。知らない語が多い素材では効果が薄いので先に語彙</li>
            <li><strong>語彙カバー率:</strong> 文章理解には既知語 95〜98% が目安（Laufer, 1989; Hu &amp; Nation, 2000）→ 730 点には頻出 3,000 語レベル</li>
            <li><strong>学習時間:</strong> 100 点上げるのに約 200〜325 時間。400→730 は 500〜600 時間が目安</li>
          </ul>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate({ page: 'training', tab: 'dictation' })}>ディクテーション</button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate({ page: 'training', tab: 'shadowing' })}>シャドーイング</button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate({ page: 'training', tab: 'speed' })}>速読</button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate({ page: 'drill', mode: 'vocab' })}>単語</button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate({ page: 'mock' })}>ミニ模試</button>
          </div>
        </div>
      </div>

      <div className="grid grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2 className="section-title">試験前チェックリスト</h2>
          <ul className="checklist">
            <li>2 週間前: ミニ模試・公式問題集を本番の時間帯（13:00〜）に通しで解く</li>
            <li>1 週間前: 新しい教材に手を出さず、間違いノートと期限到来の復習だけ</li>
            <li>前日: 受験票・写真・身分証・鉛筆 / シャープペン・消しゴム・アナログ腕時計（スマートウォッチ不可）</li>
            <li>当日: 開始前に英語の音声を 10 分聞いて耳を慣らす</li>
            <li>試験中: 1 問に固執しない。Part 3・4 は先読みのリズムを崩さない</li>
            <li>終了 1 分前: 未回答を同じ記号で全部塗る</li>
          </ul>
        </div>
        <div className="card">
          <h2 className="section-title">調査の出典</h2>
          <ul className="source-list">
            {SOURCES.map((src) => (
              <li key={src.url}>
                <a href={src.url} target="_blank" rel="noreferrer">
                  {src.label} <ExternalLink size={11} />
                </a>
                <div className="muted">{src.note}</div>
              </li>
            ))}
          </ul>
          <div className="muted">体験談・X の投稿は個人の事例です。本アプリでは研究知見と矛盾しない手法だけを機能化しています。</div>
        </div>
      </div>
    </div>
  );
}
