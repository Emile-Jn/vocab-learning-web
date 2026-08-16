import { createContext, useContext, useState, useEffect } from "react";
import { db } from '../utils/db';
import { WEIGHTS } from '../utils/fsrsWeights';
import { replayHistory, fsrsStats, computeFsrsFields } from '../utils/fsrs';

const AppDataContext = createContext();

// UUID helper
function uuidv4() {
  return ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>
    (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16)
  );
}

// Utility: parse dates safely
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const startOfWeek = () => {
  const d = new Date();
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
};

// Spaced repetition helpers
export function calculateEaseFactor(allLogs, wordId) {
  const mergedLogs = Object.values(allLogs).flat();
  const filteredLogs = mergedLogs.filter(l => l.wordID === wordId);
  if (filteredLogs.length === 0) return 1.0; // default ease factor is 1.0

  // Sort descending: newest first
  filteredLogs.sort((a, b) => new Date(b.dateTime) - new Date(a.dateTime));
  const latest = filteredLogs[0];
  const secondLatest = filteredLogs[1];

  if (latest.wasCorrect) {
    let n1 = 0;
    for (const log of filteredLogs) {
      if (log.wasCorrect) n1++;
      else break;
    }

    const t2 = secondLatest
      ? (new Date(latest.dateTime) - new Date(secondLatest.dateTime)) / 1000
      : 6.0 * 60 * 60; // default: 6 hours

    // Ease = n1 * 5 hours + t2 (seconds)
    return n1 * 5 * 60 * 60 + t2;
  } else {
    const n2 = filteredLogs.filter(l => l.wasCorrect).length;
    // Ease = n2 * 30 mins + 1 hour (seconds)
    return n2 * 30 * 60 + 60 * 60;
  }
}

export function calculateMemoryScore(easeFactor, wordLogs) {
  if (!wordLogs || wordLogs.length === 0) return 0.0;
  const dates = wordLogs.map(l => new Date(l.dateTime));
  const lastRevisionDate = new Date(Math.max(...dates));
  const timeSinceLastRevision = (new Date() - lastRevisionDate) / 1000; // in seconds
  if (timeSinceLastRevision <= 0) return easeFactor / 0.1;
  return easeFactor / timeSinceLastRevision;
}

// Stats & Metrics helper functions
export function getDailyStreak(allLogs) {
  const uniqueDays = [...new Set(allLogs.map(log => {
    const d = new Date(log.dateTime);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }))];

  uniqueDays.sort((a, b) => b - a); // descending

  if (uniqueDays.length === 0) return 0;

  const todayTime = startOfToday().getTime();
  const yesterdayTime = todayTime - 24 * 60 * 60 * 1000;

  const hasLogToday = uniqueDays.includes(todayTime);
  let expectedDay = hasLogToday ? todayTime : yesterdayTime;

  let streak = 0;
  for (const dayTime of uniqueDays) {
    if (dayTime === expectedDay) {
      streak++;
      expectedDay -= 24 * 60 * 60 * 1000;
    } else if (dayTime < expectedDay) {
      break;
    }
  }
  return streak;
}

export function getLogsMetrics(logs) {
  const uniqueWordIds = new Set(logs.map(l => l.wordID)).size;
  const totalLogs = logs.length;

  const today = startOfToday();
  const week = startOfWeek();

  const logsToday = logs.filter(l => new Date(l.dateTime) >= today);
  const logsWeek = logs.filter(l => new Date(l.dateTime) >= week);

  const uniqueToday = new Set(logsToday.map(l => l.wordID)).size;
  const uniqueWeek = new Set(logsWeek.map(l => l.wordID)).size;

  return {
    unique: {
      today: uniqueToday,
      week: uniqueWeek,
      total: uniqueWordIds
    },
    revisions: {
      today: logsToday.length,
      week: logsWeek.length,
      total: totalLogs
    }
  };
}

