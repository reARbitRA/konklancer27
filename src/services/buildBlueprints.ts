/**
 * Cutting-edge Backend & Frontend Architecture Blueprints for Konklancer Studio.
 * Designed to go beyond standard single-file AI Studio scaffolds with
 * production-ready validation, error handling, RTL support, and multi-target previews.
 */

export interface BuildBlueprint {
  id: string;
  layer: 'backend' | 'frontend' | 'fullstack' | 'bot' | 'mcp';
  titleFa: string;
  descriptionFa: string;
  stack: string[];
  guaranteesFa: string[];
  systemDirective: string;
}

export const BUILD_BLUEPRINTS: BuildBlueprint[] = [
  {
    id: 'backend-resilient-api',
    layer: 'backend',
    titleFa: 'بک‌اند مقاوم و بدون باگ (REST + Validation + Rate Limit)',
    descriptionFa: 'معماری لایه‌بندی‌شده با اعتبارسنجی ورودی، مدیریت خطای متمرکز، لاگ‌گذاری ساختاریافته و تست‌های خودکار.',
    stack: ['TypeScript', 'Express / Fastify', 'Zod Validation', 'SQLite / Postgres', 'OpenAPI 3.1'],
    guaranteesFa: [
      'اعتبارسنجی دقیق تمام ورودی‌ها و پارامترها',
      'پاسخ‌های خطای استاندارد RFC 7807',
      'مدیریت Graceful Shutdown و Healthcheck',
      'جلوگیری از SQL Injection و XSS',
    ],
    systemDirective:
      'Design a strictly typed, layered backend (routes -> controllers -> services -> repository) with Zod input validation, centralized error middleware returning consistent JSON errors, structured logging, health endpoint, and unit tests.',
  },
  {
    id: 'backend-realtime-queue',
    layer: 'backend',
    titleFa: 'بک‌اند بلادرنگ و صف پردازش (WebSocket + Worker Queue)',
    descriptionFa: 'مناسب داشبوردهای زنده، اسکنرها و عملیات طولانی‌مدت با Retry و Dead-Letter Queue.',
    stack: ['Node.js', 'Socket.io', 'Redis / In-Memory Queue', 'Exponential Backoff'],
    guaranteesFa: [
      'تلاش مجدد خودکار برای کارهای ناموفق',
      'پشتیبانی از ارتباط زنده دوطرفه',
      'کنترل همزمانی (Concurrency Limit)',
    ],
    systemDirective:
      'Include real-time WebSocket event streaming, idempotent background job queue with retry/backoff, concurrency caps, and graceful disconnect handling.',
  },
  {
    id: 'frontend-cutting-edge-ui',
    layer: 'frontend',
    titleFa: 'فرانت‌اند مدرن، خلاقانه و RTL-First',
    descriptionFa: 'طراحی سیستم‌محور با Tailwind v4، کنتراست استاندارد، انیمیشن‌های روان، حالت تاریک/روشن و واکنش‌گرایی کامل.',
    stack: ['React 19', 'Tailwind CSS v4', 'OKLCH Tokens', 'Lucide Icons', 'Motion'],
    guaranteesFa: [
      'چیدمان دقیق راست‌به‌چپ (RTL) و فونت خوانای فارسی',
      'واکنش‌گرا در موبایل، تبلت و دسکتاپ',
      'حالت‌های Loading / Empty / Error برای هر بخش',
      'دسترسی‌پذیری کیبورد و کنتراست بالا',
    ],
    systemDirective:
      'Craft an original, high-craft UI/UX using semantic CSS tokens, OKLCH palette, crisp spacing, RTL-first layout, responsive breakpoints, skeleton loading states, empty states, and accessible interactive controls.',
  },
  {
    id: 'bot-telegram-discord',
    layer: 'bot',
    titleFa: 'بات تلگرام و دیسکورد آماده اجرا',
    descriptionFa: 'شامل دستورات اسلش، دکمه‌های شیشه‌ای (Inline Keyboard)، مدیریت وضعیت کاربر و Dockerfile.',
    stack: ['Telegraf / grammY', 'discord.js', 'Webhook + Polling', 'Docker'],
    guaranteesFa: [
      'مدیریت خطای API پیام‌رسان‌ها',
      'قابل پیش‌نمایش در شبیه‌ساز داخلی اپ',
      'آماده دیپلوی با Webhook یا Polling',
    ],
    systemDirective:
      'Build a modular messaging bot with command router, inline keyboard handlers, per-user state store, rate limiting, and graceful error replies.',
  },
  {
    id: 'mcp-server-pro',
    layer: 'mcp',
    titleFa: 'سرور MCP استاندارد (Model Context Protocol)',
    descriptionFa: 'تعریف ابزارها با JSON Schema دقیق، اعتبارسنجی ورودی و پاسخ‌های ساختاریافته JSON-RPC 2.0.',
    stack: ['TypeScript', '@modelcontextprotocol/sdk', 'JSON-RPC 2.0', 'Zod'],
    guaranteesFa: [
      'تعریف استاندارد tools/list و tools/call',
      'قابل تست مستقیم در پنل پیش‌نمایش MCP',
      'کنترل دسترسی و محدودیت زمان اجرا',
    ],
    systemDirective:
      'Implement a spec-compliant MCP server exposing strongly typed tools with JSON Schema inputs, safe execution timeouts, structured error codes, and sample tool test payloads.',
  },
];
