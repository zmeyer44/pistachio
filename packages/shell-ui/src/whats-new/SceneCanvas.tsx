import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** The stage a scene is drawn for, in CSS pixels: the "What's new" card at its widest. */
export const SCENE_WIDTH = 520;
export const SCENE_HEIGHT = 300;

/**
 * A scene's drawing board: always 520 × 300 to the scene, scaled as one piece
 * to whatever the stage really is (a narrow window's card is narrower). So a
 * scene is laid out once, in pixels, and never reflows.
 *
 * Its class is what stills a scene's motion for someone who asked for less of
 * it (shell.css), so a scene need not see to that itself.
 */
export function SceneCanvas({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const element = stage.current;
    if (element === null) return;
    const measure = (): void => {
      // (No width yet, or none at all in a test's DOM: drawn at its own size.)
      if (element.clientWidth > 0) setScale(element.clientWidth / SCENE_WIDTH);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={stage} className="whats-new-scene relative size-full overflow-hidden">
      <div className="absolute top-0 left-0 origin-top-left" style={{ width: SCENE_WIDTH, height: SCENE_HEIGHT, transform: scale === 1 ? undefined : `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}
