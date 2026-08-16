import { useState, useEffect, useRef } from 'react';
import { useAppData } from '../context/AppDataContext';
import { db } from '../utils/db';
import StatsView from './StatsView';
import { Play, Plus, Trash2, RotateCcw } from "lucide-react";

// localStorage helpers for quiz state persistence
const QUIZ_STATE_KEY = "vocab_quizState";

const loadQuizState = () => {
  try {
    const saved = localStorage.getItem(QUIZ_STATE_KEY);
    if (saved) {
      const state = JSON.parse(saved);
      // Validate that the saved state has the required fields
      if (state.currentWord && state.wordPairsToReview && state.selectedLanguage) {
        return state;
      }
    }
  } catch {
    // Ignore parse errors
  }
  return null;
};

const saveQuizState = (state) => {
  try {
    localStorage.setItem(QUIZ_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
};

const clearQuizState = () => {
  try {
    localStorage.removeItem(QUIZ_STATE_KEY);
  } catch {
    // Ignore storage errors
  }
};

export default function PlayView() {
  const {
    languages,
    hiddenLanguages,
    words,
    selectedLanguage,
    setSelectedLanguage,
    soundOn,
    wordSpacing,
    listSize,
    hintTime,
    addNewLanguage,
    removeLanguage,
    recoverLanguage,
    logAction,
    importWordPairs,
    refreshData
  } = useAppData();

  // Load saved quiz state from localStorage
  const savedQuizState = loadQuizState();

  // Quiz state - initialize from localStorage if available
  const [currentWord, setCurrentWord] = useState(savedQuizState?.currentWord || null);
  const [userInput, setUserInput] = useState("");
  const [score, setScore] = useState(savedQuizState?.score || 0);
  const [progress, setProgress] = useState(savedQuizState?.progress || 0);
  const [maxProgress, setMaxProgress] = useState(savedQuizState?.maxProgress || 20);
  const [showHint, setShowHint] = useState(false);
  const [canProgress, setCanProgress] = useState(true);
  const [wordPairsToReview, setWordPairsToReview] = useState(savedQuizState?.wordPairsToReview || []);
  const [feedbackText, setFeedbackText] = useState(null);
  const [feedbackColor, setFeedbackColor] = useState("green");
  const [isCheckingAnswer, setIsCheckingAnswer] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  // Modal dialog states
  const [showAddModal, setShowAddModal] = useState(false);
  const [newLangName, setNewLangName] = useState("");
  const [showRemoveModal, setShowRemoveModal] = useState(false);
  const [showRecoverModal, setShowRecoverModal] = useState(false);

  const inputRef = useRef(null);
  const hintTimerRef = useRef(null);
  const advanceTimerRef = useRef(null);

  const determinants = ["der", "die", "das"];

  // Save quiz state to localStorage whenever it changes
  useEffect(() => {
    // Only save if there's an active quiz (currentWord exists). A finished
    // quiz (currentWord === null) must be cleared from storage, otherwise
    // navigating away and back would resurrect it with leftover words.
    if (currentWord && selectedLanguage) {
      saveQuizState({
        currentWord,
        wordPairsToReview,
        score,
        progress,
        maxProgress,
        selectedLanguage
      });
    } else {
      clearQuizState();
    }
  }, [currentWord, wordPairsToReview, score, progress, maxProgress, selectedLanguage]);

  // Restore selectedLanguage from saved quiz state if not set
  useEffect(() => {
    if (!selectedLanguage && savedQuizState?.selectedLanguage) {
      setSelectedLanguage(savedQuizState.selectedLanguage);
    }
  }, []); // Only run on mount

  // Play Sound helper
  const playSound = (soundName) => {
    if (!soundOn) return;
    const audio = new Audio(`/sounds/${soundName}.mp3`);
    audio.play().catch(e => console.warn("Audio play blocked by browser:", e));
  };

  // Load default vocabulary list
  const loadDefaultLanguage = async (name, url) => {
    setIsImporting(true);
    try {
      const success = await addNewLanguage(name);
      if (!success) {
        setIsImporting(false);
        return;
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load default vocab file.");
      const list = await res.json();
      await importWordPairs(name, list);
      alert(`Successfully imported ${list.length} words for ${name}!`);
      await refreshData();
    } catch (e) {
      alert("Error loading default language: " + e.message);
    } finally {
      setIsImporting(false);
    }
  };

  // Start game / quiz
  const startGame = async (langOverride) => {
    const lang = langOverride || selectedLanguage;
    if (!lang) return;
    
    // Clear any saved quiz state when starting a new quiz
    clearQuizState();
    
    // 1. Fetch fresh data from database to ensure we have latest words
    let langWords = [];
    try {
      const data = await db.getData();
      langWords = data.words[lang] || [];
    } catch {
      // If fetch fails, fall back to context words
      langWords = words[lang] || [];
    }
    
    if (langWords.length === 0) {
      alert("This language has no vocab yet. Add vocab in the Words section.");
      return;
    }

    // 2. Sort words by FSRS retention-gain priority descending, so we review the
    //    words where an extra revision recovers the most memory (not too easy,
    //    not too hard). Ties keep a stable order.
    const sorted = [...langWords].sort(
      (a, b) => (b.fsrsPriority ?? 0) - (a.fsrsPriority ?? 0)
    );
    const selected = sorted.slice(0, listSize).map(w => ({ wordPair: w, hintShown: false }));
    
    // 3. Shuffle
    for (let i = selected.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [selected[i], selected[j]] = [selected[j], selected[i]];
    }

    setWordPairsToReview(selected);
    setMaxProgress(selected.length);
    setProgress(0);
    setScore(0);
    setCanProgress(true);

    const first = selected[0];
    if (first) {
      setCurrentWord(first);
      setWordPairsToReview(selected.slice(1));
    }
    setUserInput("");
    setShowHint(false);
  };

  // Next word
  const nextWord = (remainingList = wordPairsToReview) => {
    if (remainingList.length === 0) {
      setCurrentWord(null);
    } else {
      const next = remainingList[0];
      setCurrentWord(next);
      setWordPairsToReview(remainingList.slice(1));
    }
    setUserInput("");
  };

  // Check Answer
  const checkAnswer = () => {
    if (!currentWord || showHint || isCheckingAnswer) return;

    setIsCheckingAnswer(true);
    setTimeout(() => setIsCheckingAnswer(false), 2000);

    const correctAnswer = currentWord.wordPair.wordB;
    const isCorrect = userInput.trim() === correctAnswer.trim();

    if (isCorrect) {
      playSound("applepay");
      
      if (!currentWord.hintShown) {
        setScore(prev => prev + 1);
        // Log correct first try
        logAction(selectedLanguage, currentWord.wordPair, true);
      }

      if (canProgress) {
        setProgress(prev => prev + 1);
      } else {
        setCanProgress(true);
      }

      setFeedbackColor("feedback-correct");
      setFeedbackText("Correct!");
      if (inputRef.current) inputRef.current.select();

      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      nextWord();
      advanceTimerRef.current = setTimeout(() => {
        setFeedbackText(null);
      }, 1500);
    } else {
      playSound("wrong");
      setFeedbackColor("feedback-incorrect");

      // Diagnostics matching SwiftUI version
      const userSplit = userInput.trim().split(" ");
      const correctSplit = correctAnswer.trim().split(" ");

      if (
        userSplit.length === correctSplit.length &&
        determinants.includes(userSplit[0]) &&
        determinants.includes(correctSplit[0]) &&
        userSplit[0] !== correctSplit[0]
      ) {
        setFeedbackText("Incorrect gender!");
      } else if (
        userInput.replace(/\s+/g, "") === correctAnswer.replace(/\s+/g, "")
      ) {
        setFeedbackText("Mind the spaces!");
      } else if (userInput.toLowerCase() === correctAnswer.toLowerCase()) {
        setFeedbackText("Case sensitive!");
      } else if (
        userInput.replace(/\s+/g, "").toLowerCase() ===
        correctAnswer.replace(/\s+/g, "").toLowerCase()
      ) {
        setFeedbackText("Careful with spaces and case sensitivity!");
      } else {
        setFeedbackText("Try again!");
      }

      if (inputRef.current) inputRef.current.select();
      setTimeout(() => setFeedbackText(null), 1000);
    }
  };

  // Show Hint / Answer
  const triggerShowHint = () => {
    if (showHint || !currentWord) return;

    setShowHint(true);
    // Log wrong action
    logAction(selectedLanguage, currentWord.wordPair, false);

    // Re-insert the current word `wordSpacing` positions ahead in the queue
    // so the user must translate it again a few words later.
    setWordPairsToReview(prev => {
      if (!prev) return prev;
      const insertIndex = Math.min(Math.max(wordSpacing - 1, 0), prev.length);
      const reinserted = { ...currentWord, hintShown: false };
      const next = [...prev];
      next.splice(insertIndex, 0, reinserted);
      return next;
    });

    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);

    hintTimerRef.current = setTimeout(() => {
      setShowHint(false);
      // Mark the word as having had the hint shown so the score isn't
      // incremented when the user eventually answers correctly.
      setCurrentWord(prev => prev ? { ...prev, hintShown: true } : prev);
      // This word pair won't count as progress because it will be repeated;
      // the re-inserted copy later counts toward progress if answered
      // correctly without showing the hint again.
      setCanProgress(false);
      // Restore focus to input so the user can type
      if (inputRef.current) inputRef.current.focus();
    }, hintTime * 1000);
  };

  // Auto-focus input when current word changes
  useEffect(() => {
    if (currentWord && inputRef.current && !showHint) {
      inputRef.current.focus();
    }
  }, [currentWord, showHint]);

  // Keyboard Shortcuts hook
  useEffect(() => {
    const handleKeyDown = (e) => {
      const activeEl = document.activeElement;
      const isInput = activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA';

      if (e.key.toLowerCase() === 'j' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        triggerShowHint();
      } else if (e.key.toLowerCase() === 's' && !isInput && !currentWord) {
        clearQuizState();
        setSelectedLanguage(null);
      } else if (e.key.toLowerCase() === 'n' && !isInput && !currentWord) {
        startGame();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentWord, wordPairsToReview, showHint, isCheckingAnswer, wordSpacing, hintTime, selectedLanguage]);

  // Clean up timers on unmount only (not on every re-render)
  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  return (
    <div className="tab-container play-tab">
      {/* LANGUAGE SELECTION SCREEN */}
      {!selectedLanguage ? (
        <div className="language-selector-view">
          <div className="selector-main">
            <h2>Vocab Practice</h2>
            {languages.length === 0 ? (
              <p className="subtitle">Start using the app by adding a language</p>
            ) : (
              <p className="subtitle">Select a language to start practicing</p>
            )}

            <div className="languages-grid">
              {languages.map((lang) => (
                <button
                  key={lang}
                  className="btn btn-language glow-hover"
                  onClick={async () => {
                    // Fetch fresh words from database
                    let langWords = [];
                    try {
                      const data = await db.getData();
                      langWords = data.words[lang] || [];
                    } catch {
                      langWords = words[lang] || [];
                    }
                    
                    if (langWords.length === 0) {
                      alert("This language has no vocab yet. Add vocab in the Words section.");
                    } else {
                      setSelectedLanguage(lang);
                      startGame(lang);
                    }
                  }}
                >
                  <Play size={18} fill="currentColor" />
                  {lang}
                </button>
              ))}
            </div>

            {languages.length === 0 && (
              <div className="onboarding-box glass" style={{ marginTop: '10px', padding: '24px', maxWidth: '380px', width: '100%', borderRadius: '12px' }}>
                <h4 style={{ marginBottom: '12px', fontSize: '1rem', color: 'var(--secondary)' }}>
                  Pre-load Default Vocabularies
                </h4>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '16px', lineHeight: '1.4' }}>
                  Quickly start practicing by seeding the app with default JSON lists.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <button
                    className="btn btn-primary"
                    disabled={isImporting}
                    onClick={() => loadDefaultLanguage("Deutsch", "/data/Deutsch.json")}
                  >
                    {isImporting ? "Seeding..." : "Load German (Deutsch)"}
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={isImporting}
                    onClick={() => loadDefaultLanguage("Slovensky", "/data/slovensky_raw.json")}
                  >
                    {isImporting ? "Seeding..." : "Load Slovak (Slovensky)"}
                  </button>
                </div>
              </div>
            )}

            <div className="selector-actions" style={{ marginTop: '30px' }}>
              <button className="btn btn-secondary" onClick={() => setShowAddModal(true)} disabled={isImporting}>
                <Plus size={16} /> Add Language
              </button>
              
              {languages.length > 0 && (
                <button className="btn btn-danger-outline" onClick={() => setShowRemoveModal(true)} disabled={isImporting}>
                  <Trash2 size={16} /> Remove Language
                </button>
              )}

              {hiddenLanguages.length > 0 && (
                <button className="btn btn-secondary" onClick={() => setShowRecoverModal(true)} disabled={isImporting}>
                  <RotateCcw size={16} /> Recover Language
                </button>
              )}
            </div>
          </div>
          
          <StatsView />
        </div>
      ) : (
        /* ONGOING QUIZ SCREEN */
        <div className="quiz-view">
          <div className="quiz-main">
            {currentWord ? (
              <div className="quiz-card glass">
                <div className="language-indicator">{selectedLanguage}</div>
                <div className="word-a">{currentWord.wordPair.wordA}</div>

                <div className="input-container">
                  <input
                    ref={inputRef}
                    type="text"
                    className="quiz-input"
                    placeholder={showHint ? "Please wait..." : "Enter translation"}
                    value={userInput}
                    onChange={(e) => setUserInput(e.target.value)}
                    disabled={showHint}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        checkAnswer();
                      }
                    }}
                  />
                  {feedbackText && (
                    <div className={`feedback-overlay ${feedbackColor}`}>
                      {feedbackText}
                    </div>
                  )}
                </div>

                <div className="hint-container">
                  {showHint ? (
                    <div className="word-b-hint glow-text">{currentWord.wordPair.wordB}</div>
                  ) : (
                    <div className="word-b-hint empty">&nbsp;</div>
                  )}
                </div>

                <div className="progress-container">
                  <progress value={progress} max={maxProgress} className="quiz-progress" />
                  <div className="progress-labels">
                    <span>Progress: {progress} / {maxProgress}</span>
                    <span>Score: {score}</span>
                  </div>
                </div>

                <div className="quiz-actions">
                  <button
                    className="btn btn-hint"
                    onClick={triggerShowHint}
                    disabled={showHint}
                  >
                    Show Answer (⌘+J)
                  </button>
                </div>

                <button
                  className="btn btn-restart"
                  onClick={() => startGame()}
                  title="Restart quiz"
                >
                  <RotateCcw size={18} />
                </button>
              </div>
            ) : (
              /* QUIZ END / RESULTS SCREEN */
              <div className="quiz-results-card glass">
                <h2>Quiz Completed!</h2>
                <div className="score-badge">
                  <div className="score-num">{score}</div>
                  <div className="score-total">out of {maxProgress}</div>
                </div>

                <div className="results-actions">
                  <button className="btn btn-primary btn-large" onClick={() => startGame()}>
                    <Play size={18} fill="currentColor" /> Start New Quiz
                  </button>
                  <button className="btn btn-secondary btn-large" onClick={() => {
                    clearQuizState();
                    setSelectedLanguage(null);
                    setProgress(0);
                  }}>
                    Switch Language (S)
                  </button>
                </div>
              </div>
            )}
          </div>
          {!currentWord && <StatsView />}
        </div>
      )}

      {/* MODALS */}
      {/* 1. ADD LANGUAGE MODAL */}
      {showAddModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass">
            <h3>Add New Language</h3>
            <p>Enter the name of the language (letters, numbers, underscores only):</p>
            <input
              type="text"
              className="modal-input"
              value={newLangName}
              onChange={(e) => setNewLangName(e.target.value)}
              placeholder="e.g. Deutsch"
              autoFocus
            />
            <div className="modal-actions">
              <button
                className="btn btn-primary"
                onClick={async () => {
                  const success = await addNewLanguage(newLangName);
                  if (success) {
                    setShowAddModal(false);
                    setNewLangName("");
                  }
                }}
              >
                Create
              </button>
              <button className="btn btn-secondary" onClick={() => {
                setShowAddModal(false);
                setNewLangName("");
              }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. REMOVE LANGUAGE MODAL */}
      {showRemoveModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass">
            <h3>Remove Language</h3>
            <p>Select a language to remove. This will hide it from the active list but preserve its data in the database:</p>
            <div className="modal-list">
              {languages.map(lang => (
                <button
                  key={lang}
                  className="btn btn-danger-outline modal-list-item"
                  onClick={async () => {
                    if (confirm(`Are you sure you want to remove ${lang}?`)) {
                      await removeLanguage(lang);
                      setShowRemoveModal(false);
                    }
                  }}
                >
                  Remove {lang}
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setShowRemoveModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. RECOVER LANGUAGE MODAL */}
      {showRecoverModal && (
        <div className="modal-backdrop">
          <div className="modal-content glass">
            <h3>Recover Language</h3>
            <p>Select a previously hidden language to restore:</p>
            <div className="modal-list">
              {hiddenLanguages.map(lang => (
                <button
                  key={lang}
                  className="btn btn-secondary modal-list-item"
                  onClick={async () => {
                    await recoverLanguage(lang);
                    setShowRecoverModal(false);
                  }}
                >
                  Recover {lang}
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setShowRecoverModal(false)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
