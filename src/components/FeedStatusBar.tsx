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
    <div className="kl-panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            isLive ? 'bg-emerald-500' : source === 'demo' ? 'bg-amber-500' : 'bg-slate-400'
          }`}
        />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
            {isLive
              ? `${jobCount.toLocaleString('fa-IR')} پروژه مرتبط از ${scannedProjects.toLocaleString('fa-IR')} آگهی اسکن‌شده`
              : source === 'demo'
                ? 'داده‌های نمایشی فعال است'
                : source === 'empty'
                  ? 'هنوز اسکنی انجام نشده است'
                  : 'در حال بارگذاری فید پروژه‌ها...'}
          </div>
          {isLive && (
            <div className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
              آخرین به‌روزرسانی: {relativeTimeFa(scannedAt)}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {cloudEnabled && (
          <>
            <button
              type="button"
              onClick={onSyncFeed}
              disabled={cloudBusy}
              className="kl-btn kl-btn--sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span>همگام‌سازی</span>
            </button>
            <button
              type="button"
              onClick={onCloudScan}
              disabled={cloudBusy}
              className="kl-btn kl-btn--sm hidden sm:inline-flex"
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
          className="kl-btn kl-btn--primary kl-btn--sm"
        >
          {isScanning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
          <span>{isScanning ? 'در حال اسکن...' : 'به‌روزرسانی فید'}</span>
        </button>
      </div>
    </div>
  );
};
