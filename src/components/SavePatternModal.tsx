import { FormEvent, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface SavePatternModalProps {
  isOpen: boolean;
  defaultName: string;
  onClose: () => void;
  onConfirmSave: (name: string) => void;
}

export function SavePatternModal({
  isOpen,
  defaultName,
  onClose,
  onConfirmSave,
}: SavePatternModalProps) {
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName(defaultName);
      setError(null);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen, defaultName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a name for this pattern.');
      return;
    }
    onConfirmSave(trimmed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-pattern-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="chrome-panel rounded-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 id="save-pattern-title" className="font-display text-lg font-semibold chrome-text">
            Save Pattern to Library
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="pattern-name-input" className="text-xs font-semibold text-slate-300">
              Pattern Name
            </label>
            <input
              ref={inputRef}
              id="pattern-name-input"
              type="text"
              maxLength={48}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Late Night Polyrhythm"
              className="h-10 px-3 text-sm bg-[#0B0F1A] border border-slate-400/30 rounded-md text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            />
            {error && (
              <p role="alert" className="text-xs font-medium text-rose-400">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 chrome-btn rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white neon-shift-btn rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              Save Pattern
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
