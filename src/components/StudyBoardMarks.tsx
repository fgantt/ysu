import { useId } from 'react';
import { Square } from 'tsshogi';
import { MARK_COLORS, type BoardMark } from '../utils/studyAnnotations';

export function StudyBoardMarks({ marks }: { marks: BoardMark[] }) {
  const id = useId().replace(/:/g, '');
  const point = (usi: string) => { const square = Square.newByUSI(usi)!; return { x: square.x * 70 + 35, y: square.y * 76 + 38 }; };
  if (!marks.length) return null;
  return <svg className="study-board-marks" viewBox="0 0 630 684" width="630" height="684" aria-label="Saved study drawings" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 20 }}>
    <defs>{Object.entries(MARK_COLORS).map(([color, stroke]) => <marker key={color} id={`${id}-${color}`} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0 L5 2.5 L0 5" fill="none" stroke={stroke} strokeWidth="1" /></marker>)}</defs>
    {marks.map((mark, index) => {
      const from = point(mark.from); const to = mark.to ? point(mark.to) : from;
      return <g key={index} aria-label={`${mark.color} ${mark.kind} ${mark.from}${mark.to ? ` to ${mark.to}` : ''}`}>
        {mark.kind === 'circle' ? <circle cx={from.x} cy={from.y} r="25" stroke={MARK_COLORS[mark.color]} strokeWidth="5" fill="none" opacity="0.85" />
          : <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={MARK_COLORS[mark.color]} strokeWidth="5" opacity="0.85" markerEnd={`url(#${id}-${mark.color})`} />}
      </g>;
    })}
  </svg>;
}
