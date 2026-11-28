import { CATEGORIES, GAMES, SCORE, TIMING, generateQuestion, type GameId } from '@brain/shared';
import { GameArt, IconBack } from '../icons';
import { GameView } from './GameView';

/** 예시 문제: 조금 어려워진 단계(6번째 문제)를 보여준다 */
const EXAMPLE_SEED = 20261128;

export function Rules({ onClose }: { onClose: () => void }) {
  return (
    <main className="screen rules">
      <div className="screen-head">
        <button className="icon-btn" aria-label="뒤로" onClick={onClose}>
          <IconBack size={22} />
        </button>
        <h2 className="screen-title">게임 설명</h2>
        <span />
      </div>

      <section className="card rules-basic">
        <h3>기본 규칙</h3>
        <ul>
          <li>
            한 판은 <b>3라운드</b>예요. 계산 · 집중 · 관찰·기억에서 하나씩 랜덤으로 나와요.
          </li>
          <li>
            라운드마다 <b>{TIMING.roundMs / 1000}초</b> 동안 최대한 많이 맞히세요. 두 사람은 똑같은 문제를 받아요.
          </li>
          <li>
            정답 <b>+{SCORE.base}점</b>, 연속으로 맞히면 콤보 보너스가 붙어요 (최대 +
            {(SCORE.maxCombo - 1) * SCORE.comboBonus}).
          </li>
          <li>
            오답은 <b>−{SCORE.wrongPenalty}점</b>, 콤보도 끊겨요. 찍기보다 정확하게!
          </li>
          <li>세 라운드 점수를 합쳐서 높은 쪽이 이겨요.</li>
          <li>
            <b>빠른 대전</b>만 랭크 점수가 바뀌어요. 친구 대전 · 도전장은 경험치와 미션이 쌓이고, 연습은 어디에도
            기록되지 않아요.
          </li>
        </ul>
      </section>

      {Object.values(CATEGORIES).map((cat) => (
        <section key={cat.name}>
          <h3 className="section-title">{cat.name}</h3>
          <div className="rule-grid">
            {cat.games.map((g: GameId) => (
              <article key={g} className="card rule-card">
                <div className="rule-head">
                  <GameArt game={g} size={44} />
                  <h3>{GAMES[g].name}</h3>
                </div>
                <ul>
                  {GAMES[g].rules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                <div className="example" aria-label={`${GAMES[g].name} 예시`}>
                  <span className="example-label">예시</span>
                  <GameView question={generateQuestion(g, EXAMPLE_SEED, 6)} onChoice={() => {}} />
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
