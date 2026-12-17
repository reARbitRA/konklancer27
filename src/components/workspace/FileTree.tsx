import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileJson2,
  Folder,
  FolderOpen,
  FileText,
  FileType2,
  Hash,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { allFolderPaths, fileKind, formatBytes, type FileTreeNode } from './fileTree';

interface FileTreeProps {
  nodes: FileTreeNode[];
  activePath: string | null;
  dirtyPaths?: Set<string>;
  onOpen: (path: string) => void;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
  onNewFile: (folder: string) => void;
  forceExpanded?: boolean;
}

const KIND_STYLE: Record<string, { icon: React.ElementType; className: string }> = {
  py: { icon: FileCode2, className: 'text-sky-500' },
  ts: { icon: FileType2, className: 'text-indigo-500' },
  js: { icon: FileType2, className: 'text-amber-500' },
  json: { icon: FileJson2, className: 'text-amber-500' },
  md: { icon: FileText, className: 'text-[var(--text-secondary)]' },
  html: { icon: Hash, className: 'text-orange-500' },
  css: { icon: Hash, className: 'text-violet-500' },
  sh: { icon: FileCode2, className: 'text-emerald-500' },
  yaml: { icon: FileText, className: 'text-violet-500' },
  txt: { icon: FileText, className: 'text-[var(--text-muted)]' },
};

interface RowProps {
  node: FileTreeNode;
  depth: number;
  activePath: string | null;
  dirtyPaths?: Set<string>;
  expanded: Set<string>;
  toggle: (path: string) => void;
  onOpen: (path: string) => void;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
  onNewFile: (folder: string) => void;
  forceExpanded?: boolean;
}

const Row: React.FC<RowProps> = ({
  node,
  depth,
  activePath,
  dirtyPaths,
  expanded,
  toggle,
  onOpen,
  onRename,
  onDelete,
  onNewFile,
  forceExpanded,
}) => {
  const isFolder = node.type === 'folder';
  const isOpen = forceExpanded || expanded.has(node.path);
  const isActive = !isFolder && activePath === node.path;
  const dirty = dirtyPaths?.has(node.path);
  const style = KIND_STYLE[fileKind(node.path)] ?? KIND_STYLE.txt;
  const FileIcon = style.icon;
  const Chevron = isOpen ? ChevronDown : ChevronRight;

  return (
    <div>
      <div
        className={`group flex h-[28px] items-center gap-1 rounded-lg pe-1 text-[12px] transition-colors ${
          isActive
            ? 'bg-indigo-500/12 font-semibold text-indigo-700 dark:text-indigo-300 border border-indigo-500/25'
            : 'border border-transparent text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]'
        }`}
        style={{ paddingInlineStart: `${6 + depth * 12}px` }}
        dir="ltr"
      >
        <button
          type="button"
          onClick={() => (isFolder ? toggle(node.path) : onOpen(node.path))}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          title={node.path}
        >
          {isFolder ? (
            <>
              <Chevron className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              {isOpen ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              )}
            </>
          ) : (
            <>
              <span className="w-3.5 shrink-0" />
              <FileIcon className={`h-3.5 w-3.5 shrink-0 ${style.className}`} />
            </>
          )}
          <span className={`truncate ${dirty ? 'italic underline decoration-amber-500 decoration-2 underline-offset-2' : ''}`}>
            {node.name}
          </span>
          {isFolder && (
            <span className="ms-1 text-[10px] font-medium tabular-nums text-[var(--text-muted)]">
              {node.children.length}
            </span>
          )}
          {dirty && <span className="h-1.5 w-1.5 rounded-full shrink-0 bg-amber-500" aria-label="ویرایش‌شده در این نشست" />}
        </button>

        <span className="hidden shrink-0 items-center gap-0.5 group-hover:flex">
          {isFolder ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onNewFile(node.path);
              }}
              className="rounded p-1 text-[var(--text-muted)] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
              title="فایل جدید در این پوشه"
            >
              <Plus className="h-3 w-3" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onRename(node.path);
                }}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                title="تغییر نام"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(node.path);
                }}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                title="حذف فایل"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
        </span>

        {!isFolder && node.size !== undefined && (
          <span className="shrink-0 font-mono text-[9.5px] text-[var(--text-muted)] group-hover:hidden tabular-nums">
            {formatBytes(node.size)}
          </span>
        )}
      </div>

      {isFolder && isOpen && (
        <div>
          {node.children.map((child) => (
            <Row
              key={child.path}
              node={child}
              depth={depth + 1}
              activePath={activePath}
              dirtyPaths={dirtyPaths}
              expanded={expanded}
              toggle={toggle}
              onOpen={onOpen}
              onRename={onRename}
              onDelete={onDelete}
              onNewFile={onNewFile}
              forceExpanded={forceExpanded}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const FileTree: React.FC<FileTreeProps> = ({
  nodes,
  activePath,
  dirtyPaths,
  onOpen,
  onRename,
  onDelete,
  onNewFile,
  forceExpanded = false,
}) => {
  const folders = useMemo(() => allFolderPaths(nodes), [nodes]);
  const knownRef = useRef<Set<string>>(new Set(folders));
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(folders));

  useEffect(() => {
    const fresh = folders.filter((folder) => !knownRef.current.has(folder));
    if (fresh.length === 0) return;
    fresh.forEach((folder) => knownRef.current.add(folder));
    setExpanded((current) => {
      const next = new Set(current);
      fresh.forEach((folder) => next.add(folder));
      return next;
    });
  }, [folders]);

  const toggle = (path: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  if (nodes.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-[11.5px] leading-relaxed text-[var(--text-muted)]">
        هنوز فایلی تولید نشده است.
        <br />
        از دکمه‌ی «تولید معماری و فایل‌ها» شروع کنید یا فایل جدید بسازید.
      </div>
    );
  }

  return (
    <div className="py-1 space-y-0.5" dir="ltr">
      {nodes.map((node) => (
        <Row
          key={node.path}
          node={node}
          depth={0}
          activePath={activePath}
          dirtyPaths={dirtyPaths}
          expanded={expanded}
          toggle={toggle}
          onOpen={onOpen}
          onRename={onRename}
          onDelete={onDelete}
          onNewFile={onNewFile}
          forceExpanded={forceExpanded}
        />
      ))}
    </div>
  );
};
