import { STAGES } from '../core/content';

const PHASES = [
  {
    title: 'フェーズ 1: 土台（目安 1〜2 か月）',
    items: [
      '単語: 0 基礎 + 1 アカデミック を交互に（1 日 新出 20 語）',
      '文法: 論文の時制・受動態・主語と動詞の一致・冠詞',
      'リスニング: Lv.1（研究室の会話・HEA 入門講義・座長アナウンス）',
      '数字・記号: 温度・時間・大きさ・単位',
    ],
  },
  {
    title: 'フェーズ 2: 研究の言葉（〜3 か月）',
    items: [
      '単語: 2 理工共通 → 3 材料基礎 → 4 熱処理 → 5 積層造形',
      '例文: 実験方法・結果・図の説明を「日 → 英」で',
      'リスニング: Lv.2（L-PBF 講義・造形まま組織の発表・ポスター会話・EBSD の読み方）',
      '研究と並行: 自分の実験条件を英語で 3 文書く',
    ],
  },
  {
    title: 'フェーズ 3: 発表の型（〜6 か月）',
    items: [
      '単語: 6 HEA → 7 評価手法 → 8 論文・発表の言い回し',
      '例文: 考察・結論・要旨。フレーズ: 発表の冒頭〜締め',
      'リスニング: Lv.3（再結晶の発表・質疑応答・基調講演）をシャドーイングまで',
      '発表練習: 模範原稿を「読む・聞く」→「日 → 英で話す」',
    ],
  },
  {
    title: 'フェーズ 4: 本番準備（発表 1 か月前〜）',
    items: [
      '「原稿を編集」で自分のデータに書き換え（1 スライド 1 メッセージ）',
      '通し練習で時間配分を確認（目標 ±10%）',
      '質疑応答 22 問を声に出して答える。想定外の質問用に「困った時のフレーズ」',
      '本番 1 週間前: 毎日 1 回通し練習 + 質疑 5 問',
    ],
  },
];

const ROUTINES = [
  { t: '15 分', items: ['単語の復習（溜めない）5 分', '例文 or フレーズの瞬間英作文 5 分', 'リスニング 1 本を 1 回聞く 5 分'] },
  { t: '30 分', items: ['単語（復習 + 新出）10 分', '例文・フレーズ 5 分', '文法 10 問 5 分', 'リスニング → スクリプト確認 10 分'] },
  { t: '60 分', items: ['単語 15 分', '例文・フレーズ 10 分', '文法 + 数字 10 分', 'リスニング → シャドーイング 15 分', '発表練習 or 質疑 10 分'] },
];

