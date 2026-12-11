import { useEffect, useMemo, useRef, useState } from 'react';
import { Ellipse, Group, Image as KonvaImage, Layer, Rect, Stage, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { PatchShape, PatchTool } from '../../lib/patch-studio';

interface PatchCanvasProps {
  sourceImage: HTMLImageElement | null;
  previewCanvas: HTMLCanvasElement | null;
  showPatched: boolean;
  showMaskOverlay: boolean;
  tool: PatchTool;
  subtractMode: boolean;
  shapes: PatchShape[];
  selectedId: string | null;
  onSelectShape: (id: string | null) => void;
  onAddShape: (shape: PatchShape) => void;
  onUpdateShape: (id: string, patch: Partial<PatchShape>) => void;
  onToolChange: (tool: PatchTool) => void;
}

export function PatchCanvas({
  sourceImage,
  previewCanvas,
  showPatched,
  showMaskOverlay,
  tool,
  subtractMode,
  shapes,
  selectedId,
  onSelectShape,
  onAddShape,
  onUpdateShape,
  onToolChange,
}: PatchCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const shapeRefs = useRef<Map<string, Konva.Node>>(new Map());
  const [box, setBox] = useState({ width: 720, height: 540 });
  const [draft, setDraft] = useState<PatchShape | null>(null);
  const drawOrigin = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setBox({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const imgW = sourceImage?.naturalWidth || sourceImage?.width || 1024;
  const imgH = sourceImage?.naturalHeight || sourceImage?.height || 1024;

  const fit = useMemo(() => {
    const pad = 28;
    const availW = Math.max(120, box.width - pad * 2);
    const availH = Math.max(120, box.height - pad * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    return {
      scale,
      x: (box.width - imgW * scale) / 2,
      y: (box.height - imgH * scale) / 2,
    };
  }, [box.height, box.width, imgH, imgW]);

  useEffect(() => {
    const tr = transformerRef.current;
    if (!tr) return;
    const node = selectedId && tool === 'select' ? shapeRefs.current.get(selectedId) : null;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selectedId, shapes, tool]);

  function toImageCoords(stage: Konva.Stage | null): { x: number; y: number } | null {
    if (!stage) return null;
    const ptr = stage.getPointerPosition();
    if (!ptr) return null;
    return {
      x: Math.max(0, Math.min(imgW, (ptr.x - fit.x) / fit.scale)),
      y: Math.max(0, Math.min(imgH, (ptr.y - fit.y) / fit.scale)),
    };
  }

  function handlePointerDown(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    const stage = e.target.getStage();
    if (tool === 'select') {
      if (e.target === stage || e.target.name() === 'bg-image') {
        onSelectShape(null);
      }
      return;
    }
    const pt = toImageCoords(stage);
    if (!pt) return;
    drawOrigin.current = pt;
    setDraft({
      id: `shape-${Date.now()}`,
      type: tool === 'ellipse' ? 'ellipse' : 'rect',
      x: pt.x,
      y: pt.y,
      width: 0,
      height: 0,
      subtract: subtractMode,
    });
  }

  function handlePointerMove(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    if (!drawOrigin.current || !draft) return;
    const pt = toImageCoords(e.target.getStage());
    if (!pt) return;
    const x = Math.min(drawOrigin.current.x, pt.x);
    const y = Math.min(drawOrigin.current.y, pt.y);
    const width = Math.abs(pt.x - drawOrigin.current.x);
    const height = Math.abs(pt.y - drawOrigin.current.y);
    setDraft({ ...draft, x, y, width, height });
  }

  function handlePointerUp() {
    if (!drawOrigin.current || !draft) return;
    drawOrigin.current = null;
    if (draft.width >= 6 && draft.height >= 6) {
      onAddShape(draft);
      onSelectShape(draft.id);
      onToolChange('select');
    }
    setDraft(null);
  }

  const displayImage: CanvasImageSource | undefined =
    showPatched && previewCanvas ? previewCanvas : (sourceImage ?? undefined);

  const allShapes = draft ? [...shapes, draft] : shapes;

  return (
    <div
      ref={hostRef}
      className={`ark-patch-canvas-host tool-${tool}`}
      aria-label="Patch Studio selection canvas"
    >
      <Stage
        width={box.width}
        height={box.height}
        onMouseDown={handlePointerDown}
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onTouchStart={handlePointerDown}
        onTouchMove={handlePointerMove}
        onTouchEnd={handlePointerUp}
      >
        <Layer>
          <Group x={fit.x} y={fit.y} scaleX={fit.scale} scaleY={fit.scale}>
            {displayImage && (
              <KonvaImage name="bg-image" image={displayImage} width={imgW} height={imgH} />
            )}

            {showMaskOverlay && !showPatched && allShapes.map((shape) => {
              const stroke = shape.subtract ? '#f87171' : '#a78bfa';
              const fill = shape.subtract ? 'rgba(248, 113, 113, 0.24)' : 'rgba(139, 92, 246, 0.24)';
              const common = {
                key: shape.id,
                draggable: tool === 'select',
                stroke,
                strokeWidth: 2 / fit.scale,
                dash: shape.subtract ? [8 / fit.scale, 5 / fit.scale] : undefined,
                fill,
                onClick: () => {
                  if (tool === 'select') onSelectShape(shape.id);
                },
                onTap: () => {
                  if (tool === 'select') onSelectShape(shape.id);
                },
                ref: (node: Konva.Node | null) => {
                  if (node) shapeRefs.current.set(shape.id, node);
                  else shapeRefs.current.delete(shape.id);
                },
              };

              if (shape.type === 'ellipse') {
                return (
                  <Ellipse
                    {...common}
                    x={shape.x + shape.width / 2}
                    y={shape.y + shape.height / 2}
                    radiusX={Math.max(1, shape.width / 2)}
                    radiusY={Math.max(1, shape.height / 2)}
                    onDragEnd={(ev) => {
                      onUpdateShape(shape.id, {
                        x: ev.target.x() - shape.width / 2,
                        y: ev.target.y() - shape.height / 2,
                      });
                    }}
                    onTransformEnd={(ev) => {
                      const node = ev.target as Konva.Ellipse;
                      const sx = node.scaleX();
                      const sy = node.scaleY();
                      const nextW = Math.max(8, shape.width * sx);
                      const nextH = Math.max(8, shape.height * sy);
                      node.scaleX(1);
                      node.scaleY(1);
                      onUpdateShape(shape.id, {
                        x: node.x() - nextW / 2,
                        y: node.y() - nextH / 2,
                        width: nextW,
                        height: nextH,
                      });
                    }}
                  />
                );
              }

              return (
                <Rect
                  {...common}
                  x={shape.x}
                  y={shape.y}
                  width={Math.max(1, shape.width)}
                  height={Math.max(1, shape.height)}
                  onDragEnd={(ev) => {
                    onUpdateShape(shape.id, { x: ev.target.x(), y: ev.target.y() });
                  }}
                  onTransformEnd={(ev) => {
                    const node = ev.target as Konva.Rect;
                    const sx = node.scaleX();
                    const sy = node.scaleY();
                    const nextW = Math.max(8, node.width() * sx);
                    const nextH = Math.max(8, node.height() * sy);
                    node.scaleX(1);
                    node.scaleY(1);
                    onUpdateShape(shape.id, {
                      x: node.x(),
                      y: node.y(),
                      width: nextW,
                      height: nextH,
                    });
                  }}
                />
              );
            })}
          </Group>

          <Transformer
            ref={transformerRef}
            rotateEnabled={false}
            borderStroke="#c4b5fd"
            anchorStroke="#8b5cf6"
            anchorFill="#f5f2eb"
            anchorSize={8}
            keepRatio={false}
          />
        </Layer>
      </Stage>
    </div>
  );
}
