import { useState } from 'react';
import { CardSession, nextSession, type CardMode, type Session } from '../components/CardSession';
import { DeckSetup } from '../components/DeckSetup';
import { RateLadder, SpeakIcon } from '../components/speech';
import { CONTENT, type StudyItem } from '../core/content';
import type { Engine } from '../core/engine';

const GROUPS = [...new Set(CONTENT.readings.map((r) => r.group))];

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
}

export function NumbersPage({ engine, version, onDataChanged }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [rate, setRate] = useState(engine.settings().rate);

  const header = (
    <div className="page-header">
      <div>
        <h1 className="page-title">数字・単位・記号の読み方</h1>
        <div className="page-caption">温度・時間・組成・ミラー指数・数式・図番号・略語を、発表で口に出せるように（{CONTENT.readings.length} 項目）</div>
      </div>
    </div>
  );

  if (session) {
    return (
      <div>
        {header}
        <CardSession
          key={session.key}
          engine={engine}
          items={session.items}
          mode={session.mode}
          onExit={() => setSession(null)}
          onDataChanged={onDataChanged}
          onRestart={() => setSession(nextSession(session))}
        />
      </div>
    );
  }

  return (
    <div>
      {header}
      <DeckSetup
        engine={engine}
        deck="reading"
        version={version}
        title="表記を見て英語で読む"
        description="発表では「1200 °C」「10^-3 s^-1」「<001>」「Fig. 3(b)」を一瞬で口に出せることが大事です。聞き取りでも数字は最重要情報。"
        groups={GROUPS.map((g) => ({ key: g, label: g }))}
        modes={['ja2en', 'listen']}
        onStart={(items, mode, rebuild) => setSession({ items, mode, key: Date.now(), rebuild })}
      />
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <h2 className="section-title" style={{ margin: 0 }}>一覧</h2>
          <RateLadder rate={rate} onChange={setRate} />
        </div>
        {GROUPS.map((g) => (
          <div key={g} style={{ marginTop: 12 }}>
            <h3 className="sub-title">{g}</h3>
            <div className="table-wrap">
              <table>
                <tbody>
                  {CONTENT.readings
                    .filter((r) => r.group === g)
                    .map((r) => (
                      <tr key={r.id}>
                        <td style={{ width: 36 }}>
                          <SpeakIcon text={r.say} rate={rate} />
                        </td>
                        <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{r.notation}</td>
                        <td>
                          <div>{r.say}</div>
                          {r.note && <div className="muted" style={{ fontSize: '0.78rem' }}>{r.note}</div>}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