export function GuidePage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">学習ガイド</h1>
          <div className="page-caption">基礎から研究発表まで、何をどの順番でやるか</div>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">このアプリの考え方</h2>
        <ul className="tight-list">
          <li><b>基礎と研究を同時並行</b>: 単語は選んだ段階の新出語を交互に出すので、一般英語と研究用語が同時に伸びます。</li>
          <li><b>忘れる直前に復習</b>: 記憶モデル FSRS で一語一文ごとに「忘れかけた頃」を計算し、復習待ちとして出します。</li>
          <li><b>音とセットで覚える</b>: すべての語・文に読み上げ付き。発表を聞き取るには「文字で知っている」だけでは足りません。</li>
          <li><b>言える・書ける（産出）まで</b>: 「日 → 英」「🎤 で話す」「ディクテーション」で、理解できる → 使える へ。</li>
          <li><b>単語 → 文法 → 例文 → 発表 → 質疑</b>: 小さな単位から積み上げ、最後は自分の研究を英語で発表して質問に答える。</li>
        </ul>
      </div>

      <div className="card">
        <h2 className="section-title">{STAGES.length} 段階のカリキュラム（単語）</h2>
        <div className="stage-grid">
          {STAGES.map((s) => (
            <div key={s.key} className="stage-box" style={{ borderTopColor: s.color }}>
              <div className="stage-box-head">
                <span className="stage-n" style={{ background: s.color }}>{s.n}</span>
                <strong>{s.label}</strong>
              </div>
              <div style={{ fontSize: '0.84rem' }}>{s.desc}</div>
              <div className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>到達目標: {s.goal}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">4 つのフェーズ（目安）</h2>
        <div className="phase-list">
          {PHASES.map((p) => (
            <div key={p.title} className="phase">
              <div className="phase-head"><strong>{p.title}</strong></div>
              <ul className="tight-list">
                {p.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">1 日のメニュー例</h2>
        <div className="phase-list">
          {ROUTINES.map((r) => (
            <div key={r.t} className="phase">
              <div className="phase-head"><strong>{r.t}</strong></div>
              <ul className="tight-list">
                {r.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">研究と同時並行でやること（アプリの外）</h2>
        <ul className="checklist">
          <li>読んだ論文の Abstract を 1 本、声に出して読む（知らない語は単語帳で検索 → なければメモ）</li>
          <li>実験ノートの「条件」だけ英語で書く（例: annealed at 1200 °C for 10 h in Ar, then water-quenched）</li>
          <li>図を作ったら英語のキャプションを 1 文付ける（Figure X shows ... / The arrows indicate ...）</li>
          <li>研究室ミーティングの報告を英語で 1 分言ってみる（What I did / What I found / What I'll do next）</li>
          <li>学会の英語講演・オンライン講義を週 1 本。最初は Outline と Summary のスライドだけ聞き取れれば十分</li>
          <li>自分の研究を英語で 30 秒・1 分・3 分で説明できるようにしておく（学会の立ち話・ポスターで必ず使う）</li>
        </ul>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2 className="section-title">英語の発表を聞き取るコツ</h2>
          <ul className="tight-list">
            <li><b>Outline で地図を作る</b>: 最初の構成説明で、今どこを話しているかを予測する</li>
            <li><b>つなぎ言葉を待つ</b>: However / In contrast / So / This suggests that の直後に大事な情報</li>
            <li><b>図は軸から</b>: The horizontal axis shows ... を聞き逃さない</li>
            <li><b>数字と単位</b>: thirteen / thirty、fifteen / fifty は強勢の位置で聞き分ける</li>
            <li><b>結論スライドは必ず聞く</b>: Let me summarize ... 以降で全体を回収できる</li>
            <li><b>完璧を目指さない</b>: 7 割わかれば質問できる。分からない所は質問すればよい</li>
          </ul>
        </div>
        <div className="card">
          <h2 className="section-title">英語で発表するコツ</h2>
          <ul className="tight-list">
            <li><b>1 スライド 1 メッセージ</b>: The most important point here is ... を言えるか</li>
            <li><b>110〜140 語/分</b>: 日本語の感覚よりゆっくり。数値と単位は特にゆっくり</li>
            <li><b>短い文で</b>: 関係詞でつなげず 2 文に分ける方が伝わる</li>
            <li><b>暗記より型</b>: 日本語 → 英語で言う練習をすると、多少忘れても話し続けられる</li>
            <li><b>質疑は聞き返してよい</b>: Could you repeat the question? / If I understand correctly, ...</li>
            <li><b>知らないことは知らないと言う</b>: I'm afraid I don't know, but I'll look into it.</li>
          </ul>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">注意</h2>
        <ul className="tight-list">
          <li>例文・模範発表・リスニング素材の数値や実験結果は、英語練習のための<b>架空の例</b>です。研究上の事実として引用しないでください。</li>
          <li>音声はブラウザの読み上げ機能（Web Speech API）です。PC の Chrome / Edge では英語の音声と音声認識（🎤）が使えます。</li>
          <li>°C・μm・10^-3・{'{110}'}・HfMoNbTaTi などの記号や化学式は、発表での読み方（degrees Celsius / micrometers / ten to the minus three / one one zero / 元素名）に直して読み上げます。</li>
          <li>音が出ない・途中で切れる・変な声で読む時は、「記録・設定」の「読み上げの声」で別の声を選んで試聴してください。</li>
          <li>学習記録はこの端末のブラウザ内に保存されます。PC とスマホで続ける時は「記録・設定」でバックアップを書き出して読み込んでください。</li>
        </ul>
      </div>
    </div>
  );
}
