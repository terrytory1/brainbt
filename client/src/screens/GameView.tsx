import type { PointerEvent } from 'react';
import { COLORS, type Question } from '@brain/shared';

/** 문제 종류별 화면. 반응속도를 위해 click 대신 pointerdown 사용 */
export function GameView({ question, onChoice }: { question: Question; onChoice: (i: number) => void }) {
  const press = (i: number) => (e: PointerEvent) => {
    e.preventDefault();
    onChoice(i);
  };

  switch (question.kind) {
    case 'math':
      return (
        <div className="gv">
          <div className="prompt">{question.expr}</div>
          <div className="grid2">
            {question.choices.map((c, i) => (
              <button key={i} className="choice" onPointerDown={press(i)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      );
    case 'stroop':
      return (
        <div className="gv">
          <div className="prompt stroop" style={{ color: COLORS[question.ink].hex }}>
            {COLORS[question.word].label}
          </div>
          <div className="grid2">
            {question.choices.map((c, i) => (
              <button
                key={i}
                className="choice"
                style={question.choiceInks ? { color: COLORS[question.choiceInks[i]].hex } : undefined}
                onPointerDown={press(i)}
              >
                {COLORS[c].label}
              </button>
            ))}
          </div>
        </div>
      );
    case 'compare':
      return (
        <div className="gv">
          <div className="prompt small">더 큰 쪽은?</div>
          <div className="stack">
            {question.choices.map((c, i) => (
              <button key={i} className="choice wide" onPointerDown={press(i)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      );
  }
}
