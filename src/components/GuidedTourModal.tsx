import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BrutalModal } from './brutalist/Modal';
import { Radar, Sparkles, FileText, Terminal, Cpu, ChevronLeft, ChevronRight, Check, Compass } from 'lucide-react';

interface GuidedTourModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TourStep {
  title: string;
  badge: string;
  icon: React.ElementType;
  headline: string;
  points: string[];
  proTip: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    title: 'رادار شکار هوشمند (Live Radar)',
    badge: 'گام ۱ از ۵',
    icon: Radar,
    headline: 'جمع‌آوری و پالایش بلادرنگ آگهی‌های دورکاری ایران و تلگرام',
    points: [
      'رصد پروژه‌های پونیشا، کارلانسر، پارسکدرز و کانال‌های تخصصی فریلنسری با بودجه مشخص.',
      'موتور پیش‌فیلتر بدون مصرف توکن، آگهی‌های فیزیکی و فاقد توجیه را حذف می‌کند.',
      'پروژه‌های طلایی (Prime) با ارزش بالا و امکان اتوماسیون ۱۰۰٪ نشان‌دار می‌شوند.',
    ],
    proTip: 'نکته کلیدی: با کلیک روی عنوان هر پروژه، کشوی بررسی اختصاصی باز می‌شود تا تمرکز شما حفظ شود.',
  },
  {
    title: 'تحلیل فنی و اقتصادی هوش مصنوعی',
    badge: 'گام ۲ از ۵',
    icon: Sparkles,
    headline: 'ارزیابی خودکار امکان‌پذیری، بودجه بهینه و درصد شانس برد',
    points: [
      'تخمین زمان مورد نیاز و استک پیشنهادی (Python, FastAPI, Telegram Bot, Pandas...).',
      'ارائه قلاب طلایی (Suggested Kicker) برای نوشتن در اولین جمله پیام به کارفرما.',
      'برآورد درصد احتمال برد مناقصه بر اساس تعداد رقبا و قیمت‌گذاری بهینه.',
    ],
    proTip: 'نکته کلیدی: کلیدهای هوش مصنوعی روی دستگاه شما نگهداری شده و محرمانه باقی می‌مانند.',
  },
  {
    title: 'استودیو نگارش پیشنهاد (Proposal Studio)',
    badge: 'گام ۳ از ۵',
    icon: FileText,
    headline: 'نگارش پیشنهادهای فارسی فوق‌العاده کوتاه، موثر و غیرکلیشه‌ای',
    points: [
      'حذف کامل کلیشه‌های هوش مصنوعی (مثل «با کمال میل»، «در اسرع وقت» و «تضمین ۱۰۰٪»).',
      'تنظیم ۳ لحن حرفه‌ای: متخصص صمیمی، تحویل فوری و نتیجه‌گرا، و معمار فنی دقیق.',
      'کپی یک‌کلیکی متن آماده برای ثبت در سایت‌های کارلانسر یا پونیشا.',
    ],
    proTip: 'نکته کلیدی: پیشنهادهایی که در خط اول به یک چالش فنی کارفرما اشاره کنند، ۳ برابر بیشتر پاسخ می‌گیرند.',
  },
  {
    title: 'کارگاه کد، فایل‌ها و استقرار گیت‌هاب',
    badge: 'گام ۴ از ۵',
    icon: Terminal,
    headline: 'تولید پکیج آماده تحویل شامل کد تست‌شده، مستندات و تست‌ها',
    points: [
      'درخت فایل کامل با ادیتور هایلایت‌شده چندزبانه در مرورگر.',
      'تولید خودکار README.md فارسی، requirements.txt و اسکریپت اصلی.',
      'دانلود مستقیم باینری ZIP و پوش خودکار به مخزن گیت‌هاب (GitHub Dispatcher).',
    ],
    proTip: 'نکته کلیدی: کارفرما با دیدن مخزن گیت‌هاب تمیز و داکیومنت مرتب، بلافاصله پروژه را تحویل می‌گیرد.',
  },
  {
    title: 'پایپ‌لاین، عیب‌یابی شبکه و مدل‌های رایگان',
    badge: 'گام ۵ از ۵',
    icon: Cpu,
    headline: 'مدیریت مراحل درآمدزایی، تست Endpoint و اتصال مدل‌های رایگان ۲۰۲۶',
    points: [
      'برد کانبان ۵ مرحله‌ای (شناسایی، ارزیابی، ارسال، پذیرفته، تحویل).',
      'خزانه کلیدها با پشتیبانی از مدل‌های رایگان DeepSeek، Llama 3.3 70B و Gemini.',
      'ابزار تشخیص شبکه در تنظیمات برای بررسی Latency، CORS و سازگاری Endpointهای سفارشی.',
    ],
    proTip: 'نکته کلیدی: برای دسترسی سریع به همه دستورات و صفحات، هر زمان کلیدهای Ctrl+K را فشار دهید.',
  },
];

