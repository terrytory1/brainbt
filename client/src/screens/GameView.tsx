import type { PointerEvent } from 'react';
import { ARROWS, COLORS, type Question } from '@brain/shared';
import { Shape } from '../icons';

const RULE_LABEL = { parity: '홀수? 짝수?', size: '5보다 작다? 크다?' } as const;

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
    case 'flanker':
      return (
        <div className="gv">
          <div className="prompt arrows">
            {question.arrows.map((d, i) => (
              <span key={i} className={i === 2 ? 'center' : ''}>
                {ARROWS[d]}
              </span>
            ))}
          </div>
          <div className={question.choices.length === 4 ? 'dpad' : 'row2'}>
            {question.choices.map((d, i) => (
              <button key={d} className={`choice dir-${d}`} onPointerDown={press(i)}>
                {ARROWS[d]}
              </button>
            ))}
          </div>
        </div>
      );
    case 'switch':
      return (
        <div className="gv">
          <div className={`rule rule-${question.rule}`}>{RULE_LABEL[question.rule]}</div>
          <div className="prompt huge">{question.number}</div>
          <div className="row2">
            {question.choices.map((c, i) => (
              <button key={i} className={`choice rule-${question.rule}`} onPointerDown={press(i)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      );
    case 'count':
      return (
        <div className="gv">
          <div className="prompt small">
            <span className="target">
              <Shape symbol={question.target} />
            </span>{' '}
            몇 개?
          </div>
          <div className="count-grid" style={{ gridTemplateColumns: `repeat(${question.columns}, 1fr)` }}>
            {question.cells.map((c, i) => (
              <span key={i}>{c && <Shape symbol={c} size="60%" />}</span>
            ))}
          </div>
          <div className="row4">
            {question.choices.map((c, i) => (
              <button key={i} className="choice" onPointerDown={press(i)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      );
    case 'nback':
      return (
        <div className="gv">
          <div className="prompt small">{question.first ? '이 그림을 기억하세요' : '바로 전 그림과 같나요?'}</div>
          <div className="nback-card">
            <Shape symbol={question.symbol} size="55%" />
          </div>
          <div className={question.first ? 'stack' : 'row2'}>
            {question.choices.map((c, i) => (
              <button key={i} className="choice" onPointerDown={press(i)}>
                {c}
              </button>
            ))}
          </div>
        </div>
      );
  }
}
