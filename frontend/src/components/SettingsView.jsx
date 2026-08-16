import { useAppData } from '../context/AppDataContext';
import { Volume2, VolumeX, Minus, Plus, Globe } from 'lucide-react';

export default function SettingsView() {
  const {
    soundOn,
    setSoundOn,
    wordSpacing,
    setWordSpacing,
    listSize,
    setListSize,
    hintTime,
    setHintTime,
    planningHorizon,
    setPlanningHorizon,
    targetRetention,
    setTargetRetention,
    interfaceLanguage,
    setInterfaceLanguage,
    isFallbackMode
  } = useAppData();

  const increment = (val, setVal, max, step = 1) => {
    if (val + step <= max) setVal(val + step);
  };

  const decrement = (val, setVal, min, step = 1) => {
    if (val - step >= min) setVal(val - step);
  };

  return (
    <div className="tab-container settings-tab">
      <div className="settings-content glass">
        <h2>Settings</h2>

        {/* 1. SOUND TOGGLE */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">Sound Effects</span>
            <span className="settings-desc">Play correct/wrong chimes during practice</span>
          </div>
          <button 
            className={`btn-toggle ${soundOn ? 'active' : ''}`}
            onClick={() => setSoundOn(!soundOn)}
          >
            <div className="toggle-slider" />
            {soundOn ? <Volume2 size={14} className="toggle-icon-on" /> : <VolumeX size={14} className="toggle-icon-off" />}
          </button>
        </div>

        {/* 2. INCORRECT ANSWER SPACING */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">Incorrect answer spacing</span>
            <span className="settings-desc">How many cards before an incorrect word repeats</span>
          </div>
          <div className="stepper-control">
            <button className="stepper-btn" onClick={() => decrement(wordSpacing, setWordSpacing, 1)} disabled={wordSpacing <= 1}>
              <Minus size={14} />
            </button>
            <span className="stepper-value">{wordSpacing}</span>
            <button className="stepper-btn" onClick={() => increment(wordSpacing, setWordSpacing, 5)} disabled={wordSpacing >= 5}>
              <Plus size={14} />
            </button>
          </div>
        </div>

        {/* 3. LIST SIZE */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">List size</span>
            <span className="settings-desc">Number of flashcard words per quiz session</span>
          </div>
          <div className="stepper-control">
            <button className="stepper-btn" onClick={() => decrement(listSize, setListSize, 10, 5)} disabled={listSize <= 10}>
              <Minus size={14} />
            </button>
            <span className="stepper-value">{listSize}</span>
            <button className="stepper-btn" onClick={() => increment(listSize, setListSize, 50, 5)} disabled={listSize >= 50}>
              <Plus size={14} />
            </button>
          </div>
        </div>

        {/* 4. HINT TIMER */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">Hint display time</span>
            <span className="settings-desc">Seconds the translation is shown when skipping</span>
          </div>
          <div className="stepper-control">
            <button className="stepper-btn" onClick={() => decrement(hintTime, setHintTime, 1)} disabled={hintTime <= 1}>
              <Minus size={14} />
            </button>
            <span className="stepper-value">{hintTime}s</span>
            <button className="stepper-btn" onClick={() => increment(hintTime, setHintTime, 10)} disabled={hintTime >= 10}>
              <Plus size={14} />
            </button>
          </div>
        </div>

        {/* 5. FSRS PLANNING HORIZON */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">Retention planning horizon</span>
            <span className="settings-desc">Days ahead used to weigh the value of a review</span>
          </div>
          <div className="stepper-control">
            <button className="stepper-btn" onClick={() => decrement(planningHorizon, setPlanningHorizon, 1)} disabled={planningHorizon <= 1}>
              <Minus size={14} />
            </button>
            <span className="stepper-value">{planningHorizon}d</span>
            <button className="stepper-btn" onClick={() => increment(planningHorizon, setPlanningHorizon, 30)} disabled={planningHorizon >= 30}>
              <Plus size={14} />
            </button>
          </div>
        </div>

        {/* 6. FSRS TARGET RETENTION */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">Target retention</span>
            <span className="settings-desc">Desired recall probability the scheduler aims for</span>
          </div>
          <div className="stepper-control">
            <button className="stepper-btn" onClick={() => setTargetRetention(Math.max(0.7, +(targetRetention - 0.05).toFixed(2)))} disabled={targetRetention <= 0.7}>
              <Minus size={14} />
            </button>
            <span className="stepper-value">{(targetRetention * 100).toFixed(0)}%</span>
            <button className="stepper-btn" onClick={() => setTargetRetention(Math.min(0.95, +(targetRetention + 0.05).toFixed(2)))} disabled={targetRetention >= 0.95}>
              <Plus size={14} />
            </button>
          </div>
        </div>

        {/* 5. INTERFACE LANGUAGE */}
        <div className="settings-row">
          <div className="settings-info">
            <span className="settings-label">Interface Language</span>
            <span className="settings-desc">App language interface selection</span>
          </div>
          <div className="select-wrapper">
            <Globe size={14} className="select-icon" />
            <select 
              value={interfaceLanguage}
              onChange={(e) => setInterfaceLanguage(e.target.value)}
              className="settings-select"
            >
              <option value="English">English</option>
            </select>
          </div>
        </div>

        {/* DATABASE CONNECTION STATUS */}
        <div className="connection-status-box">
          <div className="status-label">Database Status:</div>
          <div className="status-indicator-row">
            <span className={`status-dot ${isFallbackMode ? 'fallback' : 'connected'}`} />
            <span className="status-text">
              {isFallbackMode 
                ? "Running in Local Offline Fallback Mode (LocalStorage)" 
                : "Connected to Cloudflare Worker KV API"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
