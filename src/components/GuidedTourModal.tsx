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
      'خزانه کلیدها با پشتیبانی از مدل‌های رایگان DeepSeek R1، Llama 3.3 70B و Gemini 2.5 Flash.',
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
      title="راهنمای جامع استودیوی هوشمند کنکلنسر"
      subtitle="آشنایی با ۵ ستون اصلی شکار پروژه، هوش مصنوعی، کدنویسی و تحویل خودکار"
      icon={Compass}
      variant="accent"
      size="lg"
      onClose={markSeenAndClose}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-black">
            {TOUR_STEPS.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentStep(idx)}
                className={`w-7 h-7 border-[2px] border-black flex items-center justify-center font-bold transition-all ${
                  currentStep === idx ? 'bg-black text-white' : 'bg-[var(--surface)] text-[var(--ink)] hover:bg-[#FFDE03]'
                }`}
                aria-label={`رفتن به گام ${idx + 1}`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isLast && (
              <button
                type="button"
                onClick={markSeenAndClose}
                className="brutal-btn brutal-btn--ghost brutal-btn--sm"
              >
                رد شدن
              </button>
            )}
            {!isFirst && (
              <button
                type="button"
                onClick={() => setCurrentStep((c) => c - 1)}
                className="brutal-btn brutal-btn--sm"
              >
                <ChevronRight className="w-4 h-4 ml-1" /> قبلی
              </button>
            )}
            {!isLast ? (
              <button
                type="button"
                onClick={() => setCurrentStep((c) => c + 1)}
                className="brutal-btn brutal-btn--primary brutal-btn--sm"
              >
                بعدی <ChevronLeft className="w-4 h-4 mr-1" />
              </button>
            ) : (
              <button
                type="button"
                onClick={markSeenAndClose}
                className="brutal-btn brutal-btn--primary brutal-btn--sm"
              >
                <Check className="w-4 h-4 ml-1" /> شروع به کار
              </button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Progress bar */}
        <div className="h-2 w-full bg-[var(--surface-2)] border-[2px] border-black overflow-hidden">
          <div
            className="h-full bg-[#00E599] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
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
            {/* Step Banner */}
            <div className="p-4 bg-[var(--paper-2)] border-[2.5px] border-black flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-black text-[#FFDE03] border-[2px] border-black flex items-center justify-center shrink-0">
                  <Icon className="w-6 h-6" />
                </div>
                <div>
                  <span className="inline-block px-2 py-0.5 bg-[#FFDE03] text-black border border-black text-[10px] font-black uppercase">
                    {step.badge}
                  </span>
                  <h3 className="text-[15px] font-black text-[var(--ink)] mt-0.5">{step.title}</h3>
                </div>
              </div>
            </div>

            {/* Headline */}
            <p className="text-[13px] font-bold text-[var(--ink)] leading-6 bg-[var(--paper)] p-3 border-[2px] border-black">
              {step.headline}
            </p>

            {/* Bullet points */}
            <div className="space-y-2">
              {step.points.map((pt, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2.5 p-3 bg-[var(--surface)] border-[2px] border-black text-[12px] font-medium leading-5"
                >
                  <span className="w-5 h-5 bg-[#00E599] text-black border border-black flex items-center justify-center shrink-0 font-black text-[11px] mt-0.5">
                    ✓
                  </span>
                  <span className="text-[var(--ink)]">{pt}</span>
                </div>
              ))}
            </div>

            {/* Pro Tip */}
            <div className="p-3 bg-[#FFDE03] text-black border-[2.5px] border-black text-[12px] font-black leading-6">
              {step.proTip}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </BrutalModal>
  );
};
