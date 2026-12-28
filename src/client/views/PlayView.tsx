import { useEffect, useState } from 'react';
import { useSession, useToast, useVocab } from '../context';
import { cardOf } from '../data/store';
import { useI18n } from '../i18n';
import { createQuiz, loadQuiz, removeMissing, saveQuiz, selectWords, type Quiz } from '../quiz/quiz';
import { LanguageMenu } from './LanguageMenu';
import { QuizCard } from './QuizCard';
import { QuizResults } from './QuizResults';
import { StatsView } from './StatsView';

export function PlayView() {
  const { owner, store } = useSession();
  const { t } = useI18n();
  const toast = useToast();
  const state = useVocab();
  const [savedQuiz, setQuiz] = useState<Quiz | null>(() => loadQuiz(owner));

  const language = state.languages.find((l) => l.id === savedQuiz?.languageId && !l.hidden);
  const checked =
    savedQuiz && language ? removeMissing(savedQuiz, (id) => state.wordById.get(id)?.deleted === false) : null;
  const quiz = checked && checked.total > 0 ? checked : null;

  // A finished quiz is not kept, so coming back later shows the languages.
  useEffect(() => saveQuiz(owner, quiz), [owner, quiz]);

  const start = (languageId: string) => {
    // Read the store directly, so words are chosen using the very latest answers.
    const latest = store.getState();
    const words = latest.words.get(languageId) ?? [];
    if (!words.length) {
      toast(t('play.noWords'), 'error');
      return;
    }
    const { planningHorizon, listSize } = latest.settings;
    const selected = selectWords(words, (id) => cardOf(latest, id), {
      now: Date.now(),
      horizonDays: planningHorizon,
      size: listSize,
    });
    setQuiz(createQuiz(languageId, selected));
  };

  if (!quiz || !language) {
    return (
      <div className="play-layout">
        <LanguageMenu onStart={start} />
        <StatsView />
      </div>
    );
  }
  if (!quiz.queue.length) {
    return (
      <div className="play-layout">
        <QuizResults quiz={quiz} onRestart={() => start(language.id)} onLeave={() => setQuiz(null)} />
        <StatsView />
      </div>
    );
  }
  return (
    <QuizCard
      quiz={quiz}
      languageName={language.name}
      onChange={setQuiz}
      onRestart={() => start(language.id)}
      onLeave={() => setQuiz(null)}
    />
  );
}
