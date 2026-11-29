import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Record as ShogiRecord } from 'tsshogi';
import { gameDataFromRecord } from '../utils/gameFormats';
import SaveGameModal from './SaveGameModal';
import LoadGameModal from './LoadGameModal';

describe('Record interchange dialogs', () => {
  it('keeps JSON export available after a local save fails', () => {
    const record = ShogiRecord.newByUSI('position startpos moves 7g7f') as ShogiRecord;
    const close = vi.fn();
    render(<SaveGameModal isOpen onClose={close} onSave={() => { throw new Error('Storage is full.'); }} gameData={gameDataFromRecord(record)} />);
    fireEvent.change(screen.getByLabelText('Game Name:'), { target: { value: 'Backup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Storage is full.');
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Export/Copy' }));
    expect(screen.getByRole('button', { name: 'Copy to Clipboard' })).toBeEnabled();
    expect(JSON.parse(screen.getByLabelText<HTMLTextAreaElement>('Export Text:').value).moves).toEqual(['7g7f']);
  });
  it('explains the CSA branch limit and blocks saving or copying a lossy export', async () => {
    const record = ShogiRecord.newByUSI('position startpos moves 7g7f 3c3d') as ShogiRecord;
    record.goto(1);
    record.append(record.position.createMoveByUSI('8c8d')!);
    render(<SaveGameModal isOpen onClose={vi.fn()} onSave={vi.fn()} gameData={gameDataFromRecord(record)} />);
    fireEvent.change(screen.getByLabelText('Game Name:'), { target: { value: 'My study' } });
    fireEvent.change(screen.getByLabelText('Save Format:'), { target: { value: 'csa' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/single line.*KIF.*JSON/);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Export/Copy' }));
    expect(screen.getByRole('button', { name: 'Copy to Clipboard' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Export Format:'), { target: { value: 'kif' } });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('button', { name: 'Copy to Clipboard' })).toBeEnabled();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Export Text:').value).toContain('変化：2手');
  });

  it('retains the import and displays an asynchronous load failure', async () => {
    const close = vi.fn();
    render(<LoadGameModal isOpen onClose={close} onLoad={vi.fn()}
      onLoadFromText={vi.fn().mockRejectedValue(new Error('A playing engine could not be stopped.'))}
      onDelete={vi.fn()} savedGames={{}} savedReplayMetadata={{}}
      fallbackAppearance={{ boardBackground: '', pieceThemeType: '' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Import/Paste' }));
    const text = 'V2.2\nPI\n+\n+7776FU\n';
    fireEvent.change(screen.getByLabelText('Game Data:'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Import Game' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A playing engine could not be stopped.');
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Game Data:')).toHaveValue(text);
    expect(screen.getByRole('button', { name: 'Import Game' })).toBeEnabled();
  });
});
