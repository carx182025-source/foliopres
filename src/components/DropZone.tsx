import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface DropZoneProps {
  accept: string;
  multiple?: boolean;
  title: string;
  subtitle: string;
  onFiles: (files: File[]) => void;
  secondaryAction?: React.ReactNode;
  compact?: boolean;
}

export function DropZone({
  accept,
  multiple = true,
  title,
  subtitle,
  onFiles,
  secondaryAction,
  compact = false,
}: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files || []);
    if (list.length > 0) {
      onFiles(multiple ? list : [list[0]]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    if (list.length > 0) {
      onFiles(multiple ? list : [list[0]]);
    }
    e.target.value = '';
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed transition-colors ${
        dragging
          ? 'border-blue-600 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
          : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900/70 hover:border-zinc-400 dark:hover:border-zinc-600'
      } ${compact ? 'p-4 sm:p-5' : 'p-6 sm:p-10'}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={handleChange}
        className="hidden"
      />
      <div className="flex flex-col items-center text-center gap-3">
        <div className="w-11 h-11 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-700 dark:text-zinc-300">
          <Upload className="w-5 h-5" />
        </div>
        <div className="space-y-1 max-w-full">
          <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100 break-words">{title}</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 break-words">{subtitle}</p>
        </div>
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400 text-white text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Select {multiple ? 'Files' : 'File'}
          </button>
          {secondaryAction}
        </div>
      </div>
    </div>
  );
}
