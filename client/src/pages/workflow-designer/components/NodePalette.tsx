import { useState, useMemo, useEffect, useCallback, useRef, KeyboardEvent } from 'react';
import {
  Download, FileText, RefreshCw, Scissors, Brain, Upload,
  GitMerge, HelpCircle, Search, ChevronDown, ChevronRight,
  GripVertical, Layers, Star, Clock, AlertTriangle, PanelLeftClose,
  Network, Share2, PauseCircle,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useWorkflowStore } from '../workflowStore';
import type { NodeTypeInfo } from '../types';

// Node theme registry
const NODE_THEME: Record<string, { icon: React.ComponentType<any>; gradient: string; accent: string }> = {
  ingest:         { icon: Download,  gradient: 'from-blue-500 to-blue-600',    accent: '#3B82F6' },
  parser:         { icon: FileText,  gradient: 'from-violet-500 to-purple-600', accent: '#8B5CF6' },
  textprocessing: { icon: RefreshCw, gradient: 'from-cyan-500 to-teal-600',     accent: '#06B6D4' },
  chunking:       { icon: Scissors,  gradient: 'from-amber-500 to-orange-600',  accent: '#F59E0B' },
  vectorize:      { icon: Brain,     gradient: 'from-pink-500 to-rose-600',     accent: '#EC4899' },
  export:         { icon: Upload,    gradient: 'from-emerald-500 to-green-600', accent: '#10B981' },
  merge_gateway:  { icon: GitMerge,  gradient: 'from-indigo-500 to-blue-600',   accent: '#6366F1' },
  // Knowledge-graph family. Without these the palette falls back to a grey
  // question mark, which reads as "unrecognised node" rather than a real step.
  // The icon names match what `/template/node-types` declares for each.
  entity_extraction:       { icon: Network,  gradient: 'from-sky-500 to-indigo-600',   accent: '#0EA5E9' },
  entity_canonicalization: { icon: GitMerge, gradient: 'from-teal-500 to-emerald-600', accent: '#14B8A6' },
  kg_export:               { icon: Share2,   gradient: 'from-lime-500 to-green-600',   accent: '#84CC16' },
  hold:                    { icon: PauseCircle, gradient: 'from-slate-400 to-slate-600', accent: '#64748B' },
};
const DEFAULT_THEME = { icon: HelpCircle, gradient: 'from-gray-400 to-gray-500', accent: '#6B7280' };

const CATEGORY_THEME: Record<string, { color: string }> = {
  Input:      { color: '#3B82F6' },
  Processing: { color: '#8B5CF6' },
  Output:     { color: '#10B981' },
  Control:    { color: '#6366F1' },
};
const DEFAULT_CAT = { color: '#6B7280' };

const RECENTLY_USED_KEY = 'cc_wd_recently_used';
const MAX_RECENTLY_USED = 5;
const FAVORITES_KEY = 'cc_wd_favorites';

function loadFromStorage<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || '') as T; }
  catch { return fallback; }
}

interface NodeTileProps {
  nt: NodeTypeInfo;
  onDragStart: (e: React.DragEvent, nt: NodeTypeInfo) => void;
  onFavorite: (key: string) => void;
  isFavorite: boolean;
  isKeyboardSelected?: boolean;
}

