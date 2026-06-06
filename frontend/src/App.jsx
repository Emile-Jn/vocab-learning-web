import React, { useState } from 'react';
import { AppDataProvider, useAppData } from './context/AppDataContext';
import PlayView from './components/PlayView';
import WordsView from './components/WordsView';
import LogsView from './components/LogsView';
import SettingsView from './components/SettingsView';
import { Play, List, ClipboardList, Settings, Sparkles } from 'lucide-react';

function Dashboard() {
  const [activeTab, setActiveTab] = useState('play');
  const { loading } = useAppData();

  if (loading) {
    return (
      <div className="app-loader">
        <div className="loader-spinner"></div>
        <p>Syncing vocab data from Cloudflare KV...</p>
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* HEADER BAR */}
      <header className="app-header glass">
        <div className="app-branding">
          <Sparkles className="branding-icon animate-pulse" size={20} />
          <h1>VocabLearning</h1>
        </div>
        
        {/* DESKTOP TABS */}
        <nav className="header-nav">
          <button
            className={`nav-tab ${activeTab === 'play' ? 'active' : ''}`}
            onClick={() => setActiveTab('play')}
          >
            <Play size={16} fill={activeTab === 'play' ? 'currentColor' : 'none'} />
            Play
          </button>
          <button
            className={`nav-tab ${activeTab === 'words' ? 'active' : ''}`}
            onClick={() => setActiveTab('words')}
          >
            <List size={16} />
            Words
          </button>
          <button
            className={`nav-tab ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            <ClipboardList size={16} />
            Logs
          </button>
          <button
            className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={16} />
            Settings
          </button>
        </nav>
      </header>

      {/* VIEW PANEL */}
      <main className="app-main">
        {activeTab === 'play' && <PlayView />}
        {activeTab === 'words' && <WordsView />}
        {activeTab === 'logs' && <LogsView />}
        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* MOBILE BOTTOM NAV */}
      <nav className="mobile-nav glass">
        <button
          className={`mobile-tab-item ${activeTab === 'play' ? 'active' : ''}`}
          onClick={() => setActiveTab('play')}
        >
          <Play size={20} fill={activeTab === 'play' ? 'currentColor' : 'none'} />
          <span>Play</span>
        </button>
        <button
          className={`mobile-tab-item ${activeTab === 'words' ? 'active' : ''}`}
          onClick={() => setActiveTab('words')}
        >
          <List size={20} />
          <span>Words</span>
        </button>
        <button
          className={`mobile-tab-item ${activeTab === 'logs' ? 'active' : ''}`}
          onClick={() => setActiveTab('logs')}
        >
          <ClipboardList size={20} />
          <span>Logs</span>
        </button>
        <button
          className={`mobile-tab-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <AppDataProvider>
      <Dashboard />
    </AppDataProvider>
  );
}
