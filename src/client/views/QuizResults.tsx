import { Play } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n';
import type { Quiz } from '../quiz/quiz';

interface Props {
  quiz: Quiz;
  onRestart: () => void;
  onLeave: () => void;
}

export function QuizResults({ quiz, onRestart, onLeave }: Props) {
  const { t } = useI18n();
  const actions = useRef({ onRestart, onLeave });
  useEffect(() => {
    actions.current = { onRestart, onLeave };
  });

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === 'n') actions.current.onRestart();
      else if (key === 's') actions.current.onLeave();
      else return;
      event.preventDefault(); // Otherwise the letter is typed into the next quiz.
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  return (
    <div className="quiz-main">
      <div className="quiz-results-card glass">
        <h2>{t('quiz.done')}</h2>
        <div className="score-badge">
          <div className="score-num">{quiz.score}</div>
          <div className="score-total">{t('quiz.outOf', { total: quiz.total })}</div>
        </div>
        <p className="note">{t('quiz.scoreNote')}</p>
        <div className="results-actions">
          <button className="btn btn-primary btn-large" onClick={onRestart}>
            <Play size={18} fill="currentColor" aria-hidden="true" /> {t('quiz.new')}
          </button>
          <button className="btn btn-secondary btn-large" onClick={onLeave}>
            {t('quiz.switch')}
          </button>
        </div>
      </div>
    </div>
  );
}
