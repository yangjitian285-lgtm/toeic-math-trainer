# 引き継ぎメモ (Claude Code ⇄ agy)

制限で作業が止まった場合、このファイルを読んで「フェーズ2 残タスク」の続きから作業すること。

## ユーザーの要望（時系列）
1. TOEIC のガチ対策ツール。学習は数理データサイエンスに即した形で、数理モデルで最適化。現在スコア約 400。ファイルはこのフォルダに追加。
2. 完璧な網羅性のあるツールに。
3. **「作りが甘い。700点以上を目指す。GitHub・Web・X を横断した網羅的な調査で、多角的に点数を上げる策を模索して作り込む」**（2026-12-15）
4. **Web 版（`web/`, React + TypeScript, ブラウザ完結）のみ**。Streamlit 版は 2026-12-15 にユーザーの指示で削除（ごみ箱へ移動）。

## フェーズ1（完了済み）
- Web 版一式（当初 9 ページ）, data/ に 545 問。詳細は README.md。（当初あった Streamlit 版・Python テスト・simulate.py は削除済み）

## フェーズ2: 調査に基づく 700点+ 向け作り込み（作業中）
調査結果のまとめ → `docs/STRATEGY.md`（出典つき）。要点:
- 学習時間の目安: 100点上げるのに約 200〜325 時間（高得点ほど長い）。400→730 は約 500〜600 時間。
- 王道: ①中学文法の土台 ②単語帳の高速回転（1秒で意味が出なければ NG）③公式問題集を3周（1周目: 本番形式, 2周目: 精読・音読・シャドーイング, 3周目: 時間短縮）。
- リスニング: 聞き取れない箇所の特定（ディクテーション）→ オーバーラッピング → シャドーイング。速度を 0.8→1.0→1.2→1.5 倍と上げる。Part 3/4 は設問先読み。
- リーディング: Part 5 は 1問20秒（Part 5+6 で約20分）、Part 7 に 55 分（1問1分）。設問を先に読む。誤答の減点なし → 塗り絵で空欄ゼロ。
- 語彙カバー率: 文章理解には 95〜98% が目安 (Laufer 1989; Hu & Nation 2000)。NGSL+TSL で TOEIC の 98.5% をカバー。
- 失点の原因（語彙・文法・聞き取り・時間切れ・ケアレス）を特定して練習を変える。

### フェーズ2 残タスク（Web 版 `web/` に実装。上から順に）
1. [x] Web に「攻略ロードマップ」ページ (`web/src/pages/StrategyPage.tsx`)。既定の目標スコアを 730 に。 [x] `docs/STRATEGY.md`
2. [x] 問題データの増量（`data/` 共有）: 545 → 1,216 問（単語 351→875, P1 15→21, P2 36→60, P3 8→13 セット, P4 6→10, P5 67→126, P6 4→7, P7 6→11 セット・トリプル含む）
3. [x] 新モード: ディクテーション（単語単位の差分・WER）, シャドーイング（Web Speech API の音声認識で一致率）, 速度ラダー (0.8〜1.5x)
4. [x] 新モード: Part 5 の 20 秒タイマー, Part 7 の読解速度 (WPM) 計測, 単語の「1秒」瞬発力モード, 時間制限つきミニ模試
5. [x] 失点原因タグ（間違えた直後に1タップ）+ 分析ページで原因分布と処方
6. [x] 数理: WPM から Part 7 の到達率と時間切れ期待失点 (`pace.ts`), FSRS の個人化 k の MAP 推定 (`fsrsfit.ts`), 失点の住所 (`engine.lossMap`), ディクテーション採点 (`textdiff.ts`)
   - 実装済み: `TrainingPage.tsx`（ディクテーション/シャドーイング/速読）, `MockPage.tsx`, DrillRunner の本番ペース・制限時間・失点原因チップ, Analytics の「失点原因」「トレーニング」タブと忘却曲線の個人化, storage に `trainings`/`tags` テーブル。テスト 21 件パス。
7. [x] テスト（web 22 件パス）とビルド (`web/dist/index.html`), README / MODEL.md / Theory ページ更新, ヘッドレスブラウザで主要画面の動作確認

### 次にやるなら（未着手のアイデア）
- 問題のさらなる増量（特に Part 7 トリプル・Part 3/4 の高難度）。`data/*.json` に追記 → `cd web && npm run build`
- 単語の逆引き（日→英）・リスニング単語カード（音だけで意味を答える）
- 公式問題集 3 周の進捗管理（周回ごとの正答率・時間の記録）

## 起動方法
- **GitHub 公開版**（スマホ用）: https://yangjitian285-lgtm.github.io/toeic-math-trainer/ — リポジトリ `yangjitian285-lgtm/toeic-math-trainer`（public）。`main` に push すると `.github/workflows/deploy.yml` がテスト → ビルド → Pages 公開。変更後は `git add -A && git commit -m "..." && git push`。
- `run.bat` = `web/dist` を `python -m http.server 8502` で配信してブラウザを開く（Python がなければ index.html を直接開く）。

## 構成メモ
- Web: `web/src/math/*.ts`（engine, irt, memory, forecast, planner, scoring, storage, content, config, stats）, `web/src/pages/*`, `web/src/components/DrillRunner.tsx`。
  データは `npm run sync-data`（`web/scripts/export-content.mjs`）で `data/` → `web/src/data/content.json` に同期。
- 問題文はすべてオリジナル（公式問題の転載はしない）。
