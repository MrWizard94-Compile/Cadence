export type ActiveView = 'studio' | 'audioLab' | 'saved' | 'tools' | 'export';

interface TopBarProps {
  activeView: ActiveView;
  savedCount: number;
  onSelectView: (view: ActiveView) => void;
}

export function TopBar({
  activeView,
  savedCount,
  onSelectView,
}: TopBarProps) {
  const navItems: Array<{ id: ActiveView; label: string; badge?: string }> = [
    { id: 'studio', label: 'Studio' },
    { id: 'audioLab', label: 'Audio Lab' },
    { id: 'saved', label: 'Saved', badge: ` (${savedCount})` },
    { id: 'tools', label: 'Tools' },
    { id: 'export', label: 'Export' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-black/68 backdrop-blur-md chrome-edge-bottom shadow-[0_8px_28px_rgba(0,0,0,0.8)]">
      <div className="max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Single-line liquid chrome brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('studio')}
          className="font-display text-base sm:text-xl font-bold tracking-tight chrome-text whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
        >
          Cadence
        </button>

        {/* Zone 2: Single-line text navigation links */}
        <nav aria-label="Primary navigation" className="flex items-center gap-3 sm:gap-7">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectView(item.id)}
                className={`relative py-4 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded cursor-pointer ${
                  isActive
                    ? 'text-slate-50'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.label}
                {item.badge && <span className="hidden sm:inline">{item.badge}</span>}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2px] neon-shift-bar rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
