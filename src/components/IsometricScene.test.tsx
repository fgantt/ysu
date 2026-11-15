import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PieceType } from 'tsshogi';
import Piece from './Piece';
import { komaProfile } from '../utils/komaProfile';
import { IsometricScene } from './IsometricScene';

const piece = (onClick = vi.fn(), theme = 'kanji') => <Piece type={PieceType.PAWN} player="player1" pieceThemeType={theme} onClick={onClick} />;

describe('isometric scene', () => {
  it('adds depth only within the scene and keeps pieces interactive', () => {
    const onClick = vi.fn();
    const { container, rerender } = render(<IsometricScene board={piece(onClick)} gote={null} sente={null} />);
    expect(container.querySelectorAll('.koma-layer')).toHaveLength(Math.ceil(komaProfile(PieceType.PAWN).back));
    fireEvent.click(container.querySelector('.solid-koma')!);
    expect(onClick).toHaveBeenCalledOnce();
    rerender(piece(onClick));
    expect(container.querySelector('.koma-body')).toBeNull();
  });

  it.each(['player1', 'player2'] as const)('keeps the %s face above its dark body at both ends', player => {
    const { container } = render(<IsometricScene board={<Piece type={PieceType.PAWN} player={player} pieceThemeType="kanji" />} gote={null} sente={null} />);
    const face = container.querySelector<HTMLElement>('.piece-inner')!;
    // CSS matrix transforms otherwise default to the center and shift the sloped
    // face down into the body for Sente (and up away from the body for Gote).
    expect(face.style.transformOrigin).toBe('0 0');
    const matrix = face.style.transform.slice(9, -1).split(',').map(Number);
    const { front, back } = komaProfile(PieceType.PAWN);
    const topHeight = matrix[14];
    const bottomHeight = matrix[14] + 76 * matrix[6];
    expect(topHeight).toBeCloseTo((player === 'player1' ? front : back) + 0.05);
    expect(bottomHeight).toBeCloseTo((player === 'player1' ? back : front) + 0.05);
  });

  it('keeps the standard theme canvas footprint in perspective without resizing flat pieces', () => {
    const { container, rerender } = render(<IsometricScene board={piece()} gote={null} sente={null} />);
    const geometry = container.querySelector<HTMLElement>('.koma-geometry')!;
    expect(geometry.style.width).toBe('70px');
    expect(geometry.style.height).toBe('76px');
    rerender(piece());
    expect(container.querySelector('.koma-geometry')).toBeNull();
    expect(container.querySelector('.piece-inner')?.getAttribute('style')).toBeNull();
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('70');
  });

  it('updates the face and silhouette layers when the theme changes', () => {
    const { rerender } = render(<IsometricScene board={piece(vi.fn(), 'international')} gote={null} sente={null} />);
    expect(screen.getByRole('img').getAttribute('src')).toContain('/international/0FU.svg');
    rerender(<IsometricScene board={piece(vi.fn(), 'doubutsu')} gote={null} sente={null} />);
    expect(screen.getByRole('img').getAttribute('src')).toContain('/doubutsu/0FU.svg');
    expect(screen.getAllByRole('img', { hidden: true })).toHaveLength(Math.ceil(komaProfile(PieceType.PAWN).back) + 1);
  });
});