export function AppDataProvider({ children }) {
  const [languages, setLanguages] = useState([]);
  const [hiddenLanguages, setHiddenLanguages] = useState([]);
  const [words, setWords] = useState({});
  const [logs, setLogs] = useState({});
  const [loading, setLoading] = useState(true);

  // Persistent States mapped to LocalStorage (UserDefaults analogues)
  const [selectedLanguage, setSelectedLanguageState] = useState(() => {
    return localStorage.getItem("vocab_selectedLanguage") || null;
  });
  const [soundOn, setSoundOn] = useState(() => {
    const val = localStorage.getItem("vocab_soundOn");
    return val === null ? true : val === "true";
  });
  const [wordSpacing, setWordSpacing] = useState(() => {
    const val = localStorage.getItem("vocab_wordSpacing");
    return val === null ? 3 : parseInt(val, 10);
  });
  const [listSize, setListSize] = useState(() => {
    const val = localStorage.getItem("vocab_listSize");
    const parsed = val === null ? 20 : parseInt(val, 10);
    return parsed >= 5 ? parsed : 20;
  });
  const [hintTime, setHintTime] = useState(() => {
    const val = localStorage.getItem("vocab_hintTime");
    return val === null ? 4 : parseInt(val, 10);
  });
  const [planningHorizon, setPlanningHorizon] = useState(() => {
    const val = localStorage.getItem("vocab_planningHorizon");
    return val === null ? 7 : parseInt(val, 10);
  });
  const [targetRetention, setTargetRetention] = useState(() => {
    const val = localStorage.getItem("vocab_targetRetention");
    return val === null ? 0.9 : parseFloat(val);
  });
  const [interfaceLanguage, setInterfaceLanguage] = useState(() => {
    return localStorage.getItem("vocab_interfaceLanguage") || "English";
  });

  const setSelectedLanguage = (lang) => {
    setSelectedLanguageState(lang);
    if (lang) {
      localStorage.setItem("vocab_selectedLanguage", lang);
    } else {
      localStorage.removeItem("vocab_selectedLanguage");
    }
  };

  const saveSetting = (key, val, setter) => {
    setter(val);
    localStorage.setItem(`vocab_${key}`, val.toString());
  };

  // Synchronize memory scores based on logs
  const calculateAllMemoryScores = (loadedWords, loadedLogs) => {
    const now = new Date();
    const opts = { horizonDays: planningHorizon, desiredRetention: targetRetention };
    const updatedWords = { ...loadedWords };
    for (const [lang, wordList] of Object.entries(loadedWords)) {
      const langLogs = loadedLogs[lang] || [];
      const logsByWordID = {};
      langLogs.forEach(log => {
        if (!logsByWordID[log.wordID]) logsByWordID[log.wordID] = [];
        logsByWordID[log.wordID].push(log);
      });

      updatedWords[lang] = wordList.map(word => {
        const wordLogs = logsByWordID[word.id] || [];
        const ease = calculateEaseFactor(loadedLogs, word.id);
        const score = calculateMemoryScore(ease, wordLogs);

        // FSRS memory state + retention-gain priority
        const fsrs = computeFsrsFields(wordLogs, now, opts, WEIGHTS);

        // Count attempts
        const totalAttempts = wordLogs.length;
        const correctCount = wordLogs.filter(l => l.wasCorrect).length;

        return {
          ...word,
          easeFactor: ease,
          memoryScore: score,
          totalAttempts,
          correctCount,
          stability: fsrs.stability,
          difficulty: fsrs.difficulty,
          fsrsReviewed: fsrs.reviewed,
          lastReview: fsrs.lastReview,
          reps: fsrs.reps,
          lapses: fsrs.lapses,
          retrievability: fsrs.retrievability,
          fsrsPriority: fsrs.fsrsPriority,
          dueDays: fsrs.dueDays
        };
      });
    }
    return updatedWords;
  };

  const refreshData = async () => {
    setLoading(true);
    try {
      const data = await db.getData();
      const updatedWords = calculateAllMemoryScores(data.words, data.logs);
      setLanguages(data.languages);
      setHiddenLanguages(data.hiddenLanguages);
      setWords(updatedWords);
      setLogs(data.logs);
    } catch (e) {
      console.error("Failed to load data:", e);
    } finally {
      setLoading(false);
    }
  };

  // Initial load
  useEffect(() => {
    const initDB = async () => {
      await db.init();
      await refreshData();
    };
    initDB();
  }, []);

  // Sync memory scores periodically (e.g. on focus) to update elapsed time since last revision
  useEffect(() => {
    const interval = setInterval(() => {
      if (!loading && Object.keys(words).length > 0) {
        const now = new Date();
        const opts = { horizonDays: planningHorizon, desiredRetention: targetRetention };
        setWords(prevWords => {
          const nextWords = { ...prevWords };
          for (const [lang, list] of Object.entries(prevWords)) {
            nextWords[lang] = list.map(word => {
              const stats = fsrsStats(
                {
                  stability: word.stability || 0,
                  difficulty: word.difficulty || 0,
                  reviewed: !!word.fsrsReviewed,
                  lastReview: word.lastReview || null,
                  reps: word.reps || 0,
                  lapses: word.lapses || 0
                },
                now,
                opts,
                WEIGHTS
              );
              return {
                ...word,
                retrievability: stats.retrievability,
                fsrsPriority: stats.fsrsPriority,
                dueDays: stats.dueDays
              };
            });
          }
          return nextWords;
        });
      }
    }, 15000); // every 15s

    return () => clearInterval(interval);
  }, [loading, words, logs, planningHorizon, targetRetention]);

  const addNewLanguage = async (name) => {
    if (!name || name.trim() === "") return false;
    const cleanName = name.trim();
    
    // Simple SQLite table name validation analogue
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(cleanName)) {
      alert("Invalid Name: Please use only letters, numbers, and underscores, not starting with a number.");
      return false;
    }

    if (languages.includes(cleanName)) {
      alert(`The language "${cleanName}" already exists.`);
      return false;
    }

    setLoading(true);
    const res = await db.addLanguage(cleanName);
    setLanguages(res.languages);
    setHiddenLanguages(res.hiddenLanguages);
    
    // Add locally to cache
    setWords(prev => ({ ...prev, [cleanName]: prev[cleanName] || [] }));
    setLogs(prev => ({ ...prev, [cleanName]: prev[cleanName] || [] }));
    
    setLoading(false);
    return true;
  };

  const removeLanguage = async (name) => {
    setLoading(true);
    const res = await db.deleteLanguage(name);
    setLanguages(res.languages);
    setHiddenLanguages(res.hiddenLanguages);
    if (selectedLanguage === name) {
      setSelectedLanguage(null);
    }
    setLoading(false);
  };

  const recoverLanguage = async (name) => {
    setLoading(true);
    const res = await db.recoverLanguage(name);
    setLanguages(res.languages);
    setHiddenLanguages(res.hiddenLanguages);
    await refreshData(); // reload words/logs for recovered tables
  };

  const newWordPair = async (language, wordA, wordB) => {
    const wordPair = {
      id: uuidv4(),
      wordA: wordA.trim(),
      wordB: wordB.trim(),
      easeFactor: 1.0,
      totalAttempts: 0,
      correctCount: 0,
      memoryScore: 0.0,
      stability: 0,
      difficulty: 0,
      fsrsReviewed: false,
      lastReview: null,
      reps: 0,
      lapses: 0,
      retrievability: 0,
      fsrsPriority: 0,
      dueDays: null
    };
    
    await db.saveWord(language, wordPair);
    setWords(prev => ({
      ...prev,
      [language]: prev[language].map(w => w.id === wordPair.id ? wordPair : w).concat(
        prev[language].some(w => w.id === wordPair.id) ? [] : [wordPair]
      )
    }));
    await refreshData();
  };

  const removeWordPair = async (language, wordID) => {
    await db.deleteWord(language, wordID);
    setWords(prev => ({
      ...prev,
      [language]: prev[language].filter(w => w.id !== wordID)
    }));
    await refreshData();
  };

  const changeWordPair = async (language, wordPair) => {
    await db.saveWord(language, wordPair);
    setWords(prev => ({
      ...prev,
      [language]: prev[language].map(w => w.id === wordPair.id ? wordPair : w)
    }));
    await refreshData();
  };

  const logAction = async (language, wordPair, isCorrect) => {
    const logEntry = {
      wordID: wordPair.id,
      dateTime: new Date().toISOString(),
      wasCorrect: isCorrect
    };

    // Calculate new metrics for the word pair
    const langLogs = logs[language] || [];
    const nextLogs = [...langLogs, logEntry];
    const nextAllLogs = { ...logs, [language]: nextLogs };

    const ease = calculateEaseFactor(nextAllLogs, wordPair.id);
    const wordLogs = nextLogs.filter(l => l.wordID === wordPair.id);
    const score = calculateMemoryScore(ease, wordLogs);

    const opts = { horizonDays: planningHorizon, desiredRetention: targetRetention };
    const fsrs = computeFsrsFields(wordLogs, new Date(), opts, WEIGHTS);

    const updatedWordPair = {
      ...wordPair,
      easeFactor: ease,
      memoryScore: score,
      totalAttempts: wordLogs.length,
      correctCount: wordLogs.filter(l => l.wasCorrect).length,
      stability: fsrs.stability,
      difficulty: fsrs.difficulty,
      fsrsReviewed: fsrs.reviewed,
      lastReview: fsrs.lastReview,
      reps: fsrs.reps,
      lapses: fsrs.lapses,
      retrievability: fsrs.retrievability,
      fsrsPriority: fsrs.fsrsPriority,
      dueDays: fsrs.dueDays
    };

    // Save log + updated word pair
    const res = await db.saveLog(language, logEntry, updatedWordPair);
    
    setLogs(prev => ({ ...prev, [language]: res.logs || nextLogs }));
    setWords(prev => ({
      ...prev,
      [language]: prev[language].map(w => w.id === wordPair.id ? updatedWordPair : w)
    }));
  };

  const importWordPairs = async (language, list) => {
    let invalidCount = 0;
    setLoading(true);
    
    const wordPairsToSave = [];

    for (const entry of list) {
      if (!entry.wordA || !entry.wordB) {
        invalidCount++;
        continue;
      }
      const wordPair = {
        id: entry.id || uuidv4(),
        wordA: entry.wordA.trim(),
        wordB: entry.wordB.trim(),
        easeFactor: entry.easeFactor || 1.0,
        totalAttempts: entry.totalAttempts || 0,
        correctCount: entry.correctCount || 0,
        memoryScore: 0.0,
        stability: entry.stability || 0,
        difficulty: entry.difficulty || 0,
        fsrsReviewed: entry.fsrsReviewed || false,
        lastReview: entry.lastReview || null,
        reps: entry.reps || 0,
        lapses: entry.lapses || 0,
        retrievability: entry.retrievability || 0,
        fsrsPriority: entry.fsrsPriority || 0,
        dueDays: entry.dueDays || null
      };
      wordPairsToSave.push(wordPair);
    }

    if (wordPairsToSave.length > 0) {
      await db.saveWords(language, wordPairsToSave);
    }

    if (invalidCount > 0) {
      alert(`Warning: Out of ${list.length} pairs, ${invalidCount} were invalid and skipped.`);
    }

    await refreshData();
  };

  return (
    <AppDataContext.Provider value={{
      languages,
      hiddenLanguages,
      words,
      logs,
      loading,
      selectedLanguage,
      setSelectedLanguage,
      
      // Settings
      soundOn,
      setSoundOn: (val) => saveSetting("soundOn", val, setSoundOn),
      wordSpacing,
      setWordSpacing: (val) => saveSetting("wordSpacing", val, setWordSpacing),
      listSize,
      setListSize: (val) => saveSetting("listSize", val, setListSize),
      hintTime,
      setHintTime: (val) => saveSetting("hintTime", val, setHintTime),
      planningHorizon,
      setPlanningHorizon: (val) => saveSetting("planningHorizon", val, setPlanningHorizon),
      targetRetention,
      setTargetRetention: (val) => saveSetting("targetRetention", val, setTargetRetention),
      interfaceLanguage,
      setInterfaceLanguage: (val) => saveSetting("interfaceLanguage", val, setInterfaceLanguage),

      // Methods
      addNewLanguage,
      removeLanguage,
      recoverLanguage,
      newWordPair,
      removeWordPair,
      changeWordPair,
      logAction,
      importWordPairs,
      refreshData,
      isFallbackMode: db.isFallbackMode()
    }}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  return useContext(AppDataContext);
}
