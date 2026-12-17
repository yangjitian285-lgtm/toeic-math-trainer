# 研究英語トレーナー — 基礎英語から金属組織制御の研究発表まで

基礎英語から、**積層造形 HfMoNbTaTi 耐火高エントロピー合金の熱処理に伴う組織変化**の研究で必要になる英語までを、単語 → 文法 → 例文 → リスニング → 発表 → 質疑応答の順に積み上げる個人学習アプリです（ブラウザだけで動作・インストール不要）。

> 旧 TOEIC 数理最適化トレーナーから全面的に作り替えました（旧版は git の最初のコミット `3b27ce1` に残っています）。

## 収録内容

| 教材 | 量 | 中身 |
|---|---|---|
| 単語 | 2,159 語（16 段階） | 0 基礎（日常・ビジネス 875 語）→ 1 アカデミック → 2 理工共通 → 3 実験装置・器具 → 4 材料基礎 → 5 結晶学・回折 → 6 転位・格子欠陥 → 7 相変態・拡散・熱力学 → 8 熱処理 → 9 変形・強度・破壊 → 10 積層造形 → 11 HEA・耐火金属 → 12 試料作製 → 13 評価・解析手法 → 14 データ解析・計算 → 15 論文・発表。研究語彙 1,284 語はすべて研究文脈の例文・和訳・語法メモ付き |
| 文法 | 56 問 | 論文の時制・受動態・冠詞・可算/不可算・前置詞（at 1200 °C for 10 h）・比較・関係詞・分詞構文・ヘッジ（may / suggest）・語法（attribute A to B）など、研究の英文で 4 択 |
| 論文の例文 | 75 文 | 序論・方法・結果・図の説明・考察・結論・要旨の型 |
| フレーズ | 120 個 | 発表（冒頭〜締め）・質疑（聞き返し・答え方・わからない時・質問する）・座長の言葉・ポスター・学会での交流・研究室・メール |
| 数字・記号の読み方 | 60 項目 | 1200 °C、10^-3 s^-1、at.%、<001>、σ_y = σ_0 + k d^-1/2、Fig. 3(b)、L-PBF など |
| 研究発表リスニング | 10 本 | 研究室ミーティング → HEA 入門講義 → L-PBF 講義 → 学会発表（造形まま組織 / 再結晶と粒成長）→ 質疑応答 → ポスター会話 → 座長アナウンス → EBSD の読み方 → 基調講演。各 3〜4 問の設問・全文和訳・語句付き |
| 発表練習 | 13 枚 | 研究テーマの模範発表原稿（約 10 分・日英対訳・スライドごとのコツ）。自分のデータに書き換え可 |
| 質疑応答 | 22 問 | 方法の確認・結果の解釈・比較・応用・今後・聞き返しが必要な質問・わからない質問。質問の意図・模範解答・答え方のコツ |

**注意**: 例文・模範発表・リスニング素材に出てくる数値や実験結果は英語練習用の**架空の例**です。研究上の事実として引用しないでください。

## 機能

- **間隔反復（FSRS）**: 単語・文法・例文・フレーズ・数字・質疑のすべてを、一項目ずつ「忘れかけた頃」に復習へ回します。
- **基礎と研究の同時並行**: 単語の新出は、選んだ段階（基礎・アカデミック・熱処理…）から交互に出題。
- **練習方法**: 英 → 日 / 日 → 英（瞬間英作文）/ 音 → 意味 / 4 択 / ディクテーション。すべての語・文に読み上げ（0.7〜1.5 倍速）。
- **読み上げ**: 声は 1 つに固定（「記録・設定」で選択・試聴）。°C・μm・10^-3・{110}・HfMoNbTaTi などは発表での読み方に直して読む（`utils/speakable.ts`）。同時再生の防止、onend が来ない・声が使えない時の自動回復など、ブラウザごとの不具合対策は `utils/tts.ts`。
- **音声認識（Chrome / Edge）**: 🎤 で話すと参照文との一致率と差分を表示（瞬間英作文・シャドーイング・発表練習・質疑応答）。
- **リスニング 4 ステップ**: ① 聞いて答える → ② スクリプト確認 → ③ シャドーイング（文ごとに採点）→ ④ ディクテーション（機能語 / 内容語の誤りを診断）。
- **発表練習**: 読む・聞く / 日 → 英で話す / 原稿を編集 / スライドごとのタイマー付き通し練習（目標時間との差を表示）。
- **記録**: 日別の学習時間、段階ごとの定着率、実測の記憶保持率、リスニング・シャドーイングの推移、JSON バックアップ（PC ⇄ スマホ移行）。

## 使い方

- **スマホ・どこからでも**: GitHub Pages（`main` に push すると `.github/workflows/deploy.yml` がテスト → ビルド → 公開）。
- **PC**: `run.bat` をダブルクリック → `http://127.0.0.1:8502/`（`web/dist` をローカル配信。音声認識のため file:// ではなくこちら推奨）。
- 学習記録はブラウザ内（localStorage, キー `research_english_v1`）に保存されます。端末・URL ごとに別なので、移行は「記録・設定」のバックアップで。

## 開発

```bash
cd web
npm install
npm run dev      # 開発サーバー（data/ を自動同期）
npm test         # 教材の整合性・エンジン・全画面の描画テスト
npm run build    # web/dist/index.html（単一ファイル）を生成
```

### 教材の追加・修正

教材はすべて `data/` にあり、`npm run sync-data`（dev / build / test で自動実行）で `web/src/data/content.json` に 1 本化されます。ID の重複や CSV の列ずれはここでエラーになります。

| ファイル | 形式 |
|---|---|
| `data/vocab/<段階>.csv`（段階の順番は `web/src/core/content.ts` の STAGE_LIST と `web/scripts/export-content.mjs`） | `id,word,pos,meaning,example,example_ja,note`（`basic.csv` のみ旧形式 `id,word,pos,meaning,level,example`） |
| `data/grammar.json` | `{id, topic, level, question（空所は -------）, choices[4], answer, ja, explanation}` |
| `data/sentences.json` | `{id, section, level, en, ja, point}` |
| `data/phrases.json` | `{id, scene, en, ja, note}` |
| `data/readings.json` | `{id, group, notation, say, ja, note}` |
| `data/talks.json` | `{id, level, kind, title, title_ja, summary_ja, script[{speaker(M/W/M2/W2), text, ja}], glossary[], questions[]}` |
| `data/presentation.json` | `{title, title_ja, note_ja, slides[{id, n, title, title_ja, seconds, bullets[], lines[{en, ja}], tip}]}` |
| `data/qa.json` | `{id, type, level, q, q_ja, intent_ja, answer, answer_ja, tip}` |

### 構成

```text
web/src/
├── core/        content（教材の型・段階定義）, store（localStorage）, engine（FSRS の再生・出題・集計）,
│                memory（FSRS v4.5）, textdiff（WER 採点）
├── components/  CardSession（カード学習）, DeckSetup, speech（音声認識・差分表示・速度）, TtsPlayer, Charts
├── pages/       Home, Guide, Vocab, Grammar, Sentence, Numbers, Listening, Present, QA, Stats
└── utils/       tts（読み上げエンジン・声の選択）, speakable（記号・単位を読み方に直す・文の分割）
```
