import React from 'react';
import { Cloud, Download, Radar, RefreshCw } from 'lucide-react';

export type FeedSource = 'scanner' | 'demo' | 'empty' | 'unknown';

interface FeedStatusBarProps {
  source: FeedSource;
  scannedAt: string | null;
  scannedProjects: number;
  jobCount: number;
  isScanning: boolean;
  onScan: () => void;
  cloudEnabled?: boolean;
  cloudBusy?: boolean;
  onCloudScan?: () => void;
  onSyncFeed?: () => void;
}

export function relativeTimeFa(iso: string | null): string {
  if (!iso) return 'نامشخص';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 'نامشخص';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'همین حالا';
  if (m < 60) return `${m.toLocaleString('fa-IR')} دقیقه پیش`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h.toLocaleString('fa-IR')} ساعت پیش`;
  return `${Math.round(h / 24).toLocaleString('fa-IR')} روز پیش`;
}

export const FeedStatusBar: React.FC<FeedStatusBarProps> = ({
  source,
  scannedAt,
  scannedProjects,
  jobCount,
  isScanning,
  onScan,
  cloudEnabled = false,
  cloudBusy = false,
  onCloudScan,
  onSyncFeed,
}) => {
  const isLive = source === 'scanner';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-1 py-1 text-[12px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0 text-[var(--text-secondary)]">
        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
          {isLive
            ? `${jobCount.toLocaleString('fa-IR')} پروژه مرتبط`
            : source === 'demo'
              ? 'داده‌های نمایشی'
              : source === 'empty'
                ? 'هنوز اسکنی انجام نشده'
                : 'در حال بارگذاری...'}
        </span>
        {isLive && (
          <>
            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
            <span className="tabular-nums text-[var(--text-muted)]">
              از {scannedProjects.toLocaleString('fa-IR')} آگهی
            </span>
            <span className="text-[var(--text-muted)] hidden sm:inline" aria-hidden="true">·</span>
            <span className="text-[var(--text-muted)] hidden sm:inline">
              به‌روزرسانی {relativeTimeFa(scannedAt)}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {cloudEnabled && (
          <>
            <button
              type="button"
              onClick={onSyncFeed}
              disabled={cloudBusy}
              className="kl-btn kl-btn--ghost kl-btn--sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>همگام‌سازی</span>
            </button>
            <button
              type="button"
              onClick={onCloudScan}
              disabled={cloudBusy}
              className="kl-btn kl-btn--ghost kl-btn--sm hidden sm:inline-flex"
            >
              <Cloud className={`w-3.5 h-3.5 ${cloudBusy ? 'animate-pulse' : ''}`} />
              <span>اسکن ابری</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onScan}
          disabled={isScanning}
          className="kl-btn kl-btn--subtle kl-btn--sm"
        >
          {isScanning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
          <span>{isScanning ? 'در حال اسکن...' : 'به‌روزرسانی'}</span>
        </button>
      </div>
    </div>
  );
};
