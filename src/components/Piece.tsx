import React, { useState, useContext } from 'react';
import { IsometricContext } from './IsometricScene';
import { komaProfile, komaLayerClip } from '../utils/komaProfile';
import SvgPiece from './SvgPiece';
import { getOppositeLabel, getEnglishName } from '../utils/pieceMaps';
import '../styles/shogi.css';
import type { PieceType } from 'tsshogi';

interface PieceProps {
  type: PieceType;
  player: 'player1' | 'player2';
  onDragStart?: () => void;
  onClick?: () => void;
  pieceThemeType: string;
  count?: number;
  isSelected?: boolean;
  isAttacked?: boolean;
  showTooltips?: boolean;
}

const KomaBody = React.memo(function KomaBody({ type, player, pieceThemeType, front, back, reversed }: {
  type: PieceType; player: 'player1' | 'player2'; pieceThemeType: string; front: number; back: number; reversed: boolean;
}) {
  return <div className="koma-body" aria-hidden="true">
    {Array.from({ length: Math.ceil(back) }, (_, layer) => <div className="koma-layer" key={layer} style={{
      transform: `translateZ(${layer}px)`,
      clipPath: komaLayerClip(layer, front, back, reversed)
    }}>
      <SvgPiece type={type} player={player} pieceThemeType={pieceThemeType} suppressShadows />
    </div>)}
  </div>;
});

const Piece: React.FC<PieceProps> = ({ type, player, onDragStart, onClick, pieceThemeType, count, isSelected, isAttacked, showTooltips }) => {
  const { front, back } = komaProfile(type);
  // Themes already encode relative piece sizes and margins in a 70 × 76 canvas.
  // Use that same footprint in both views; physical dimensions set the depth.
  const width = 70, height = 76;
  const reversed = player === 'player2';
  const slope = (back - front) / height * (reversed ? -1 : 1);
  const isometric = useContext(IsometricContext);
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div
      className={`piece ${isometric ? 'solid-koma' : ''} ${isSelected ? 'selected' : ''}`}
      data-player={player}
      draggable="true"
      onDragStart={onDragStart}
      onClick={onClick}
      onMouseEnter={() => showTooltips && setShowTooltip(true)}
      onMouseLeave={() => showTooltips && setShowTooltip(false)}
    >
      <div className={isometric ? 'koma-geometry' : undefined} style={isometric ? { width, height } : undefined}>
      {isometric && <KomaBody type={type} player={player} pieceThemeType={pieceThemeType} front={front} back={back} reversed={reversed} />}
      <div className="piece-inner" style={isometric ? { transformOrigin: '0 0', transform: `matrix3d(1,0,0,0, 0,1,${slope},0, 0,0,1,0, 0,0,${(reversed ? back : front) + 0.05},1)` } : undefined}>
        <SvgPiece type={type} player={player} pieceThemeType={pieceThemeType} isSelected={isSelected && !isometric} suppressShadows={isometric} />
      </div>
      </div>
      {count && count > 1 && <div className={`badge-counter ${player === 'player2' ? 'badge-counter-gote' : ''}`}>{count}</div>}
      {isAttacked && <div className={`badge-attacked badge-attacked-${player} ${player === 'player2' ? 'badge-attacked-gote' : ''}`}>!</div>}
      {showTooltips && showTooltip && (
        <div className="piece-tooltip">
          {getOppositeLabel(type, pieceThemeType)} - {getEnglishName(type)}
        </div>
      )}
    </div>
  );
};

export default Piece;
