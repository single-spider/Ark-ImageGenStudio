import { useLayoutEffect, useRef } from 'react';

/** Keep fixed, portaled menus inside the viewport as their content changes. */
export function useContextMenuPosition(point: { x: number; y: number } | null) {
  const ref = useRef<HTMLDivElement>(null);
  const x = point?.x;
  const y = point?.y;

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu || x === undefined || y === undefined) return;

    const place = () => {
      const { width, height } = menu.getBoundingClientRect();
      const viewport = document.documentElement;
      const maxLeft = viewport.clientWidth - width - 8;
      const maxTop = viewport.clientHeight - height - 8;
      const top = y > maxTop && y - height >= 8 ? y - height : y;
      menu.style.left = `${Math.max(8, Math.min(x, maxLeft))}px`;
      menu.style.top = `${Math.max(8, Math.min(top, maxTop))}px`;
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(menu, { box: 'border-box' });
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [x, y]);

  return ref;
}