function NodeTile({ nt, onDragStart, onFavorite, isFavorite, isKeyboardSelected }: NodeTileProps) {
  const theme = NODE_THEME[nt.type_key] || DEFAULT_THEME;
  const Icon = theme.icon;
  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, nt)}
      title={(nt.deprecated || nt.status === 'deprecated') ? `Deprecated${nt.replacement_type_key ? ` — use ${nt.replacement_type_key}` : ''}` : nt.description}
      className={`group flex items-center gap-2 p-1.5 mb-1 bg-card rounded-lg border cursor-grab active:cursor-grabbing transition-all duration-150 ${
        isKeyboardSelected
          ? 'border-primary ring-1 ring-primary/30 shadow-sm'
          : (nt.deprecated || nt.status === 'deprecated')
          ? 'border-amber-200 dark:border-amber-800 hover:border-amber-400 opacity-70'
          : 'border-border hover:border-primary/40 hover:shadow-sm'
      }`}
    >
      <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 bg-gradient-to-br ${theme.gradient} shadow-sm ${(nt.deprecated || nt.status === 'deprecated') ? 'opacity-60' : ''}`}>
        <Icon className="w-3.5 h-3.5 text-white" strokeWidth={2.2} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1">
          <span className={`text-xs font-medium leading-tight ${(nt.deprecated || nt.status === 'deprecated') ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
            {nt.display_name}
          </span>
          {(nt.deprecated || nt.status === 'deprecated') && <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />}
        </div>
        {nt.description && (
          <div className="text-xs text-muted-foreground leading-tight line-clamp-1">{nt.description}</div>
        )}
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); onFavorite(nt.type_key); }}
          className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
            isFavorite ? 'text-amber-500' : 'text-muted-foreground/0 group-hover:text-muted-foreground/40 hover:!text-amber-400'
          }`}
        >
          <Star className={`w-3 h-3 ${isFavorite ? 'fill-current' : ''}`} />
        </button>
        <GripVertical className="w-3 h-3 text-muted-foreground/20 group-hover:text-muted-foreground/50 transition-colors" />
      </div>
    </div>
  );
}

interface NodePaletteProps {
  onDragStart?: () => void;
}

export default function NodePalette({ onDragStart: onExternalDragStart }: NodePaletteProps) {
  const nodeTypeRegistry = useWorkflowStore((s) => s.nodeTypeRegistry);
  const addNodeAction = useWorkflowStore((s) => s.addNode);

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set()
  );
  const [favorites, setFavorites] = useState<string[]>(() => loadFromStorage(FAVORITES_KEY, []));
  const [recentlyUsed, setRecentlyUsed] = useState<string[]>(() => loadFromStorage(RECENTLY_USED_KEY, []));
  const [keyboardIdx, setKeyboardIdx] = useState(-1);
  const searchRef = useRef<HTMLInputElement>(null);

  // Persist favorites and recently used
  useEffect(() => { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); }, [favorites]);
  useEffect(() => { localStorage.setItem(RECENTLY_USED_KEY, JSON.stringify(recentlyUsed)); }, [recentlyUsed]);

  const trackUsed = useCallback((typeKey: string) => {
    setRecentlyUsed((prev) => {
      const next = [typeKey, ...prev.filter((k) => k !== typeKey)].slice(0, MAX_RECENTLY_USED);
      return next;
    });
  }, []);

  const toggleFavorite = useCallback((typeKey: string) => {
    setFavorites((prev) =>
      prev.includes(typeKey) ? prev.filter((k) => k !== typeKey) : [...prev, typeKey]
    );
  }, []);

  const filteredTypes = useMemo(() => {
    // Always exclude retired nodes from palette
    const active = nodeTypeRegistry.filter((nt) => nt.status !== 'retired');
    if (!searchQuery.trim()) return active;
    const q = searchQuery.toLowerCase();
    return active.filter(
      (nt) =>
        nt.display_name.toLowerCase().includes(q) ||
        nt.type_key.toLowerCase().includes(q) ||
        (nt.description || '').toLowerCase().includes(q) ||
        (nt.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [nodeTypeRegistry, searchQuery]);

  const groupedByCategory = useMemo(() => {
    const map = new Map<string, NodeTypeInfo[]>();
    filteredTypes.forEach((nt) => {
      const cat = nt.category || 'Other';
      map.set(cat, [...(map.get(cat) ?? []), nt]);
    });
    return map;
  }, [filteredTypes]);

  const favoriteNodes = useMemo(
    () => nodeTypeRegistry.filter((nt) => favorites.includes(nt.type_key)),
    [nodeTypeRegistry, favorites]
  );
  const recentNodes = useMemo(
    () => recentlyUsed.map((k) => nodeTypeRegistry.find((nt) => nt.type_key === k)).filter(Boolean) as NodeTypeInfo[],
    [recentlyUsed, nodeTypeRegistry]
  );

  const allFlat = useMemo(() => filteredTypes, [filteredTypes]);

  useEffect(() => {
    if (searchQuery.trim()) {
      setExpandedCategories(new Set([...Array.from(groupedByCategory.keys()), 'Favorites', 'Recently Used']));
    }
  }, [searchQuery, groupedByCategory]);

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      return next;
    });
  };

  const handleDragStart = useCallback((event: React.DragEvent, nodeType: NodeTypeInfo) => {
    event.dataTransfer.setData('application/workflow-node', JSON.stringify({ type_key: nodeType.type_key }));
    event.dataTransfer.effectAllowed = 'move';
    trackUsed(nodeType.type_key);
    onExternalDragStart?.();
  }, [trackUsed, onExternalDragStart]);

  // Keyboard navigation: ↑↓ in search, Enter to add at center
  const handleSearchKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setKeyboardIdx((i) => Math.min(i + 1, allFlat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setKeyboardIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && keyboardIdx >= 0 && allFlat[keyboardIdx]) {
      const nt = allFlat[keyboardIdx];
      addNodeAction(nt.type_key, { x: 400, y: 200 });
      trackUsed(nt.type_key);
      setSearchQuery('');
      setKeyboardIdx(-1);
    }
  }, [allFlat, keyboardIdx, addNodeAction, trackUsed]);

  const deprecatedCount = useMemo(
    () => nodeTypeRegistry.filter((n) => n.deprecated || n.status === 'deprecated').length,
    [nodeTypeRegistry]
  );

  const setPanelVisibility = useWorkflowStore((s) => s.setPanelVisibility);

  return (
    <div className="w-[240px] h-full bg-card flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-3 pt-3 pb-2 border-b border-border">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center">
            <Layers className="w-4 h-4 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              Node Palette
              {deprecatedCount > 0 && (
                <Badge variant="outline" className="text-[9px] h-4 px-1 border-amber-300 text-amber-600">
                  {deprecatedCount} deprecated
                </Badge>
              )}
            </div>
            <div className="text-xs text-muted-foreground">Drag or press Enter to add</div>
          </div>
          <Tooltip delayDuration={200}>
            <TooltipTrigger asChild>
              <button
                onClick={() => setPanelVisibility('palette', false)}
                className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors"
                aria-label="Collapse Node Palette"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={6} className="max-w-[220px]">
              <p className="text-xs font-semibold">Collapse Node Palette</p>
              <p className="text-xs text-muted-foreground">Gives the canvas more room. Reopen it anytime from the toggle at the top-left.</p>
            </TooltipContent>
          </Tooltip>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            ref={searchRef}
            type="text"
            placeholder="Search nodes… (↑↓ Enter)"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setKeyboardIdx(-1); }}
            onKeyDown={handleSearchKeyDown}
            className="h-7 pl-8 text-xs"
          />
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="py-1.5">
          {/* Favorites section */}
          {!searchQuery && favoriteNodes.length > 0 && (
            <div className="mb-1">
              <button
                onClick={() => toggleCategory('Favorites')}
                className="flex items-center gap-1.5 w-full px-3 py-1 hover:bg-muted/50 transition-colors"
              >
                {expandedCategories.has('Favorites') ? <ChevronDown className="w-3 h-3 text-muted-foreground" /> : <ChevronRight className="w-3 h-3 text-muted-foreground" />}
                <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Favorites</span>
                <Badge variant="secondary" className="ml-auto text-[9px] h-3.5 px-1">{favoriteNodes.length}</Badge>
              </button>
              {expandedCategories.has('Favorites') && (
                <div className="px-2">
                  {favoriteNodes.map((nt, idx) => (
                    <NodeTile key={nt.type_key} nt={nt} onDragStart={handleDragStart} onFavorite={toggleFavorite} isFavorite={true} isKeyboardSelected={allFlat.indexOf(nt) === keyboardIdx} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Recently used section */}
          {!searchQuery && recentNodes.length > 0 && (
            <div className="mb-1">
              <button
                onClick={() => toggleCategory('Recently Used')}
                className="flex items-center gap-1.5 w-full px-3 py-1 hover:bg-muted/50 transition-colors"
              >
                {expandedCategories.has('Recently Used') ? <ChevronDown className="w-3 h-3 text-muted-foreground" /> : <ChevronRight className="w-3 h-3 text-muted-foreground" />}
                <Clock className="w-3 h-3 text-muted-foreground" />
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Recently Used</span>
                <Badge variant="secondary" className="ml-auto text-[9px] h-3.5 px-1">{recentNodes.length}</Badge>
              </button>
              {expandedCategories.has('Recently Used') && (
                <div className="px-2">
                  {recentNodes.map((nt) => (
                    <NodeTile key={nt.type_key} nt={nt} onDragStart={handleDragStart} onFavorite={toggleFavorite} isFavorite={favorites.includes(nt.type_key)} isKeyboardSelected={allFlat.indexOf(nt) === keyboardIdx} />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Category groups */}
          {Array.from(groupedByCategory.entries()).map(([category, nodeTypes]) => {
            const isExpanded = expandedCategories.has(category);
            const catTheme = CATEGORY_THEME[category] || DEFAULT_CAT;
            return (
              <div key={category} className="mb-1">
                <button
                  onClick={() => toggleCategory(category)}
                  className="flex items-center gap-1.5 w-full px-3 py-1 hover:bg-muted/50 transition-colors"
                >
                  {isExpanded ? <ChevronDown className="w-3 h-3 text-muted-foreground" /> : <ChevronRight className="w-3 h-3 text-muted-foreground" />}
                  <div className="w-2 h-2 rounded-full shrink-0" style={{ background: catTheme.color }} />
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{category}</span>
                  <Badge variant="secondary" className="ml-auto text-[9px] h-3.5 px-1">{nodeTypes.length}</Badge>
                </button>
                {isExpanded && (
                  <div className="px-2">
                    {nodeTypes.map((nt) => (
                      <NodeTile
                        key={nt.type_key}
                        nt={nt}
                        onDragStart={handleDragStart}
                        onFavorite={toggleFavorite}
                        isFavorite={favorites.includes(nt.type_key)}
                        isKeyboardSelected={allFlat.indexOf(nt) === keyboardIdx}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {filteredTypes.length === 0 && (
            <div className="px-3 py-8 text-center text-muted-foreground text-xs">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-20" />
              No nodes match "{searchQuery}"
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
