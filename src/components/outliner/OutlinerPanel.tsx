import { useMemo, useState } from 'react';
import {
  Bone,
  Box,
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  Search,
  Sun,
  Triangle,
  X,
} from 'lucide-react';
import { useLabStore } from '@/store/useLabStore';
import type { SceneNodeInfo, SceneNodeKind } from '@/types/lab';
import { cn } from '@/utils/cn';

export interface OutlinerPanelProps {
  onSelectObject: (uuid: string) => void;
  onToggleVisibility: (uuid: string) => void;
  onUnhideAll: () => void;
  onFrameObject: (uuid: string) => void;
}

function NodeIcon({ kind, selected }: { kind: SceneNodeKind; selected: boolean }) {
  const colorClass = selected
    ? 'text-[#ff9c2a]'
    : kind === 'Mesh' || kind === 'SkinnedMesh'
      ? 'text-[#62b886]'
      : kind === 'Group' || kind === 'Scene'
        ? 'text-[#d4a559]'
        : kind === 'Bone'
          ? 'text-[#9bb8e8]'
          : kind === 'Light'
            ? 'text-[#f2d06b]'
            : 'text-[#a8a8a8]';

  const cls = cn('h-3 w-3 shrink-0', colorClass);
  switch (kind) {
    case 'Scene':
      return <Layers className={cls} aria-hidden="true" />;
    case 'Group':
      return <FolderOpen className={cls} aria-hidden="true" />;
    case 'Mesh':
    case 'SkinnedMesh':
      return <Triangle className={cls} aria-hidden="true" />;
    case 'Bone':
      return <Bone className={cls} aria-hidden="true" />;
    case 'Light':
      return <Sun className={cls} aria-hidden="true" />;
    case 'Camera':
      return <Camera className={cls} aria-hidden="true" />;
    default:
      return <Box className={cls} aria-hidden="true" />;
  }
}

function filterTree(nodes: SceneNodeInfo[], query: string): SceneNodeInfo[] {
  if (!query) return nodes;
  const q = query.toLowerCase();

  const walk = (node: SceneNodeInfo): SceneNodeInfo | null => {
    const filteredChildren = node.children
      .map(walk)
      .filter((n): n is SceneNodeInfo => n !== null);
    if (node.name.toLowerCase().includes(q) || filteredChildren.length > 0) {
      return { ...node, children: filteredChildren };
    }
    return null;
  };

  return nodes.map(walk).filter((n): n is SceneNodeInfo => n !== null);
}

function countSceneItems(nodes: SceneNodeInfo[]): number {
  let total = 0;
  for (const node of nodes) {
    if (node.kind !== 'Group' && node.kind !== 'Scene') {
      total += 1;
    }
    total += countSceneItems(node.children);
  }
  return total;
}

function hasHiddenNodes(nodes: SceneNodeInfo[]): boolean {
  for (const node of nodes) {
    if (!node.visible) return true;
    if (hasHiddenNodes(node.children)) return true;
  }
  return false;
}

interface OutlinerRowProps {
  node: SceneNodeInfo;
  depth: number;
  selectedUuid: string | null;
  collapsedMap: Record<string, boolean>;
  onToggleCollapse: (uuid: string) => void;
  onSelectObject: (uuid: string) => void;
  onToggleVisibility: (uuid: string) => void;
  onFrameObject: (uuid: string) => void;
}

