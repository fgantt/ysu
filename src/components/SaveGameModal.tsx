import React, { useState, useEffect } from 'react';
import './SaveGameModal.css';
import { GameFormat, GameData, generateGame } from '../utils/gameFormats';

interface SaveGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string, format: GameFormat) => void;
  gameData: GameData | null;
}

const SaveGameModal: React.FC<SaveGameModalProps> = ({ isOpen, onClose, onSave, gameData }) => {
  const [name, setName] = useState('');
  const [format, setFormat] = useState<GameFormat>('json');
  const [exportText, setExportText] = useState('');
  const [exportError, setExportError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [activeTab, setActiveTab] = useState<'save' | 'export'>('save');

  useEffect(() => {
    if (gameData && isOpen) {
      console.log('SaveGameModal - moves count:', gameData.moves?.length || 0);
      try {
        const generated = generateGame(gameData, format);
        setExportText(generated);
        setExportError('');
      } catch (error) {
        console.error('SaveGameModal - error generating game:', error);
        setExportText('');
        setExportError(error instanceof Error ? error.message : String(error));
      }
    }
  }, [gameData, format, isOpen]);

  const handleSave = () => {
    if (name && !exportError) {
      try { setSaveError(''); onSave(name, format); }
      catch (error) { setSaveError(error instanceof Error ? error.message : 'The game could not be saved. Export JSON to keep a backup.'); }
    }
  };

  const handleCopyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      // Could add a toast notification here
      alert('Copied to clipboard!');
    } catch (error) {
      console.error('Failed to copy to clipboard:', error);
    }
  };

  const handleFormatChange = (newFormat: GameFormat) => {
    setFormat(newFormat);
    if (gameData) {
      try {
        const generated = generateGame(gameData, newFormat);
        setExportText(generated);
        setExportError('');
      } catch (error) {
        setExportText('');
        setExportError(error instanceof Error ? error.message : String(error));
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="save-game-modal-overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="save-game-modal" role="dialog" aria-modal="true" aria-labelledby="save-game-title">
        <div className="save-game-modal-header">
          <h2 id="save-game-title">Save Game</h2>
          <button className="close-button" onClick={onClose} aria-label="Close save game dialog">
            ×
          </button>
        </div>
        
        <div className="save-game-modal-tabs">
          <button 
            className={`tab-button ${activeTab === 'save' ? 'active' : ''}`}
            onClick={() => setActiveTab('save')}
          >
            Save to Storage
          </button>
          <button 
            className={`tab-button ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => setActiveTab('export')}
          >
            Export/Copy
          </button>
        </div>

        <div className="save-game-modal-content">
          {gameData?.analysis && <p>JSON includes saved analysis, engine settings, and notes. Other exported formats contain the game record; analysis remains attached to local saves.</p>}
          {gameData?.network && <p>JSON includes the CSA server conditions and local engine capture. Other exported formats omit that capture; named local saves retain it in app metadata.</p>}
          {exportError && <p role="alert">{exportError}</p>}
          {saveError && <p role="alert">{saveError} Export JSON to keep a backup.</p>}
          {activeTab === 'save' && (
            <>
              <div className="filename-input">
                <label htmlFor="filename-input">Game Name:</label>
                <input
                  id="filename-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter a name for your game"
                />
              </div>
              <div className="format-selector">
                <label htmlFor="format-select">Save Format:</label>
                <select
                  id="format-select"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as GameFormat)}
                >
                  <option value="json">JSON (Full Game Data)</option>
                  <option value="csa">CSA (Computer Shogi Association)</option>
                  <option value="kif">KIF (Japanese Format)</option>
                  <option value="sfen">SFEN (Position Only)</option>
                </select>
              </div>
            </>
          )}

          {activeTab === 'export' && (
            <>
              <div className="format-selector">
                <label htmlFor="export-format-select">Export Format:</label>
                <select
                  id="export-format-select"
                  value={format}
                  onChange={(e) => handleFormatChange(e.target.value as GameFormat)}
                >
                  <option value="sfen">SFEN (Position Only)</option>
                  <option value="csa">CSA (Computer Shogi Association)</option>
                  <option value="kif">KIF (Japanese Format)</option>
                  <option value="json">JSON (Full Game Data)</option>
                </select>
              </div>
              <div className="export-textarea">
                <label htmlFor="export-text">Export Text:</label>
                <textarea
                  id="export-text"
                  value={exportText}
                  readOnly
                  rows={15}
                  placeholder="Game data will appear here..."
                />
              </div>
            </>
          )}
        </div>

        <div className="save-game-modal-footer">
          <button className="cancel-button" onClick={onClose}>
            Cancel
          </button>
          {activeTab === 'save' && (
            <button className="save-button" onClick={handleSave} disabled={!name || Boolean(exportError)}>
              Save
            </button>
          )}
          {activeTab === 'export' && (
            <button className="copy-button" onClick={handleCopyToClipboard} disabled={Boolean(exportError)}>
              Copy to Clipboard
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default SaveGameModal;
