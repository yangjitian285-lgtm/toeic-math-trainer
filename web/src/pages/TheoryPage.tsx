import { MathFormula } from '../components/MathFormula';

export function TheoryPage() {
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">数理モデル解説</h1>
          <div className="page-caption">「何を・どれだけ・いつ学習すれば試験日のスコア期待値が最大になるか」を解く数理モデル群（6 層 + 700 点向け拡張 4 種）</div>
        </div>
      </div>

      <div className="card theory-body">
        <h2 style={{ marginTop: 0 }}>全体像</h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th>層</th><th>モデル</th><th>役割</th></tr>
            </thead>
            <tbody>
              <tr><td>記憶</td><td>FSRS v4.5（DSR, 冪乗型忘却曲線）</td><td>単語・問題ごとに想起確率を推定し、最適な復習日を決める</td></tr>
              <tr><td>能力</td><td>多次元・動的ベイズ IRT（3PL, ラプラス近似）</td><td>解答から 5 スキルの事後分布を逐次更新する</td></tr>
              <tr><td>得点</td><td>テスト特性曲線（probit 近似）</td><td>能力 → Part 別正答率 → 素点 → L/R 換算スコア</td></tr>
              <tr><td>予測</td><td>ロジット空間のカルマンフィルタ</td><td>模試・公式スコアを統合し、試験日分布と目標達成確率を算出</td></tr>
              <tr><td>配分</td><td>ベイズ線形回帰 + KKT (water-filling) + トンプソン抽出</td><td>今日の学習時間をスキル間に最適配分する</td></tr>
              <tr><td>出題</td><td>望ましい困難 / 適応型テスト (CAT)</td><td>学習効率・測定効率が最大の問題を選ぶ</td></tr>
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginTop: 10 }}>
          生の学習イベント（解答・外部演習・スコア）のみを保存し、モデルの状態はすべて時系列再生で導出します（イベントソーシング）。
        </p>

        <h2>1. 記憶モデル: FSRS</h2>
        <p>
          各カードの記憶を安定度 <MathFormula tex="S" />（想起確率が 90% に落ちるまでの日数）と難しさ <MathFormula tex="D \in [1, 10]" /> で表し、経過 <MathFormula tex="t" /> 日後の想起確率を冪乗型忘却曲線でモデル化します。
        </p>
        <MathFormula block tex={String.raw`R(t, S) = \left(1 + \frac{19}{81}\cdot\frac{t}{S}\right)^{-0.5}, \qquad R(S, S) = 0.9`} />
        <p>
          復習評価は正誤と反応時間から自動判定（不正解・勘 → Again、速い正解 → Easy、遅い正解 → Hard）。忘れかけ（<MathFormula tex="R" /> が低い）で思い出すほど <MathFormula tex="S" /> が大きく伸び、目標保持率 <MathFormula tex="r" /> に対する次回間隔は次式で決まります。
        </p>
        <MathFormula block tex={String.raw`I = \frac{S}{19/81}\left(r^{-2} - 1\right)`} />

        <h2>2. 能力モデル: 多次元・動的ベイズ IRT</h2>
        <p>
          5 スキル <MathFormula tex="\theta = (\theta_{\text{語彙}}, \theta_{\text{文法}}, \theta_{\text{短文L}}, \theta_{\text{長文L}}, \theta_{\text{読解}})" /> に対し、3PL モデルを仮定します。
        </p>
        <MathFormula block tex={String.raw`P(y_i = 1 \mid \theta) = c_i + (1 - c_i)\,\sigma\!\left(a_i\,(w_i^\top \theta - b_i)\right)`} />
        <p>
          尤度が合成能力 <MathFormula tex="\theta_c = w^\top \theta" /> にのみ依存するランク 1 構造を利用し、1 次元 MAP（フィッシャースコアリング）から条件付きガウス分布で各スキルへ射影します（EKF 型更新）。観測前に微小なランダムウォーク分散を加えることで学習による能力成長を追跡します。
        </p>

        <h2>3. 得点モデル: テスト特性曲線</h2>
        <p>Part 内の問題難易度分布を probit 近似で周辺化し、期待素点から換算スコアとデルタ法による不確実性を算出します。</p>
        <MathFormula block tex={String.raw`P_p(\theta) = c_p + (1 - c_p)\,\sigma\!\left(\frac{a\,(w_p^\top\theta - \mu_p)}{\sqrt{1 + \pi a^2 s^2 / 8}}\right), \qquad \mathrm{Var}[S] \approx \sum_k G_k^2 \sigma_k^2`} />

        <h2>4. スコア予測: ロジット空間のカルマンフィルタ</h2>
        <p>
          スコアを <MathFormula tex="u = \mathrm{logit}\!\left(\frac{S-10}{980}\right)" /> へ変換し、累積学習時間 <MathFormula tex="H" /> を軸とするローカル線形トレンドを置きます。高得点ほど伸びが鈍る収穫逓減を自然に表現でき、目標達成確率は厳密に次式で求まります。
        </p>
        <MathFormula block tex={String.raw`u_{H+\Delta} = u_H + g_H\Delta + \varepsilon_u, \qquad P(S_{\text{exam}} \ge T) = 1 - \Phi\!\left(\frac{u_T - m_u}{s_u}\right)`} />

        <h2>5. 学習時間の最適配分</h2>
        <p>
          日次スナップショットへの共役ベイズ線形回帰で学習速度 <MathFormula tex="\lambda_k" /> を推定し、日内飽和を入れた凹効用を KKT 条件（water-filling）で最大化します。探索モードでは事後分布からサンプリングするトンプソン抽出を用います。
        </p>
        <MathFormula block tex={String.raw`V_k(t_k) = G_k\lambda_k\frac{\kappa}{60}\left(1 - e^{-t_k/\kappa}\right) \implies t_k^* = \kappa\max\!\left(0,\ \ln\frac{G_k\lambda_k}{60\nu}\right)`} />

        <h2>6. 出題選択（望ましい困難 / CAT）</h2>
        <p>
          通常ドリルでは期限到来復習のあと予測正答率 ≈ 65%（単語 50%）に近い未出題を選びます。実力診断（CAT）では 1 秒あたりのスコア予測分散の減少量が最大のユニットを逐次選択します。
        </p>
        <MathFormula block tex={String.raw`\Delta\mathrm{Var}[S] \approx \frac{(G^\top\Sigma w_i)^2\, I_i}{1 + I_i\, w_i^\top\Sigma w_i}`} />

        <h2>7. リーディングの時間配分モデル（時間切れによる期待失点）</h2>
        <p>
          Part 5・6 の実測ペース <MathFormula tex="\tau_5, \tau_6" />（秒/問）から Part 7 に残る時間 <MathFormula tex="T_7" /> を求め、読解速度 <MathFormula tex="v" /> [wpm]・Part 7 の総語数 <MathFormula tex="W_7 \approx 6600" />・探し読み係数 <MathFormula tex="\kappa = 1.25" /> から到達率 <MathFormula tex="f" /> を出します。到達できない問題は塗り絵（正答率 1/4）として期待失点を R 換算します。
        </p>
        <MathFormula block tex={String.raw`T_7 = 75 - \frac{30\tau_5 + 16\tau_6}{60},\qquad f = \min\!\left(1, \frac{T_7 v}{W_7\kappa}\right),\qquad L = 54\,(1-f)\max\!\left(p_7 - \tfrac14, 0\right)`} />

        <h2>8. 忘却曲線の個人化</h2>
        <p>
          FSRS の既定パラメータ（多数の学習者の平均）に対する個人差を、安定度の倍率 <MathFormula tex="k" /> 1 つで吸収します。復習ログの対数尤度に事前分布 <MathFormula tex="\log k \sim N(0, 0.5^2)" /> を加えて最大化（MAP）し、曲率から信用区間を出します。
        </p>
        <MathFormula block tex={String.raw`R_i(k) = \left(1 + \frac{19}{81}\cdot\frac{t_i}{k S_i}\right)^{-0.5},\qquad \hat k = \arg\max_k \sum_i \big[y_i\log R_i + (1-y_i)\log(1-R_i)\big] - \frac{(\log k)^2}{2\cdot 0.5^2}`} />

        <h2>9. ディクテーション / シャドーイングの採点</h2>
        <p>
          参照文と書き取り（音声認識結果）を正規化した単語列の最小編集アラインメント（レーベンシュタイン DP）から WER を計算。誤りを機能語（弱形で発音される語）と内容語に分け、聞き取れない原因が「音の変化」か「語彙」かを診断します。
        </p>
        <MathFormula block tex={String.raw`\mathrm{WER} = \frac{S + D + I}{N}`} />

        <h2>10. 失点の住所</h2>
        <p>
          Part ごとに「問題数 × 予測誤答率 × 1 問あたりの換算点（換算表の傾き）」で期待失点を求め、失点原因タグの分布と合わせて「今週の重点」を自動生成します。
        </p>
        <MathFormula block tex={String.raw`\text{期待失点}_p = n_p\,(1 - \bar P_p)\cdot\frac{\partial S}{\partial x}`} />
      </div>
    </div>
  );
}