function OutlinerRow({
  node,
  depth,
  selectedUuid,
  collapsedMap,
  onToggleCollapse,
  onSelectObject,
  onToggleVisibility,
  onFrameObject,
}: OutlinerRowProps) {
  const hasChildren = node.children.length > 0;
  const isCollapsed = Boolean(collapsedMap[node.uuid]);
  const isSelected = selectedUuid === node.uuid;

  return (
    <>
      <div
        role="treeitem"
        aria-selected={isSelected}
        aria-expanded={hasChildren ? !isCollapsed : undefined}
        onClick={() => onSelectObject(node.uuid)}
        onDoubleClick={() => onFrameObject(node.uuid)}
        className={cn(
          'group flex h-[23px] cursor-pointer items-center justify-between pr-1.5 text-[11px] transition-colors',
          isSelected
            ? 'border-l-2 border-[#e87d0d] bg-[#e87d0d]/20 text-[#ffffff]'
            : 'border-l-2 border-transparent text-[#d4d4d4] odd:bg-[#252525] hover:bg-white/[0.06]',
          !node.visible && 'opacity-50',
        )}
        style={{ paddingLeft: `${depth * 14 + 4}px` }}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          {hasChildren ? (
            <button
              type="button"
              aria-label={isCollapsed ? `Expand ${node.name}` : `Collapse ${node.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleCollapse(node.uuid);
              }}
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] text-[#9b9b9b] hover:bg-white/10 hover:text-white"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span className="inline-block w-4 shrink-0" />
          )}

          <NodeIcon kind={node.kind} selected={isSelected} />

          <span className="truncate" title={`${node.name} (${node.kind}) — Double-click to frame`}>
            {node.name}
          </span>

          {node.hasModifiedMaterial && (
            <span
              className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#e0a629]"
              title="Material modified from original GLB"
            />
          )}
        </div>

        <button
          type="button"
          aria-label={node.visible ? `Hide ${node.name}` : `Show ${node.name}`}
          title={node.visible ? 'Hide in Viewport (H)' : 'Show in Viewport (Alt+H)'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleVisibility(node.uuid);
          }}
          className={cn(
            'flex h-4 w-5 shrink-0 items-center justify-center rounded-[2px] transition-opacity',
            node.visible
              ? 'text-[#9a9a9a] opacity-70 hover:bg-white/10 hover:text-white group-hover:opacity-100'
              : 'text-[#e87d0d] opacity-100 hover:bg-white/10',
          )}
        >
          {node.visible ? (
            <Eye className="h-3 w-3" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </div>

      {hasChildren &&
        !isCollapsed &&
        node.children.map((child) => (
          <OutlinerRow
            key={child.uuid}
            node={child}
            depth={depth + 1}
            selectedUuid={selectedUuid}
            collapsedMap={collapsedMap}
            onToggleCollapse={onToggleCollapse}
            onSelectObject={onSelectObject}
            onToggleVisibility={onToggleVisibility}
            onFrameObject={onFrameObject}
          />
        ))}
    </>
  );
}

export function OutlinerPanel({
  onSelectObject,
  onToggleVisibility,
  onUnhideAll,
  onFrameObject,
}: OutlinerPanelProps) {
  const sceneTree = useLabStore((s) => s.sceneTree);
  const selectedObjectUuid = useLabStore((s) => s.selectedObjectUuid);
  const objectCount = useMemo(() => countSceneItems(sceneTree), [sceneTree]);

  const [search, setSearch] = useState('');
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});

  const filteredTree = useMemo(() => filterTree(sceneTree, search.trim()), [sceneTree, search]);
  const anyHidden = useMemo(() => hasHiddenNodes(sceneTree), [sceneTree]);

  const toggleCollapse = (uuid: string) => {
    setCollapsedMap((prev) => ({ ...prev, [uuid]: !prev[uuid] }));
  };

  return (
    <section aria-label="Scene Outliner" className="flex h-full flex-col bg-[#282828]">
      {/* Blender Editor Header */}
      <div className="flex h-[28px] shrink-0 items-center justify-between gap-1.5 border-b border-[#191919] bg-[#303030] px-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-[#a8a8a8]" aria-hidden="true" />
          <span className="text-[11px] font-semibold tracking-wide text-[#e0e0e0]">Outliner</span>
          <span className="font-mono-tech rounded-[2px] bg-[#242424] px-1 text-[10px] text-[#9b9b9b]">
            {objectCount}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {anyHidden && (
            <button
              type="button"
              onClick={onUnhideAll}
              title="Unhide all objects (Alt+H)"
              className="rounded-[3px] border border-[#4a4a4a] bg-[#383838] px-1.5 py-0.5 text-[10px] text-[#e87d0d] hover:bg-[#444444]"
            >
              Unhide All
            </button>
          )}
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-1.5 h-3 w-3 text-[#828282]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              aria-label="Filter scene outliner"
              className="h-[20px] w-[112px] rounded-[3px] border border-[#444444] bg-[#232323] pl-5 pr-5 text-[11px] text-[#e5e5e5] placeholder:text-[#777777] focus:border-[#5685cc] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearch('')}
                className="absolute right-1 text-[#828282] hover:text-white"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tree Content */}
      <div role="tree" className="bl-scroll min-h-0 flex-1 overflow-y-auto py-0.5">
        {filteredTree.length === 0 ? (
          <div className="px-3 py-4 text-center text-[11px] text-[#828282]">
            {sceneTree.length === 0 ? 'No scene loaded' : 'No matching objects'}
          </div>
        ) : (
          filteredTree.map((node) => (
            <OutlinerRow
              key={node.uuid}
              node={node}
              depth={0}
              selectedUuid={selectedObjectUuid}
              collapsedMap={collapsedMap}
              onToggleCollapse={toggleCollapse}
              onSelectObject={onSelectObject}
              onToggleVisibility={onToggleVisibility}
              onFrameObject={onFrameObject}
            />
          ))
        )}
      </div>
    </section>
  );
}
