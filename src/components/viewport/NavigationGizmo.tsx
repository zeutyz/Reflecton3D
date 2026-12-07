import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { CameraViewPreset } from '@/types/lab';

export interface NavigationGizmoProps {
  subscribe: ((cb: (q: THREE.Quaternion) => void) => () => void) | null;
  onSelectView: (preset: CameraViewPreset) => void;
}

interface AxisDef {
  id: CameraViewPreset;
  label: string;
  vec: THREE.Vector3;
  color: string;
  positive: boolean;
}

const AXES: AxisDef[] = [
  { id: 'right', label: 'X', vec: new THREE.Vector3(1, 0, 0), color: '#e65151', positive: true },
  { id: 'left', label: '-X', vec: new THREE.Vector3(-1, 0, 0), color: '#e65151', positive: false },
  { id: 'top', label: 'Y', vec: new THREE.Vector3(0, 1, 0), color: '#6ec44b', positive: true },
  { id: 'bottom', label: '-Y', vec: new THREE.Vector3(0, -1, 0), color: '#6ec44b', positive: false },
  { id: 'front', label: 'Z', vec: new THREE.Vector3(0, 0, 1), color: '#4c8ce6', positive: true },
  { id: 'back', label: '-Z', vec: new THREE.Vector3(0, 0, -1), color: '#4c8ce6', positive: false },
];

const SIZE = 92;
const CENTER = SIZE / 2;
const RADIUS = 30;

export function NavigationGizmo({ subscribe, onSelectView }: NavigationGizmoProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const invQuat = useRef(new THREE.Quaternion());
  const tempVec = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!subscribe) return;

    return subscribe((camQuat) => {
      const svg = svgRef.current;
      if (!svg) return;

      invQuat.current.copy(camQuat).invert();

      const projected = AXES.map((axis) => {
        tempVec.current.copy(axis.vec).applyQuaternion(invQuat.current);
        return {
          ...axis,
          sx: CENTER + tempVec.current.x * RADIUS,
          sy: CENTER - tempVec.current.y * RADIUS,
          sz: tempVec.current.z,
        };
      });

      // Painter's algorithm: back-to-front depth sort
      projected.sort((a, b) => a.sz - b.sz);

      const group = svg.querySelector<SVGGElement>('[data-gizmo-layer]');
      if (!group) return;

      for (const item of projected) {
        const line = group.querySelector<SVGLineElement>(`[data-line="${item.id}"]`);
        const node = group.querySelector<SVGGElement>(`[data-node="${item.id}"]`);
        const circle = node?.querySelector<SVGCircleElement>('circle');
        const text = node?.querySelector<SVGTextElement>('text');

        if (line) {
          line.setAttribute('x2', item.sx.toFixed(1));
          line.setAttribute('y2', item.sy.toFixed(1));
          line.setAttribute('stroke-opacity', item.sz >= 0 ? '0.92' : '0.32');
        }

        if (node && circle) {
          node.setAttribute('transform', `translate(${item.sx.toFixed(1)}, ${item.sy.toFixed(1)})`);
          const front = item.sz >= -0.05;
          circle.setAttribute('r', item.positive ? '8.5' : '6.2');
          circle.setAttribute('fill', item.positive ? item.color : front ? '#2b2b2b' : '#202020');
          circle.setAttribute('stroke', item.color);
          circle.setAttribute('stroke-width', item.positive ? '0' : '1.4');
          circle.setAttribute('fill-opacity', front ? '1' : '0.52');
          if (text) {
            text.setAttribute('opacity', item.positive ? (front ? '1' : '0.65') : '0');
          }
          // Re-append in sorted order for true painter's depth
          if (line) group.appendChild(line);
          group.appendChild(node);
        }
      }
    });
  }, [subscribe]);

  return (
    <div
      className="pointer-events-auto relative flex h-[92px] w-[92px] items-center justify-center rounded-full bg-black/25 backdrop-blur-[2px] transition-colors hover:bg-black/40"
      title="Blender Navigation Gizmo — Click an axis to align view"
    >
      <svg
        ref={svgRef}
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="overflow-visible"
        role="group"
        aria-label="3D Axis Navigation Gizmo"
      >
        <g data-gizmo-layer>
          {AXES.map((axis) => (
            <line
              key={`line-${axis.id}`}
              data-line={axis.id}
              x1={CENTER}
              y1={CENTER}
              x2={CENTER}
              y2={CENTER}
              stroke={axis.color}
              strokeWidth={axis.positive ? 2.1 : 1.1}
              strokeLinecap="round"
            />
          ))}
          {AXES.map((axis) => (
            <g
              key={`node-${axis.id}`}
              data-node={axis.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelectView(axis.id);
              }}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Align camera to ${axis.id} view (${axis.label})`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectView(axis.id);
                }
              }}
            >
              <circle r={axis.positive ? 8.5 : 6.2} fill={axis.color} />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fill="#111111"
                fontSize="9.5"
                fontWeight="700"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {axis.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