export const GuidedTourModal: React.FC<GuidedTourModalProps> = ({ isOpen, onClose }) => {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    if (isOpen) setCurrentStep(0);
  }, [isOpen]);

  const markSeenAndClose = () => {
    try {
      localStorage.setItem('konklancer_tour_seen', 'true');
    } catch {
      // ignore
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        setCurrentStep((c) => Math.min(TOUR_STEPS.length - 1, c + 1));
      } else if (e.key === 'ArrowRight') {
        setCurrentStep((c) => Math.max(0, c - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  if (!isOpen) return null;

  const step = TOUR_STEPS[currentStep];
  const Icon = step.icon;
  const isFirst = currentStep === 0;
  const isLast = currentStep === TOUR_STEPS.length - 1;
  const progressPct = Math.round(((currentStep + 1) / TOUR_STEPS.length) * 100);

  return (
    <BrutalModal
      isOpen={isOpen}
      title="راهنمای جامع استودیوی هوشمند کنکلنسر"
      subtitle="آشنایی با ۵ ستون اصلی شکار پروژه، هوش مصنوعی، کدنویسی و تحویل خودکار"
      icon={Compass}
      size="lg"
      onClose={markSeenAndClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            {TOUR_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentStep(idx)}
                className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all tabular-nums ${
                  currentStep === idx
                    ? 'bg-indigo-600 text-white border-transparent'
                    : 'bg-[var(--surface-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
                aria-label={`رفتن به گام ${idx + 1}`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isLast && (
              <button type="button" onClick={markSeenAndClose} className="kl-btn kl-btn--ghost kl-btn--sm">
                رد شدن
              </button>
            )}
            {!isFirst && (
              <button type="button" onClick={() => setCurrentStep((c) => c - 1)} className="kl-btn kl-btn--subtle kl-btn--sm">
                <ChevronRight className="w-4 h-4" /> قبلی
              </button>
            )}
            {!isLast ? (
              <button type="button" onClick={() => setCurrentStep((c) => c + 1)} className="kl-btn kl-btn--primary kl-btn--sm">
                بعدی <ChevronLeft className="w-4 h-4" />
              </button>
            ) : (
              <button type="button" onClick={markSeenAndClose} className="kl-btn kl-btn--mint kl-btn--sm">
                <Check className="w-4 h-4" /> شروع به کار
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="h-2 w-full rounded-full bg-[var(--surface-subtle)] border border-[var(--border-hairline)] overflow-hidden">
          <div className="h-full rounded-full bg-indigo-600 transition-all duration-300" style={{ width: `${progressPct}%` }} />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 8 }}
            transition={{ duration: 0.16 }}
            className="space-y-4"
          >
            <div className="p-4 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <span className="inline-block px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 text-[10.5px] font-semibold">
                  {step.badge}
                </span>
                <h3 className="text-[15px] font-bold text-[var(--text-primary)] mt-1">{step.title}</h3>
              </div>
            </div>

            <p className="text-[13px] font-semibold text-[var(--text-primary)] leading-6 bg-[var(--surface-card)] p-3.5 rounded-xl border border-[var(--border-hairline)]">
              {step.headline}
            </p>

            <div className="space-y-2">
              {step.points.map((pt, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--surface-subtle)]/50 border border-[var(--border-hairline)] text-[12px] leading-6"
                >
                  <span className="w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-[var(--text-secondary)]">{pt}</span>
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 text-[12px] font-medium leading-6">
              {step.proTip}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </BrutalModal>
  );
};
