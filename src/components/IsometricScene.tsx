import { createContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import './IsometricScene.css';
import { fitPerspectiveWidth } from '../utils/perspectiveFit';

export const IsometricContext = createContext(false);

/** One seated perspective camera for the board and both hands. UI stays outside it. */
export function IsometricScene({ board, gote, sente }: { board: ReactNode; gote: ReactNode; sente: ReactNode }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const stage = stageRef.current!, camera = cameraRef.current!;
    const fit = () => {
      // Measure the natural projection before applying the outer fit. This also
      // removes any saved game-group scale/zoom from the screen coordinates.
      camera.style.transform = 'none';
      const stageRect = stage.getBoundingClientRect();
      if (!stageRect.width || !stage.clientWidth) return;
      const screenScale = stageRect.width / stage.clientWidth;
      const surfaces = Array.from(camera.querySelectorAll<HTMLElement>('.board, .captured-pieces, .row-numbers, .column-numbers'));
      const rects = surfaces.map(surface => surface.getBoundingClientRect()).filter(rect => rect.width > 0);
      if (!rects.length) return;
      const left = (Math.min(...rects.map(rect => rect.left)) - stageRect.left) / screenScale;
      const right = (Math.max(...rects.map(rect => rect.right)) - stageRect.left) / screenScale;
      const result = fitPerspectiveWidth(stage.clientWidth, left, right);
      if (result) camera.style.transform = `translateX(${result.x}px) scale(${result.scale})`;
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(stage);
    window.addEventListener('resize', fit);
    return () => { observer?.disconnect(); window.removeEventListener('resize', fit); };
  }, []);
  return <IsometricContext.Provider value={true}>
    <div ref={stageRef} className="isometric-stage" aria-label="Isometric shogi board and koma trays">
      <div ref={cameraRef} className="isometric-camera">
      <div className="isometric-table">
        {gote}{board}{sente}
      </div>
      </div>
    </div>
  </IsometricContext.Provider>;
}
