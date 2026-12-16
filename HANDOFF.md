# 引き継ぎメモ (Claude Code ⇄ agy)

制限で作業が止まった場合、このファイルを読んで「残タスク」の続きから作業すること。

## ユーザーの要望（時系列）
1. (〜2026-12-15) TOEIC 数理最適化トレーナーを作成（旧版。git の初回コミット 3b27ce1 に残っている）。
2. **2026-12-16: 「基礎から金属組織制御研究まで幅広く英語を勉強したい。TOEIC 用から自然と研究と同時並行で必要になる英単語・英文を詰め込んで。研究テーマは『積層造形 HfMoNbTaTi 耐火高エントロピー合金の熱処理に伴う組織変化』。単語から英文まで。英語の研究発表を聞き取ったり発表したりできるようになりたい」**
3. **同日: 「TOEIC 対策用から完全に作り替えてほしい」** → アプリ全体を「研究英語トレーナー」に作り替える。

## 方針（新アプリ: 研究英語トレーナー）
- TOEIC 固有部分（Part1〜7 問題, IRT/カルマンのスコア予測, 模試, 攻略ロードマップ）は削除。
- 再利用: FSRS (`core/memory.ts`), WER 採点 (`core/textdiff.ts`), 音声合成 (`utils/tts.ts`, `TtsPlayer`), 音声認識フック, CSS。
- 学習段階（デッキ）: basic 基礎(旧 vocab.csv 875 語) → academic → science → materials → heat → am → hea → charac → paper
- データ (`data/`):
  - `vocab/basic.csv`(旧語彙) と `vocab/<stage>.csv`（id,word,pos,meaning,example,example_ja,note）
  - `grammar.json`（研究文脈の文法 4 択）, `sentences.json`（論文の例文）, `phrases.json`（発表・質疑・交流フレーズ）
  - `readings.json`（数字・単位・記号の読み方）, `talks.json`（研究発表リスニング）, `presentation.json`（自分の発表の模範原稿）, `qa.json`（質疑応答）
- 保存: localStorage `research_english_v1`（reviews / practices / notes / settings）。JSON バックアップ可。
- ページ: ホーム / 学習ガイド / 単語 / 文法 / 例文・フレーズ / 数字・記号 / リスニング / 発表練習 / 質疑応答 / 記録・設定
- 模範発表の数値・結果は説明用の架空例（UI と README に明記）。

## 状況（2026-12-16）
- [x] データ作成: 単語 1434（基礎 875 + 研究 559）, 文法 56, 例文 75, フレーズ 120, 読み方 60, リスニング 10, スライド 13, 質疑 22
- [x] export-content.mjs 書き換え（ID 重複・CSV 列ずれを検出）
- [x] core/（content, store, engine）, components/（CardSession, DeckSetup, speech）, pages/ 10 画面, App.tsx
- [x] テスト 16 件パス（`npm test` は sync-data を先に実行）, ビルド OK, ヘッドレスブラウザで全画面の操作確認（エラーなし）
- [x] README 更新, katex 依存を削除, 旧 docs（MODEL/STRATEGY）削除
- [x] push（2026-12-16 ユーザー了承済み・Actions 成功・Pages 公開確認済み）

- [x] 2026-12-16 追加要望「英単語少ない。装置・転位などもっと細かく」→ 研究語彙を 559 → 1,284 語に。新段階 lab（装置・器具）/ cryst（結晶学・回折）/ defect（転位・欠陥）/ phase（相変態・拡散）/ deform（変形・破壊）/ prep（試料作製）/ data（データ・計算）を追加し、heat / am / charac / hea も増補（計 16 段階）。保存済みの学習範囲には新段階を自動で追加（store.ts の knownStages）。
- [ ] 使いやすさの改善案 A〜H（ホームに「今日の学習を始める」1 ボタン、4 択 1 タップ、知ってる単語を除外、設定を折りたたむ、スマホ下部タブ など）はユーザーの返事待ち

## 次にやるなら
- 基礎語彙（basic.csv）の例文に和訳を付ける（現在は英文のみ）
- 研究語彙の追加（クリープ・酸化・相計算など）、リスニング素材の追加（Lv.3〜4）
- 自分の発表原稿の日本語メモ欄、スライド追加・削除
- リポジトリ名・Pages の URL を研究英語向けに変更（GitHub 側の操作が必要）

## 起動方法
- GitHub 公開版: https://yangjitian285-lgtm.github.io/toeic-math-trainer/ （`main` に push → Actions でテスト → ビルド → Pages）
- `run.bat` = `web/dist` を `python -m http.server 8502` で配信。
- 開発: `cd web && npm install && npm run dev` / `npm run build` / `npm test`
