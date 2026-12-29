import { RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSession, useVocab } from '../context';
import { useSounds } from '../hooks';
import { useI18n, type I18n } from '../i18n';
import { checkAnswer, isClose, type AnswerResult } from '../quiz/answer';
import { answerCorrectly, hideAnswer, noteCloseGuess, showAnswer, type Quiz, type QuizStep } from '../quiz/quiz';

const FEEDBACK_MS = 1_500;
const SHORTCUT = /Mac|iP(hone|ad|od)/.test(navigator.userAgent) ? '⌘J' : 'Ctrl+J';

interface Props {
  quiz: Quiz;
  languageName: string;
  onChange: (quiz: Quiz) => void;
  onRestart: () => void;
  onLeave: () => void;
}

const feedbackText = (t: I18n['t'], result: Exclude<AnswerResult, 'empty'>) => t(`quiz.${result}`);

export function QuizCard({ quiz, languageName, onChange, onRestart, onLeave }: Props) {
  const { t } = useI18n();
  const { store } = useSession();
  const { settings, wordById, words } = useVocab();
  const playSound = useSounds(settings.soundOn);
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<{ result: Exclude<AnswerResult, 'empty'>; id: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);

  const current = quiz.queue[0];
  const word = wordById.get(current?.wordId ?? '');
  const answerVisible = quiz.hintUntil !== null;
  /** The answer stays until the user continues. */
  const answerHeld = quiz.hintUntil === 'continue';

  const apply = (step: QuizStep) => {
    if (step.log) store.addReview(step.log.wordId, step.log.correct, step.log.close);
    onChange(step.quiz);
  };

  const check = (answer: string): AnswerResult => {
    if (!word) return 'empty';
    const others = (words.get(word.languageId) ?? []).filter((other) => other.id !== word.id);
    return checkAnswer(answer, word.wordB, others.map((other) => other.wordB));
  };

  const submit = () => {
    if (!word || answerVisible) return;
    const result = check(input);
    if (result === 'empty') return;
    setFeedback((previous) => ({ result, id: (previous?.id ?? 0) + 1 }));
    if (result === 'correct') {
      playSound('applepay');
      setInput('');
      apply(answerCorrectly(quiz));
    } else {
      playSound('wrong');
      if (isClose(result)) onChange(noteCloseGuess(quiz));
      inputRef.current?.select();
    }
  };

  const reveal = () => {
    if (answerVisible) return;
    // What was typed counts, even if it was never submitted.
    const guessed = isClose(check(input)) ? noteCloseGuess(quiz) : quiz;
    setInput('');
    setFeedback(null);
    apply(showAnswer(guessed, settings.wordSpacing, Date.now() + settings.hintSeconds * 1000));
  };

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  // Hides the answer when its time is up, also after the page was reloaded meanwhile.
  const latest = useRef({ quiz, onChange, reveal });
  useEffect(() => {
    latest.current = { quiz, onChange, reveal };
  });
  const { hintUntil } = quiz;
  useEffect(() => {
    if (typeof hintUntil !== 'number') return;
    const remaining = Math.min(Math.max(hintUntil - Date.now(), 0), settings.hintSeconds * 1000);
    const timer = setTimeout(() => latest.current.onChange(hideAnswer(latest.current.quiz)), remaining);
    return () => clearTimeout(timer);
  }, [hintUntil, settings.hintSeconds]);

  useEffect(() => {
    if (answerHeld) continueRef.current?.focus();
    else if (!answerVisible) inputRef.current?.focus();
  }, [answerHeld, answerVisible, word?.id]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'j' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (!event.repeat) latest.current.reveal();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  return (
    <div className="quiz-main">
      <div className="quiz-card glass">
        <div className="language-indicator">
          {languageName}
          {current?.isNew && <span className="new-tag">{t('quiz.newWord')}</span>}
        </div>
        <button className="btn-corner top" onClick={onLeave} title={t('quiz.leave')} aria-label={t('quiz.leave')}>
          <X size={18} />
        </button>
        <div className="word-a">{word?.wordA}</div>

        <div className="input-container">
          <input
            ref={inputRef}
            type="text"
            className="quiz-input"
            placeholder={answerHeld ? '' : answerVisible ? t('quiz.wait') : t('quiz.input')}
            aria-label={t('quiz.input')}
            value={input}
            disabled={answerVisible}
            // Keyboard suggestions would give the answer away.
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.repeat && !event.nativeEvent.isComposing) submit();
            }}
          />
          <div role="status">
            {feedback && (
              <div
                key={feedback.id}
                className={`feedback-overlay ${feedback.result === 'correct' ? 'feedback-correct' : 'feedback-incorrect'}`}
              >
                {feedbackText(t, feedback.result)}
              </div>
            )}
          </div>
        </div>

        <div className="hint-container" role="status">
          {answerVisible && <div className="word-b-hint glow-text">{word?.wordB}</div>}
        </div>

        <div className="progress-container">
          <progress value={quiz.completed} max={quiz.total} className="quiz-progress" />
          <div className="progress-labels">
            <span>{t('quiz.progress', { done: quiz.completed, total: quiz.total })}</span>
            <span>{t('quiz.score', { score: quiz.score })}</span>
          </div>
        </div>

        {answerHeld ? (
          <button
            key="continue"
            ref={continueRef}
            className="btn btn-primary btn-continue"
            onClick={() => onChange(hideAnswer(quiz))}
            // Holding Enter down must not skip past the answer.
            onKeyDown={(event) => event.repeat && event.preventDefault()}
          >
            {t('quiz.continue')}
          </button>
        ) : (
          <button key="show" className="btn btn-hint" onClick={reveal} disabled={answerVisible}>
            {t('quiz.showAnswer', { shortcut: SHORTCUT })}
          </button>
        )}
        <button className="btn-corner bottom" onClick={onRestart} title={t('quiz.restart')} aria-label={t('quiz.restart')}>
          <RotateCcw size={18} />
        </button>
      </div>
    </div>
  );
}
