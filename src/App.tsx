import { Routes, Route } from 'react-router-dom';
import HomePage from './components/HomePage';
import GameLibraryPage from './components/GameLibraryPage';
import PairedMatchesPage from './components/PairedMatchesPage';
import CsaNetworkPage from './components/CsaNetworkPage';
import CoachingStudiesPage from './components/CoachingStudiesPage';
import GamePage from './components/GamePage';
import PracticePage from './components/PracticePage';
import MistakePracticePage from './components/MistakePracticePage';
import PracticeExerciseDetail from './components/PracticeExerciseDetail';
import HelpPage from './components/HelpPage';
import AboutPage from './components/AboutPage';
import { EngineManagementPage } from './components/EngineManagementPage';
import { TauriGameDemo } from './components/TauriGameDemo';


import { ShogiController } from './usi/controller';
import { ShogiControllerProvider } from './context/ShogiControllerContext';

import './styles/themes.css';
import './App.css';
import './styles/shogi.css';
import './styles/settings.css';
import { useCallback, useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { PhysicalSize } from '@tauri-apps/api/dpi';
import { loadUsiMonitorState, saveUsiMonitorState, loadWindowSize, saveWindowSize } from './utils/persistence';
import { restoreWallpaper } from './utils/wallpaper';
import { useDynamicTheme } from './hooks/useDynamicTheme';

// --- Singleton ShogiController ---
const shogiController = new ShogiController();
// ---------------------------------

function App() {
  useDynamicTheme();
  const [isControllerInitialized, setIsControllerInitialized] = useState(shogiController.isInitialized());

  // USI Monitor state
  const [isUsiMonitorVisible, setIsUsiMonitorVisible] = useState(() => loadUsiMonitorState().isVisible);
  const [lastSentCommand, setLastSentCommand] = useState<string>('');
  const [lastReceivedCommand, setLastReceivedCommand] = useState<string>('');
  const [communicationHistory, setCommunicationHistory] = useState<Array<{
    id: string;
    timestamp: Date;
    direction: 'sent' | 'received';
    command: string;
    sessionId: string;
  }>>([]);
  const [sessions, setSessions] = useState<string[]>([]);

  useEffect(() => {
    const isTauriEnvironment =
      typeof window !== 'undefined' && typeof (window as any).__TAURI_INTERNALS__ === 'object';
    if (!isTauriEnvironment) {
      return;
    }

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    let unlisten: (() => void) | null = null;
    let isCancelled = false;

    const setupWindowSizePersistence = async () => {
      try {
        const currentWindow = getCurrentWindow();
        const storedSize = loadWindowSize();
        if (storedSize) {
          await currentWindow.setSize(new PhysicalSize(storedSize.width, storedSize.height));
        }

        unlisten = await currentWindow.onResized(({ payload }) => {
          if (resizeTimer) {
            clearTimeout(resizeTimer);
          }
          resizeTimer = setTimeout(() => {
            saveWindowSize({ width: payload.width, height: payload.height });
          }, 200);
        });

        if (isCancelled && unlisten) {
          unlisten();
        }
      } catch (error) {
        console.error('Failed to restore or persist window size:', error);
      }
    };

    setupWindowSizePersistence();

    return () => {
      isCancelled = true;
      if (resizeTimer) {
        clearTimeout(resizeTimer);
      }
      if (unlisten) {
        unlisten();
      }
    };
  }, []);

  useEffect(() => {
    saveUsiMonitorState({ isVisible: isUsiMonitorVisible });
  }, [isUsiMonitorVisible]);

  useEffect(() => {
    // USI communication event handlers
    const onUsiCommandSent = ({ command, sessionId }: { command: string, sessionId: string }) => {
      setLastSentCommand(command);
      const newEntry = {
        id: `sent-${Date.now()}-${Math.random()}`,
        timestamp: new Date(),
        direction: 'sent' as const,
        command,
        sessionId,
      };
      setCommunicationHistory(prev => [...prev, newEntry]);
    };

    const onUsiCommandReceived = ({ command, sessionId }: { command: string, sessionId: string }) => {
      setLastReceivedCommand(command);
      const newEntry = {
        id: `received-${Date.now()}-${Math.random()}`,
        timestamp: new Date(),
        direction: 'received' as const,
        command,
        sessionId,
      };
      setCommunicationHistory(prev => [...prev, newEntry]);
    };

    const onSessionCreated = ({ sessionId, engine }: { sessionId: string, engine: any }) => {
      setSessions(prev => [...prev, sessionId]);
      engine.on('usiCommandSent', onUsiCommandSent);
      engine.on('usiCommandReceived', onUsiCommandReceived);
    };

    shogiController.on('sessionCreated', onSessionCreated);

    if (!shogiController.isInitialized()) {
      shogiController.initialize().then(() => {
        setIsControllerInitialized(true);
      });
    }

    // Restore the user's choice before loading a default for first-time users.
    let wallpaperCancelled = false;
    void restoreWallpaper(() => wallpaperCancelled);

    return () => {
      wallpaperCancelled = true;
      shogiController.off('sessionCreated', onSessionCreated);
      // Engine cleanup is now handled by Tauri engines in GamePage
    };
  }, []); // Empty dependency array to run only once

  const handleToggleUsiMonitor = () => {
    setIsUsiMonitorVisible(prev => !prev);
  };
  const handleDismissUsiMonitor = useCallback(() => setIsUsiMonitorVisible(false), []);

  if (!isControllerInitialized) {
    return <div className="loading-screen">Initializing Engine...</div>;
  }

  return (
    <div className="app">
      <ShogiControllerProvider controller={shogiController}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/library" element={<GameLibraryPage />} />
          <Route path="/matches" element={<PairedMatchesPage />} />
          <Route path="/network" element={<CsaNetworkPage />} />
          <Route path="/coaching" element={<CoachingStudiesPage />} />
          <Route 
            path="/game" 
            element={<GamePage 
              isUsiMonitorVisible={isUsiMonitorVisible}
              lastSentCommand={lastSentCommand}
              lastReceivedCommand={lastReceivedCommand}
              communicationHistory={communicationHistory}
              sessions={sessions}
              onToggleUsiMonitor={handleToggleUsiMonitor}
              onDismissUsiMonitor={handleDismissUsiMonitor}
              clearUsiHistory={() => {
                setCommunicationHistory([]);
                setLastSentCommand('');
                setLastReceivedCommand('');
              }}
            />} 
          />
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/practice/mistakes" element={<MistakePracticePage />} />
          <Route path="/practice/:exerciseId" element={<PracticeExerciseDetail />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/engines" element={<EngineManagementPage />} />
          <Route path="/demo" element={<TauriGameDemo />} />

        </Routes>
      </ShogiControllerProvider>
    </div>
  );
}

export default App;
