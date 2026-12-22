import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';
import fs from 'fs';
import {
  callLLM,
  LLMError,
  parseJsonLoose,
  PROVIDER_DEFAULTS,
  readLLMConfig,
  runEndpointDiagnosticServer,
  scanModels,
  detectProviderFromKeyOrEndpoint,
  type CustomLLMCallConfig,
} from './server/llm';
import { checkContent } from './server/contentFilter';
import { extractArtifactOrJsonFilesShared } from './shared/artifactExtractor';
import {
  isKeylessPublicEndpoint,
  isLLMRelayAllowedHost,
  LLM_RELAY_ALLOWED_HOSTS_LIST,
  resolveServerEnvKeyForHost,
  summarizeServerAiStatus,
} from './shared/llmHosts';
import { validateExternalEndpointUrl } from './server/urlSecurity';
import { ALL_CATEGORIES, categoryLabel, categoryPromptList } from './shared/taxonomy';
import { fetchAndParseUrl, parseHtmlProjects } from './server/urlScraper';
import { getBidStore } from './server/store';
import { registerBidRoutes } from './server/bidRoutes';
import { runProjectInSandbox } from './server/sandboxRunner';
import { ScanScheduler } from './server/scheduler';
import { createApiTokenGuard, describeApiAuth, isAuthorized, readApiToken } from './server/apiAuth';
import { extractBearerJwt, verifySupabaseJwt } from './server/supabaseJwt';
import { createTelegramAuthHandler } from './server/telegramAuth';
import { notifyNotableJobs, readAlertConfig } from './server/notifier';
import {
  buildFeed,
  categorize,
  fetchCloudFeedText,
  fetchCloudStatus,
  readCloudFeedConfig,
  requestCloudScan,
  syncCloudFeed,
  waitForCloudScan,
  describeCategories,
  readProjects,
  readScanConfig,
  readScanTargets,
  runScanner,
  scannerBusy,
  type FeedJob,
  type ScannedProject,
  cloudTransport,
} from './server/scannerBridge';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;

// Setup Socket.io Server attached to HTTP Server
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(express.json({ limit: '10mb' }));

// احراز هویت اختیاری API (SPEC-003 R5): با تنظیم KONKLANCER_API_TOKEN همه‌ی
// درخواست‌های /api به هدر x-api-token نیاز دارند. بدون آن، رفتار قبلی حفظ می‌شود.
const API_TOKEN = readApiToken(process.env);
const sendApiTokenHeader = (res: Response) => res.setHeader('x-api-auth', API_TOKEN ? 'required' : 'off');
const tokenGuard = createApiTokenGuard(API_TOKEN);
/**
 * راه دوم احراز هویت: توکن Supabase (Bearer JWT).
 * اگر توکن معتبر باشد، حتی وقتی `KONKLANCER_API_TOKEN` تنظیم شده هم عبور می‌کند
 * تا کاربرها بتوانند با حساب Google/GitHub/Telegram لاگین کنند و از همان نشست
 * API را صدا بزنند. هدر `x-konklancer-user` شناسه‌ی کاربر را برای لاگ/UI می‌فرستد.
 */
app.use('/api', (req: Request, res: Response, next) => {
  sendApiTokenHeader(res);
  const jwt = extractBearerJwt(req.headers.authorization);
  if (jwt) {
    const result = verifySupabaseJwt(jwt);
    if (result.ok) {
      res.setHeader('x-konklancer-user', result.claims.sub);
      (req as Request & { user?: { id: string; email?: string; provider?: string } }).user = {
        id: result.claims.sub,
        email: result.claims.email,
        provider: result.claims.app_metadata?.provider ?? result.claims.user_metadata?.user_name,
      };
      return next();
    }
    res.setHeader('x-konklancer-jwt', result.reason);
  }
  return tokenGuard(req, res, next);
});

// ورود تلگرام (سرور خودمیزبان؛ هم‌ارز Edge Function `telegram-auth`).
// GET وضعیت پیکربندی، POST بررسی امضای ویجت و صدور token_hash.
app.get('/api/auth/telegram', createTelegramAuthHandler());
app.post('/api/auth/telegram', createTelegramAuthHandler());

/** احراز هویت آماری برای UI: کدام راه‌ها فعال‌اند. */
app.get('/api/auth/config', (_req: Request, res: Response) => {
  res.json({
    success: true,
    apiToken: describeApiAuth(API_TOKEN),
    supabaseJwt: {
      enabled: true,
      signatureChecked: Boolean((process.env.SUPABASE_JWT_SECRET ?? '').trim()),
      trustUnsigned: process.env.KONKLANCER_TRUST_SUPABASE_JWT === 'true',
      header: 'authorization',
    },
  });
});

app.get('/api/health', (_req: Request, res: Response) => {
  const llmCfg = readLLMConfig();
  const status = summarizeServerAiStatus(process.env);
  const now = new Date().toISOString();
  res.json({
    ok: true,
    success: true,
    status: 'healthy',
    runtime: 'node-express',
    service: 'konklancer',
    time: now,
    timestamp: now,
    apiAuth: describeApiAuth(API_TOKEN),
    serverAiConfigured: Boolean(llmCfg),
    serverAiProvider: llmCfg ? llmCfg.directCustom?.provider || 'gateway' : null,
    serverAiModel: llmCfg?.directCustom?.model || status.model || null,
  });
});

app.get('/api/ai/status', (_req: Request, res: Response) => {
  const llmCfg = readLLMConfig();
  const status = summarizeServerAiStatus(process.env);
  res.json({
    ok: true,
    success: true,
    configured: Boolean(llmCfg),
    serverAiConfigured: Boolean(llmCfg),
    activeCount: status.activeCount,
    runtime: 'node-express',
    provider: llmCfg ? llmCfg.directCustom?.provider || 'gateway' : null,
    model: llmCfg?.directCustom?.model || status.model || null,
    providers: status.providers,
  });
});

// Direct one-tap download route for the compiled Android Tablet APK
app.get('/download/KonkLancer-Studio.apk', (_req: Request, res: Response) => {
  const apkPath = path.resolve(__dirname, 'release', 'KonkLancer-Studio.apk');
  if (!fs.existsSync(apkPath)) {
    return res.status(404).send('فایل APK هنوز در پوشه release قرار نگرفته است.');
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="KonkLancer-Studio.apk"');
  return res.sendFile(apkPath);
});

// AI access: see server/llm.ts (SPEC-006). No provider SDK is used here.

// Initial jobs catalog
const DEFAULT_JOBS = [
  {
    id: 'kar-8812',
    platform: 'کارلانسر',
    platformKey: 'karlancer',
    title: 'ربات تلگرام پیشرفته فوروارد خودکار و حذف تبلیغات بین چند کانال VIP',
    clientName: 'مهرداد رضایی',
    clientRating: 4.7,
    clientReviews: 28,
    budget: 5000000,
    budgetFormatted: '۵,۰۰۰,۰۰۰ تومان',
    deadline: '۲ روز',
    postedTime: '۲۷ دقیقه پیش',
    category: 'ربات تلگرام / پایتون',
    categoryKey: 'automation',
    tags: ['Telegram Bot', 'python-telegram-bot', 'Asyncio', 'Regex'],
    description: 'رباتی نیاز دارم که به عنوان ادمین در ۲ کانال مبدا عضو باشد و به محض ارسال پست، متن آن را بررسی کند، لینک‌های آیدی و تبلیغات متنی را فیلتر کند و در کانال مقصد قرار دهد. سورس مرتب و کامنت‌گذاری شده همراه با داک اجرای لوکال نیاز دارم.',
    proposalsCount: 9,
    avgBid: 4400000,
    status: 'new'
  },
  {
    id: 'par-1044',
    platform: 'پارسکدرز',
    platformKey: 'parskoders',
    title: 'اسکریپت تجمیع و پاکسازی دیتای چند فایل اکسل بزرگ با کتابخانه Pandas',
    clientName: 'شرکت فناوران آریا',
    clientRating: 5.0,
    clientReviews: 42,
    budget: 2800000,
    budgetFormatted: '۲,۸۰۰,۰۰۰ تومان',
    deadline: '۱۲ ساعت',
    postedTime: '۴۲ دقیقه پیش',
    category: 'داده و هوش مصنوعی',
    categoryKey: 'data',
    tags: ['Pandas', 'Excel Automation', 'Python', 'Data Cleaning'],
    description: '۴ فایل اکسل با فرمت‌های کمی متفاوت شامل اطلاعات فاکتورهای فروش سال ۱۴۰۳ داریم. اسکریپتی می‌خواهیم که ستون‌های تکراری را حذف، فرمت تاریخ‌ها را یکسان و یک خروجی یکدست و شسته‌رفته بسازد. زمان تحویل بسیار مهم است.',
    proposalsCount: 4,
    avgBid: 2500000,
    status: 'new'
  },
  {
    id: 'pon-9430',
    platform: 'پونیشا',
    platformKey: 'ponisha',
    title: 'اتصال وب‌هوک پرداخت زرین‌پال و پیامک کاوه‌نگار به اسکریپت فست‌اِی‌پی‌آی (FastAPI)',
    clientName: 'علیرضا ر.',
    clientRating: 4.8,
    clientReviews: 11,
    budget: 4200000,
    budgetFormatted: '۴,۲۰۰,۰۰۰ تومان',
    deadline: '۱ روز',
    postedTime: '۱ ساعت پیش',
    category: 'توسعه API / بک‌اند',
    categoryKey: 'dev',
    tags: ['FastAPI', 'Zarinpal', 'Kavenegar SMS', 'Webhook'],
    description: 'یک مینی‌سرویس پایتون با فست‌ای‌پی‌آی داریم که می‌خواهیم بعد از کال‌بک موفقیت‌آمیز زرین‌پال، پترن پیامکی کاوه‌نگار را برای خریدار شلیک کند و کد سفارش را در دیتابیس لاگ بیندازد.',
    proposalsCount: 7,
    avgBid: 3900000,
    status: 'new'
  },
  {
    id: 'kar-8825',
    platform: 'کارلانسر',
    platformKey: 'karlancer',
    title: 'ربات رصد لحظه‌ای تخفیف‌ها و کالاهای شگفت‌انگیز دیجی‌کالا و ارسال هشدار',
    clientName: 'فروشگاه تیک‌بای',
    clientRating: 4.6,
    clientReviews: 8,
    budget: 6500000,
    budgetFormatted: '۶,۵۰۰,۰۰۰ تومان',
    deadline: '۲ روز',
    postedTime: '۱ ساعت پیش',
    category: 'وب اسکرپینگ / پایتون',
    categoryKey: 'automation',
    tags: ['Python', 'Requests', 'Telegram Notifications', 'Scheduler'],
    description: 'می‌خواهیم یک اسکریپت سبک روی سرور لینوکس اجرا شود و هر ۵ دقیقه لیست تخفیف‌های بالای ۴۰ درصد در دسته‌های خاص را استخراج و به کانال شخصی ما فوروارد کند.',
    proposalsCount: 12,
    avgBid: 5800000,
    status: 'new'
  },
  {
    id: 'par-1052',
    platform: 'پارسکدرز',
    platformKey: 'parskoders',
    title: 'نوشتن اسکریپت تبدیل فایل‌های صوتی به متن با پایتون و مدل Whisper محلی',
    clientName: 'دکتر صابری',
    clientRating: 5.0,
    clientReviews: 19,
    budget: 4000000,
    budgetFormatted: '۴,۰۰۰,۰۰۰ تومان',
    deadline: '۱ روز',
    postedTime: '۲ ساعت پیش',
    category: 'داده و هوش مصنوعی',
    categoryKey: 'data',
    tags: ['Python', 'OpenAI Whisper', 'Audio Processing', 'CLI Tool'],
    description: 'یک برنامه ساده پایتون که فولدری از فایل‌های صوتی ضبط شده (mp3 یا ogg) را بخواند و متن فارسی پیاده‌سازی شده را با فرمت txt در کنار هر فایل ذخیره کند.',
    proposalsCount: 5,
    avgBid: 3600000,
    status: 'new'
  }
];

// Demo-only feed. SPEC-004 R1: fabricated jobs are emitted only when KONKLANCER_DEMO=1.
const DEMO_FEED = process.env.KONKLANCER_DEMO === '1';
// Bridge Feed Pool for real-time live push updates
const BRIDGE_FEED_POOL = [
  {
    title: 'اسکریپت پایتون استخراج دیتای ترب و باسلام همراه با خروجی اکسل و سورس مرتب',
    platform: 'پونیشا',
    platformKey: 'ponisha',
    category: 'وب اسکرپینگ / پایتون',
    categoryKey: 'automation',
    tags: ['Python', 'Torob API', 'Pandas', 'Web Scraping'],
    budget: 4800000,
    deadline: '۱ روز',
    clientName: 'توسعه بازار نوین',
    description: 'اسکریپتی نیاز داریم که به صورت دوره‌ای قیمت و موجودی یک لیست ۵۰۰ تایی کالا را از موتورهای ترب و باسلام استخراج کرده و کمترین قیمت بازار را همراه با نام فروشگاه در یک فایل اکسل گزارش کند.'
  },
  {
    title: 'ربات تلگرام دانلود خودکار ویدیوهای یوتیوب و اینستاگرام با کیفیت‌های مختلف',
    platform: 'کارلانسر',
    platformKey: 'karlancer',
    category: 'ربات تلگرام / پایتون',
    categoryKey: 'automation',
    tags: ['Telegram Bot', 'yt-dlp', 'Asyncio', 'FFmpeg'],
    budget: 6200000,
    deadline: '۲ روز',
    clientName: 'سینا محمدی',
    description: 'رباتی تحت پایتون که کاربر با ارسال لینک اینستاگرام یا یوتیوب، مستقیماً فایل ویدیویی یا صوتی را با فرمت فشرده و بهینه‌شده دریافت کند. سورس کد همراه با راهنمای ران کردن روی داکر لینوکس نیاز است.'
  },
  {
    title: 'اسکریپت اتوماسیون پاکسازی و دسته‌بندی دیتابیس مشتریان با کتابخانه Polars',
    platform: 'پارسکدرز',
    platformKey: 'parskoders',
    category: 'داده و هوش مصنوعی',
    categoryKey: 'data',
    tags: ['Python', 'Polars', 'Data Cleaning', 'Regex'],
    budget: 3700000,
    deadline: '۱۲ ساعت',
    clientName: 'داده‌پردازان افق',
    description: 'یک فایل حجیم ۲۰۰ هزار ردیفی اطلاعات فاکتور داریم که فرمت شماره موبایل‌ها، کدهای پستی و مبالغ در آن دچار بی‌نظمی است. اسکریپت پایتون سریع برای تصحیح مقادیر نامعتبر و خروجی پارکت/اکسل لازم داریم.'
  },
  {
    title: 'اتصال خودکار ووکامرس به سیستم صدور فاکتور رسمی و ارسال پیامک اعتباری',
    platform: 'پونیشا',
    platformKey: 'ponisha',
    category: 'توسعه API / بک‌اند',
    categoryKey: 'dev',
    tags: ['WooCommerce API', 'FastAPI', 'SMS Webhook', 'Python'],
    budget: 5400000,
    deadline: '۱ روز',
    clientName: 'آقای کاظمیان',
    description: 'می‌خواهیم پس از ثبت سفارش در ووکامرس، وب‌هوک به اسکریپت پایتون ما ارسال شود، پیش‌فاکتور PDF تولید گردد و لینک دانلود آن از طریق الگو پیامکی کاوه‌نگار برای خریدار فرستاده شود.'
  },
  {
    title: 'ربات رصد لحظه‌ای بلیت‌های کنسرت و پروازهای چارتری و رزرو خودکار',
    platform: 'کارلانسر',
    platformKey: 'karlancer',
    category: 'اتوماسیون / اسکریپت',
    categoryKey: 'automation',
    tags: ['Python', 'Playwright', 'FastAPI', 'Automation'],
    budget: 7500000,
    deadline: '۲ روز',
    clientName: 'سفرگشت آریا',
    description: 'اسکریپتی که به محض باز شدن ظرفیت پروازهای مسیر خاص، ظرف کمتر از ۱۰ ثانیه نوتیفیکیشن تلگرامی فرستاده و مشخصات مسافر را به طور خودکار تکمیل کند.'
  }
];

let feedIndex = 0;

// ---------------------------------------------------------------------------
// SPEC-004 — فید واقعی از اسکنر فقط‌خواندنی (scanner/out/projects.jsonl)
// ---------------------------------------------------------------------------
const SCAN_CONFIG = readScanConfig();

/** اگر scanner/out/projects.jsonl هنوز ساخته نشده ولی scanner/cloud-feed.jsonl در مخزن هست، همان فید واقعی را بارگذاری اولیه می‌کند. */
function ensureSeedFeedFromCloudFile(outFile: string, cwd: string): void {
  try {
    const bundledCloudFeed = path.resolve(cwd, 'scanner', 'cloud-feed.jsonl');
    if (!fs.existsSync(bundledCloudFeed)) return;
    const needSync =
      !fs.existsSync(outFile) ||
      fs.statSync(outFile).size === 0 ||
      fs.statSync(bundledCloudFeed).mtimeMs > fs.statSync(outFile).mtimeMs;
    if (!needSync) return;
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.copyFileSync(bundledCloudFeed, outFile);
  } catch {
    // non-fatal
  }
}

function detectGitHubRepoSlug(cwd: string): string | null {
  try {
    const gitCfgPath = path.resolve(cwd, '.git', 'config');
    if (!fs.existsSync(gitCfgPath)) return null;
    const raw = fs.readFileSync(gitCfgPath, 'utf8');
    const m = raw.match(/github\.com[:/]([^/\s]+\/[^/\s.]+?)(?:\.git)?\s*$/m);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function detectCurrentGitBranch(cwd: string): string | null {
  try {
    const headPath = path.resolve(cwd, '.git', 'HEAD');
    if (!fs.existsSync(headPath)) return null;
    const raw = fs.readFileSync(headPath, 'utf8').trim();
    const m = raw.match(/^ref:\s*refs\/heads\/(.+)$/);
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}

ensureSeedFeedFromCloudFile(SCAN_CONFIG.outFile, SCAN_CONFIG.cwd);

const effectiveCloudEnv: NodeJS.ProcessEnv = {
  ...process.env,
  ...(process.env.KONKLANCER_CLOUD_FEED_REPO
    ? {}
    : (() => {
        const slug = detectGitHubRepoSlug(process.cwd());
        return slug ? { KONKLANCER_CLOUD_FEED_REPO: slug } : {};
      })()),
  ...(process.env.KONKLANCER_CLOUD_FEED_REF
    ? {}
    : (() => {
        const branch = detectCurrentGitBranch(process.cwd());
        return branch ? { KONKLANCER_CLOUD_FEED_REF: branch } : {};
      })()),
};

/** فید ابری (اسکن روی رانرهای گیت‌هاب) — از env یا از remote مخزن گیت‌هاب تشخیص داده می‌شود. */
const CLOUD_CONFIG = readCloudFeedConfig(effectiveCloudEnv, process.cwd(), SCAN_CONFIG.outFile);
/** شناسه پروژه‌هایی که یک‌بار به UI پوش شده‌اند؛ برای جلوگیری از پوش تکراری. */
const emittedJobIds = new Set<string>();
// پروژه‌هایی که اعلانشان یک بار فرستاده شده تا اسپم نشود (SPEC-004 R7)
const alertSent = new Set<string>();

function emitBridgeLog(message: string, type: 'scan' | 'bid' | 'code' | 'github' | 'payment' = 'scan') {
  io.emit('bridge:log', {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
    type,
    message,
  });
}

/** فید فعلی را از خروجی JSONL اسکنر می‌سازد (کش‌شده بر اساس mtime/size فایل بدون هیچ تماس شبکه‌ای). */
let cachedFeedEntry: {
  key: string;
  value: { projects: ScannedProject[]; jobs: FeedJob[]; scannedAt: string | null };
} | null = null;

function loadFeedJobs() {
  let fileSig = 'missing';
  try {
    const st = fs.statSync(SCAN_CONFIG.outFile);
    fileSig = `${st.mtimeMs}:${st.size}`;
  } catch {
    fileSig = 'missing';
  }
  const cacheKey = `${SCAN_CONFIG.outFile}|${fileSig}|${SCAN_CONFIG.minScore}|${SCAN_CONFIG.include.join(',')}|${SCAN_CONFIG.exclude.join(',')}|${SCAN_CONFIG.categories.join(',')}`;
  if (cachedFeedEntry && cachedFeedEntry.key === cacheKey) {
    return cachedFeedEntry.value;
  }

  const projects = readProjects(SCAN_CONFIG.outFile);
  const feed = buildFeed(projects, {
    include: SCAN_CONFIG.include,
    exclude: SCAN_CONFIG.exclude,
    // خالی بودن یعنی هیچ دسته‌ای محدود نشود: ترجمه، گرافیک، ویدیو، صدا و ... همه در فید می‌آیند.
    categories: SCAN_CONFIG.categories,
    minScore: SCAN_CONFIG.minScore,
  });
  const value = { projects, jobs: feed.jobs as FeedJob[], scannedAt: feed.scannedAt };
  cachedFeedEntry = { key: cacheKey, value };
  return value;
}

/**
 * ذخیره و ادغام پروژه‌های استخراج‌شده در فایل فید ماندگار
 */
function appendProjectsToFeed(outFile: string, projects: ScannedProject[]): number {
  if (!projects.length) return 0;
  const existing = readProjects(outFile);
  const map = new Map<string, ScannedProject>();
  for (const p of existing) map.set(p.id, p);
  let added = 0;
  for (const p of projects) {
    if (!map.has(p.id)) {
      map.set(p.id, p);
      added++;
    }
  }
  const rows = [...map.values()];
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
  return added;
}

/**
 * استخراج پیکربندی اختصاصی مدل هوش مصنوعی از هدر یا بدنه درخواست
 */
function extractCustomLLM(req: Request): CustomLLMCallConfig | null {
  let custom: any = req.body?.customLLM ?? null;
  if (!custom && req.headers['x-custom-llm-b64']) {
    try {
      const decoded = Buffer.from(String(req.headers['x-custom-llm-b64']), 'base64').toString('utf8');
      custom = JSON.parse(decoded);
    } catch {
      custom = null;
    }
  }
  if (!custom && req.headers['x-custom-llm']) {
    try {
      custom = JSON.parse(String(req.headers['x-custom-llm']));
    } catch {
      custom = null;
    }
  }
  if (custom && typeof custom === 'object') {
    const endpoint = String(custom.endpoint || '').trim();
    const apiKey = String(custom.apiKey || '').trim();
    const provider = custom.provider ? String(custom.provider) : undefined;
    const allowKeyless = provider === 'ollama' || endpoint.includes(':11434') || isKeylessPublicEndpoint(endpoint);
    if (apiKey || allowKeyless) {
      return {
        endpoint,
        apiKey: apiKey || (provider === 'ollama' || endpoint.includes(':11434') ? 'ollama' : 'no-key'),
        model: custom.selectedModel || custom.model,
        provider,
      };
    }
  }
  return null;
}

function enabledTargets() {
  return readScanTargets(SCAN_CONFIG.cwd).filter((target) => target.enabled);
}

interface ScanOutcome {
  ok: boolean;
  added: number;
  total: number;
  scannedAt: string | null;
  message: string;
  output?: string;
}

/** یک اسکن واقعی: CLI اسکنر را اجرا می‌کند، فید را می‌خواند و پروژه‌های تازه را پوش می‌کند. */
/**
 * ارسال اعلان تلگرام برای پروژه‌های بالای آستانه (SPEC-004 R7).
 * اگر پیکربندی نباشد هیچ درخواستی به بیرون نمی‌رود؛ خطا فقط لاگ می‌شود.
 */
async function dispatchAlerts(jobs: { id: string; title: string; platform?: string; budgetFormatted?: string; score?: number; url?: string }[]) {
  const config = readAlertConfig(process.env);
  if (!config.enabled || jobs.length === 0) return;
  try {
    const result = await notifyNotableJobs(jobs, config, fetch as any, alertSent);
    if (result.sent > 0) {
      emitBridgeLog(`اعلان تلگرام برای ${result.sent} پروژه‌ی بالای آستانه ${config.threshold} ارسال شد.`);
    }
    if (result.error) {
      console.warn('[alerts] telegram notification failed:', result.error);
    }
  } catch (err: any) {
    console.warn('[alerts] unexpected failure:', err?.message ?? err);
  }
}

async function performScan(): Promise<ScanOutcome> {
  if (scannerBusy()) {
    return { ok: false, added: 0, total: 0, scannedAt: null, message: 'یک اسکن دیگر در حال اجراست؛ لطفاً چند لحظه بعد تلاش کنید.' };
  }
  const enabled = enabledTargets();
  if (SCAN_CONFIG.platforms.length === 0 && !SCAN_CONFIG.telegram) {
    return {
      ok: false,
      added: 0,
      total: 0,
      scannedAt: null,
      message: 'منبعی برای اسکن تنظیم نشده است: KONKLANCER_SCAN_PLATFORMS یا KONKLANCER_SCAN_TELEGRAM=1 را در .env بگذارید.',
    };
  }
  if (enabled.length === 0) {
    return {
      ok: false,
      added: 0,
      total: 0,
      scannedAt: null,
      message: 'هیچ پلتفرم/کانالی فعال نیست. برای تلگرام: scan_enabled کانال را true کنید؛ برای پلتفرم: ابتدا انتخابگرهای CSS را کالیبره کنید (docs/PERSONAL-SETUP.md).',
    };
  }

  emitBridgeLog(`اجرای اسکن فقط‌خواندنی روی ${enabled.length} منبع فعال...`);
  const run = await runScanner(SCAN_CONFIG);
  if (!run.ok) {
    const tail = run.output.split('\n').map((line) => line.trim()).filter(Boolean).at(-1) ?? '';
    const message = run.timedOut
      ? 'اسکن به مهلت زمانی نرسید و متوقف شد.'
      : tail || 'اسکن ناموفق بود.';
    emitBridgeLog(`اسکن متوقف شد: ${message}`);
    return { ok: false, added: 0, total: 0, scannedAt: null, message, output: run.output };
  }

  const { jobs, scannedAt, projects } = loadFeedJobs();
  const fresh = jobs.filter((job) => !emittedJobIds.has(job.id));
  for (const job of fresh) {
    emittedJobIds.add(job.id);
    io.emit('job:new', job);
  }
  const message = `اسکن تمام شد: ${fresh.length} پروژه جدید از ${projects.length} پروژه در فید.`;
  emitBridgeLog(message);
  void dispatchAlerts(fresh.map((job) => ({
    id: job.id,
    title: job.title,
    platform: job.platform,
    budgetFormatted: job.budgetFormatted,
    score: job.score,
    url: job.url,
  })));
  return { ok: true, added: fresh.length, total: projects.length, scannedAt, message, output: run.output };
}

// ── زمان‌بند اسکن دوره‌ای (از UI کنترل می‌شود؛ پیش‌فرض از .env) ──────────
const SCHEDULER_KEY = 'scan_scheduler';
function readPersistedScheduler(): { enabled?: boolean; intervalMinutes?: number } {
  try {
    const raw = getBidStore().getSetting(SCHEDULER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return {
      enabled: typeof parsed?.enabled === 'boolean' ? parsed.enabled : undefined,
      intervalMinutes: Number.isFinite(Number(parsed?.intervalMinutes)) ? Number(parsed.intervalMinutes) : undefined,
    };
  } catch {
    return {};
  }
}
const persistedScheduler = readPersistedScheduler();
const scanScheduler = new ScanScheduler({
  scan: () => performScan(),
  log: (message) => emitBridgeLog(message),
  persist: (state) => getBidStore().setSetting(SCHEDULER_KEY, JSON.stringify(state)),
  initial: {
    enabled: persistedScheduler.enabled ?? SCAN_CONFIG.intervalMinutes > 0,
    intervalMinutes: persistedScheduler.intervalMinutes ?? (SCAN_CONFIG.intervalMinutes > 0 ? SCAN_CONFIG.intervalMinutes : 30),
  },
});



/**
 * دسته‌بندی یک پروژه به یکی از دسته‌های مشترک (shared/taxonomy.json).
 * قبلاً فقط Frontend/Backend/DevOps/Design بود و کارهای ترجمه/گرافیک/صدا دسته‌ی درست نمی‌گرفتند.
 */
async function categorizeJobServer(
  title: string,
  description: string,
  customLLM?: CustomLLMCallConfig | null,
): Promise<string> {
  const fallback = categorize(title, description).key;
  const serverCfg = readLLMConfig();
  if (!serverCfg && !customLLM) return fallback;
  try {
    const prompt = `دسته‌ی این پروژه‌ی فریلنسری را دقیقاً یکی از دسته‌های زیر انتخاب کن:
${categoryPromptList()}

عنوان: ${title}
توضیحات: ${description}

فقط JSON برگردان:
{"category": "<key>"}`;
    const llm = await callLLM(
      { taskType: 'extraction', prompt, json: true, maxTokens: 64, temperature: 0 },
      serverCfg,
      fetch,
      customLLM,
    );
    const parsed = parseJsonLoose(llm.text) ?? {};
    const valid = ALL_CATEGORIES.map((category) => category.key);
    return valid.includes(parsed.category) ? (parsed.category as string) : fallback;
  } catch (err: any) {
    console.warn('AI categorization unavailable, using keyword rules:', err?.message ?? err);
    return fallback;
  }
}

// Uniform error mapping for AI endpoints (SPEC-006 R5, R10).
function sendLLMError(res: Response, err: unknown, fallbackMessage: string) {
  if (err instanceof LLMError) {
    return res.status(err.status).json({ success: false, aiAvailable: false, code: err.code, error: err.message });
  }
  const msg = err instanceof Error && err.message ? err.message.slice(0, 260) : fallbackMessage;
  return res.status(500).json({ success: false, aiAvailable: false, code: 'AI_UPSTREAM', error: msg || fallbackMessage });
}

async function broadcastNewJob(customPayload?: any) {
  const template = customPayload || BRIDGE_FEED_POOL[feedIndex % BRIDGE_FEED_POOL.length];
  feedIndex++;

  const newJobId = `live-${template.platformKey || 'feed'}-${Date.now().toString().slice(-4)}`;
  const budget = template.budget || 4000000;

  // Determine initial priority based on budget and complexity
  const priority = budget >= 6000000 ? 'High' : budget >= 4000000 ? 'Medium' : 'Low';
  
  // دسته‌بندی با تاکسونومی مشترک (بدون فراخوانی شبکه‌ای؛ برچسب فارسی از همان منبع)
  const categoryKey = template.categoryKey || categorize(template.title, template.description).key;
  const categorizedTag = categoryLabel(categoryKey);

  const newJob = {
    id: newJobId,
    platform: template.platform,
    platformKey: template.platformKey || 'ponisha',
    title: template.title,
    clientName: template.clientName || 'کارفرمای تاییدشده',
    clientRating: 4.9,
    clientReviews: 16,
    budget,
    budgetFormatted: `${budget.toLocaleString('fa-IR')} تومان`,
    deadline: template.deadline || '۱ روز',
    postedTime: 'هم‌اکنون (لحظه‌ای)',
    category: categoryLabel(categoryKey),
    categoryKey: template.categoryKey || 'automation',
    tags: template.tags ? [...template.tags, String(categorizedTag)] : ['Python', String(categorizedTag)],
    description: template.description,
    proposalsCount: 1,
    avgBid: Math.round(budget * 0.9),
    status: 'new',
    priority,
    categorizedTag
  };

  io.emit('job:new', newJob);
  io.emit('bridge:log', {
    id: `log-${Date.now()}`,
    timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
    type: 'scan',
    message: `[Socket.io Push] پروژه جدید با تگ ${newJob.categorizedTag} و اولویت ${newJob.priority} از ${newJob.platform} دریافت شد: "${newJob.title}"`,
    jobId: newJob.id,
  });

  return newJob;
}

// Socket.io Bridge Connection Management
io.on('connection', (socket) => {
  console.log(`[Socket.io] Client connected: ${socket.id}`);

  // Send initial connection handshake
  socket.emit('bridge:status', {
    connected: true,
    activePlatforms: enabledTargets().map((target) => ({ name: target.name, status: 'active', latency: '—' })),
    source: loadFeedJobs().projects.length > 0 ? 'scanner' : DEMO_FEED ? 'demo' : 'empty',
    clientsCount: io.engine.clientsCount,
  });

  socket.emit('bridge:log', {
    id: `log-${Date.now()}`,
    timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
    type: 'scan',
    message: 'اتصال فعال وب‌سوکت Socket.io به بریج دریافت آنی پروژه‌ها برقرار شد.',
  });

  // Client requests a scan of the real, read-only scanner (SPEC-004).
  socket.on('scan:trigger', async () => {
    emitBridgeLog('درخواست اسکن زنده از رابط کاربری دریافت شد...');
    const outcome = await performScan();
    if (!outcome.ok) {
      socket.emit('bridge:log', {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
        type: 'scan',
        message: outcome.message,
      });
      return;
    }
    socket.emit('scan:done', { added: outcome.added, total: outcome.total, scannedAt: outcome.scannedAt });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Client disconnected: ${socket.id}`);
  });
});

// Periodic background poller pushing new opportunities to connected clients
if (DEMO_FEED) {
  setInterval(() => {
    if (io.engine.clientsCount > 0) {
      broadcastNewJob();
    }
  }, 45000);
}

// Endpoint: run one real, read-only scan of the configured sources (SPEC-004).
app.post('/api/bridge/trigger-scan', async (_req: Request, res: Response) => {
  const outcome = await performScan();
  res.status(outcome.ok ? 200 : 502).json({ ...outcome, success: outcome.ok, job: null });
});

// Endpoint: وضعیت فید ابری (اسکن روی رانرهای گیت‌هاب)
app.get('/api/bridge/cloud', async (_req: Request, res: Response) => {
  if (!CLOUD_CONFIG) {
    return res.json({
      success: true,
      enabled: false,
      message: 'فید ابری تنظیم نشده است؛ KONKLANCER_CLOUD_FEED_REPO را در .env بگذارید.',
    });
  }
  try {
    const status = await fetchCloudStatus(CLOUD_CONFIG);
    const feedText = await fetchCloudFeedText(CLOUD_CONFIG);
    return res.json({
      success: true,
      enabled: true,
      repo: CLOUD_CONFIG.repo,
      ref: CLOUD_CONFIG.ref,
      hasToken: Boolean(CLOUD_CONFIG.token),
      cloudProjects: feedText ? feedText.split('\n').filter(Boolean).length : 0,
      // روشی که واقعاً استفاده شد: fetch نود یا CLI گیت‌هاب (محیط‌های با گواهی سفارشی)
      transport: cloudTransport(),
      status,
    });
  } catch (error: any) {
    return res.status(502).json({ success: false, error: error?.message ?? 'خطای خواندن وضعیت ابری' });
  }
});

// Endpoint: همگام‌سازی فید محلی با آخرین فید ابری (بدون اجرای اسکن)
app.post('/api/bridge/sync-feed', async (_req: Request, res: Response) => {
  if (!CLOUD_CONFIG) {
    return res.status(400).json({ success: false, error: 'فید ابری تنظیم نشده است.' });
  }
  try {
    const result = await syncCloudFeed(CLOUD_CONFIG);
    if (result.written) {
      emitBridgeLog(`فید ابری همگام شد: ${result.cloudProjects} پروژه‌ی ابری · کل ${result.totalProjects}`, 'scan');
    }
    return res.status(result.ok ? 200 : 502).json({ success: result.ok, ...result });
  } catch (error: any) {
    return res.status(502).json({ success: false, error: error?.message ?? 'همگام‌سازی فید ابری ناموفق بود' });
  }
});

// Endpoint: درخواست اسکن ابری (اجرای اسکنر واقعی روی رانر گیت‌هاب) و سپس همگام‌سازی فید
app.post('/api/bridge/cloud-scan', async (req: Request, res: Response) => {
  if (!CLOUD_CONFIG) {
    return res.status(400).json({ success: false, error: 'فید ابری تنظیم نشده است.' });
  }
  try {
    const since = new Date().toISOString();
    const request = await requestCloudScan(CLOUD_CONFIG, {
      platforms: typeof req.body?.platforms === 'string' ? req.body.platforms : undefined,
      pages: Number(req.body?.pages) || undefined,
      telegram: req.body?.telegram === undefined ? undefined : Boolean(req.body.telegram),
    });
    if (!request.ok) return res.status(400).json({ success: false, ...request });

    emitBridgeLog(request.message, 'scan');
    res.status(202).json({ success: true, queued: true, message: request.message });

    void (async () => {
      try {
        const status = await waitForCloudScan(CLOUD_CONFIG, since);
        const synced = await syncCloudFeed(CLOUD_CONFIG);
        emitBridgeLog(
          synced.ok
            ? `اسکن ابری تمام شد: ${synced.cloudProjects} پروژه‌ی ابری (${status?.projects_this_run ?? 0} در این اجرا)`
            : `اسکن ابری تمام شد ولی فید تازه‌ای منتشر نشد: ${synced.message}`,
          'scan',
        );
        io.emit('scan:done', {
          added: status?.projects_this_run ?? synced.cloudProjects,
          total: status?.projects_in_feed ?? synced.totalProjects,
          scannedAt: status?.finished_at ?? new Date().toISOString(),
          source: 'cloud',
        });
      } catch (error: any) {
        emitBridgeLog(`پیگیری اسکن ابری ناموفق بود: ${error?.message ?? error}`, 'scan');
      }
    })();
    return;
  } catch (error: any) {
    return res.status(502).json({ success: false, error: error?.message ?? 'درخواست اسکن ابری ناموفق بود' });
  }
});

// Endpoint: دسته‌بندی پروژه با دسته‌های مشترک (shared/taxonomy.json)
app.post('/api/categorize-job', async (req: Request, res: Response) => {
  try {
    const { title = '', description = '' } = req.body;
    const customLLM = extractCustomLLM(req);
    const tag = await categorizeJobServer(title, description, customLLM);
    res.json({ success: true, tag });
  } catch (error: any) {
    console.error('Error in categorize-job:', error);
    return sendLLMError(res, error, 'Failed to categorize job');
  }
});

// Endpoint: Get the live job feed (SPEC-004).
// منبع واقعی، خروجی JSONL اسکنر است. داده‌ی ساختگی فقط با KONKLANCER_DEMO=1 سرو می‌شود.
app.get('/api/jobs', (_req: Request, res: Response) => {
  const { projects, jobs, scannedAt } = loadFeedJobs();
  if (projects.length > 0) {
    jobs.forEach((job) => emittedJobIds.add(job.id));
    return res.json({
      success: true,
      source: 'scanner',
      scannedAt,
      scannedProjects: projects.length,
      minScore: SCAN_CONFIG.minScore,
      categories: SCAN_CONFIG.categories,
      // همه‌ی دسته‌های تاکسونومی (سطح داده، نه فیلتر) تا UI بتواند هر نوع کاری را نشان دهد.
      availableCategories: describeCategories(),
      // وقتی فهرست دسته خالی است، هیچ دسته‌ای حذف نمی‌شود (شامل کارهای غیرکدنویسی).
      categoryFilter: SCAN_CONFIG.categories.length > 0 ? 'explicit' : 'all',
      jobs,
    });
  }
  if (DEMO_FEED) {
    return res.json({ success: true, source: 'demo', scannedAt: null, jobs: DEFAULT_JOBS });
  }
  return res.json({
    success: true,
    source: 'empty',
    scannedAt: null,
    scannedProjects: 0,
    jobs: [],
    message: 'هنوز هیچ پروژه‌ای اسکن نشده است؛ راه‌اندازی: docs/PERSONAL-SETUP.md',
  });
});

// Endpoint: Get real-time bridge status (وضعیت واقعی: کدام منبع فعال است و فید از کجاست)
app.get('/api/bridge/status', (_req: Request, res: Response) => {
  const { projects, jobs, scannedAt } = loadFeedJobs();
  const targets = readScanTargets(SCAN_CONFIG.cwd);
  const active = targets.filter((target) => target.enabled);
  res.json({
    success: true,
    status: {
      connected: true,
      source: projects.length > 0 ? 'scanner' : DEMO_FEED ? 'demo' : 'empty',
      scannedProjects: projects.length,
      feedJobs: jobs.length,
      scannedAt,
      scannerBusy: scannerBusy(),
      scanPlatforms: SCAN_CONFIG.platforms,
      scanTelegram: SCAN_CONFIG.telegram,
      scanCategories: SCAN_CONFIG.categories,
      autoCalibrate: SCAN_CONFIG.autoCalibrate,
      cloudFeed: CLOUD_CONFIG
        ? { enabled: true, repo: CLOUD_CONFIG.repo, ref: CLOUD_CONFIG.ref, hasToken: Boolean(CLOUD_CONFIG.token) }
        : { enabled: false },
      categories: describeCategories(),
      includeKeywords: SCAN_CONFIG.include,
      // سازگاری با پنل: فقط منابع فعال گزارش می‌شوند (بدون latency ساختگی)
      activePlatforms: active.map((target) => ({ name: target.name, status: 'active', latency: '—' })),
      inactivePlatforms: targets
        .filter((target) => !target.enabled)
        .map((target) => ({ name: target.name, reason: target.reason, kind: target.kind })),
      clientsCount: io.engine.clientsCount,
      scheduler: scanScheduler.getState(),
    },
  });
});

// Endpoint: AI Analysis using Gemini / Custom LLM
app.post('/api/analyze-job', async (req: Request, res: Response) => {
  try {
    const { title, description, budget, platform, proposalsCount = 0, avgBid = 0 } = req.body;
    const check = checkContent(title, description);
    if (check.blocked) {
      return res.status(422).json({ blocked: true, error: check.reason, reason: check.reason });
    }

    if (!title || !description) {
      return res.status(400).json({ error: 'Job title and description are required' });
    }

    const customLLM = extractCustomLLM(req);
    const serverCfg = readLLMConfig();
    if (!serverCfg && !customLLM) {
      return sendLLMError(
        res,
        new LLMError('AI_NOT_CONFIGURED', 'کلید هوش مصنوعی اختصاصی تنظیم نشده است؛ لطفاً در بخش تنظیمات کلید خود را وارد کنید.', 503),
        'AI not configured',
      );
    }

    const baseBudget = Number(budget) || Number(avgBid) || 3500000;
    const competitiveDefault = Math.round(baseBudget * 0.84);
    const anchorDefault = Math.round(baseBudget * 0.96);
    const fastTrackDefault = Math.round(baseBudget * 1.12);

    const prompt = `شما معمار ارشد سیستم‌های نرم‌افزاری، هوش مصنوعی و استراتژیست ارشد برنده شدن پروژه‌های فریلنسری هستید.
پروژه زیر از پلتفرم "${platform || 'فریلنسری'}" را به شکل عمیق، فنی و تجاری تحلیل کنید:
عنوان: ${title}
توضیحات: ${description}
بودجه کارفرما: ${budget || 'نامشخص'} | پیشنهادهای فعلی: ${proposalsCount} | میانگین رقبا: ${avgBid || 'نامشخص'}

خروجی را دقیقاً در قالب JSON معتبر زیر بازگردانید:
{
  "automatabilityScore": 92,
  "recommendedBid": ${competitiveDefault},
  "suggestedDuration": "۶ ساعت کاری (تحویل ۱ روزه)",
  "technicalStack": ["Python 3.11", "FastAPI", "Pydantic v2", "Pytest"],
  "recommendedArchitecture": "توضیح ۲ تا ۳ خطی دقیق درباره معماری برگزیده و علت انتخاب این استک",
  "feasibilityReason": "تحلیل عمیق فنی و اقتصادی درباره نقاط قوت اتوماسیون پروژه و نحوه تحویل بی‌نقص",
  "riskLevel": "low",
  "winProbability": "۸۸٪",
  "suggestedKicker": "جمله قلاب خط اول پروپوزال که مستقیماً روی یک چالش ظریف فنی در همین پروژه دست بگذارد",
  "hiddenRisks": [
    { "risk": "ریسک پنهان واقعی", "mitigation": "راه‌حل مهندسی دقیق" }
  ],
  "deliverablesChecklist": ["مستند معماری", "سورس‌کد ماژولار کامل", "تست خودکار", "راهنمای نصب فارسی"],
  "clientQuestions": ["سؤال دقیق و فنی که نشان دهد کار را از الان معماری کرده‌اید؟"],
  "pricingStrategy": {
    "competitiveBid": ${competitiveDefault},
    "anchorBid": ${anchorDefault},
    "fastTrackBid": ${fastTrackDefault},
    "reasoning": "علت عددی انتخاب این بازه بر اساس بودجه و رقابت"
  }
}`;

    const llm = await callLLM(
      { taskType: 'analysis', prompt, json: true, maxTokens: 2800, cacheKey: `analyze:v2:${platform}|${title}|${description}|${budget}` },
      serverCfg,
      fetch,
      customLLM,
    );
    const parsed = parseJsonLoose(llm.text) ?? {};
    const recommendedBid = Number(parsed.recommendedBid) || competitiveDefault;

    return res.json({
      success: true,
      aiAvailable: true,
      model: llm.model,
      automatabilityScore: parsed.automatabilityScore || 92,
      recommendedBid,
      recommendedBidFormatted: recommendedBid.toLocaleString('fa-IR') + ' تومان',
      suggestedDuration: parsed.suggestedDuration || '۱ الی ۲ روز کاری',
      technicalStack: Array.isArray(parsed.technicalStack) ? parsed.technicalStack : ['Python 3.11', 'Modular Architecture'],
      recommendedArchitecture: parsed.recommendedArchitecture,
      feasibilityReason: parsed.feasibilityReason || 'پروژه دیجیتال و الگوریتمی بوده و قابلیت پیاده‌سازی ماژولار و تست خودکار را دارد.',
      riskLevel: parsed.riskLevel || 'low',
      winProbability: parsed.winProbability || '۸۵٪',
      suggestedKicker: parsed.suggestedKicker || 'اشاره به استراتژی حل سریع و بدون باگ مسئله',
      hiddenRisks: Array.isArray(parsed.hiddenRisks) ? parsed.hiddenRisks : undefined,
      deliverablesChecklist: Array.isArray(parsed.deliverablesChecklist) ? parsed.deliverablesChecklist : undefined,
      clientQuestions: Array.isArray(parsed.clientQuestions) ? parsed.clientQuestions : undefined,
      pricingStrategy: parsed.pricingStrategy || {
        competitiveBid: recommendedBid,
        anchorBid: anchorDefault,
        fastTrackBid: fastTrackDefault,
        reasoning: 'بر اساس سقف بودجه و رقابت بازار',
      },
    });
  } catch (error: any) {
    console.error('Error in analyze-job:', error);
    return sendLLMError(res, error, 'Failed to analyze job');
  }
});

// Endpoint: Generate authentic Persian proposal tailored to employer
app.post('/api/generate-proposal', async (req: Request, res: Response) => {
  try {
    const { title, description, budget, tone = 'friendly_expert', customHighlight = '', deliveryTime = '۱ الی ۲ روز کاری' } = req.body;
    const check = checkContent(title, description);
    if (check.blocked) {
      return res.status(422).json({ blocked: true, error: check.reason, reason: check.reason });
    }

    if (!title || !description) {
      return res.status(400).json({ error: 'Job title and description are required' });
    }

    const targetPrice = budget ? Math.round(budget * 0.84) : 2500000;
    const customLLM = extractCustomLLM(req);
    const serverCfg = readLLMConfig();
    if (!serverCfg && !customLLM) {
      return sendLLMError(
        res,
        new LLMError('AI_NOT_CONFIGURED', 'کلید هوش مصنوعی اختصاصی تنظیم نشده است؛ لطفاً در بخش تنظیمات کلید خود را وارد کنید.', 503),
        'AI not configured',
      );
    }

    const toneInstructionsMap: Record<string, string> = {
      friendly_expert: 'لحن: متخصص ارشد با تجربه واقعی پروداکشن، محترمانه، شفاف و متمرکز بر حل مسئله.',
      architect_consultative: 'لحن: معمار راهکار؛ شروع با تشخیص یک ریسک پنهان و ارائه نقشه راه کوتاه.',
      direct_urgent: 'لحن: صریح، متمرکز بر زمان تحویل سریع و شروع فوری کار.',
      technical_detailed: 'لحن: فنی و دقیق؛ ذکر صریح بهترین زبان/کتابخانه‌ها و تضمین اجرای بدون باگ با تست خودکار.',
    };
    const toneInstructions = toneInstructionsMap[String(tone)] || toneInstructionsMap.friendly_expert;

    const prompt = `شما برترین استراتژیست جذب پروژه و مجری فنی تراز اول در بازار فریلنسری هستید.
پروژه: ${title}
توضیحات: ${description}
بودجه هدف: ${targetPrice} تومان | تحویل: ${deliveryTime}
${toneInstructions}
${customHighlight ? `مزیت اختصاصی: ${customHighlight}` : ''}

قوانین سخت‌گیرانه:
۱. هرگز جملات کلیشه‌ای مثل «سلام وقت بخیر»، «با کمال میل»، «تضمین ۱۰۰٪» یا «در اسرع وقت» ننویسید.
۲. در جمله اول مستقیماً به یک جزییات فنی یا چالش واقعی همین پروژه اشاره کنید.
۳. فهرست دقیق اقلام تحویلی (کد تمیز، تست خودکار، مستندات فارسی) و یک سؤال فنی هوشمندانه در انتها قرار دهید.
۴. یک پیام پیگیری کوتاه (Follow-up) ۲ خطی هم برای ۲ تا ۴ ساعت بعد آماده کنید.

خروجی را در قالب JSON زیر تحویل دهید:
{
  "hookSentence": "جمله اول قلاب‌دار",
  "proposal": "متن فارسی کامل و خوش‌چین پروپوزال",
  "followUpMessage": "پیام پیگیری ۲ خطی",
  "whyThisWins": "علت اثربخشی این پروپوزال",
  "proposedPrice": ${targetPrice},
  "deliveryTime": "${deliveryTime}"
}`;

    const llm = await callLLM({ taskType: 'creative', prompt, json: true, maxTokens: 2400 }, serverCfg, fetch, customLLM);
    const parsed = parseJsonLoose(llm.text) ?? {};

    return res.json({
      success: true,
      aiAvailable: true,
      model: llm.model,
      proposal: parsed.proposal,
      hookSentence: parsed.hookSentence,
      followUpMessage: parsed.followUpMessage,
      whyThisWins: parsed.whyThisWins,
      proposedPrice: parsed.proposedPrice || targetPrice,
      proposedPriceFormatted: (parsed.proposedPrice || targetPrice).toLocaleString('fa-IR') + ' تومان',
      deliveryTime: parsed.deliveryTime || deliveryTime,
    });
  } catch (error: any) {
    console.error('Error in generate-proposal:', error);
    return sendLLMError(res, error, 'Failed to generate proposal');
  }
});

// Endpoint: Autonomous Code Solution Generator
app.post('/api/generate-solution', async (req: Request, res: Response) => {
  try {
    const { title, description } = req.body;
    const check = checkContent(title, description);
    if (check.blocked) {
      return res.status(422).json({ blocked: true, error: check.reason, reason: check.reason });
    }

    if (!title) {
      return res.status(400).json({ error: 'Job title is required' });
    }

    const customLLM = extractCustomLLM(req);
    const serverCfg = readLLMConfig();
    if (!serverCfg && !customLLM) {
      return sendLLMError(
        res,
        new LLMError('AI_NOT_CONFIGURED', 'کلید هوش مصنوعی اختصاصی تنظیم نشده است؛ لطفاً در بخش تنظیمات کلید خود را وارد کنید.', 503),
        'AI not configured',
      );
    }

    const prompt = `شما معمار ارشد سیستم‌های نرم‌افزاری و مهندس ارشد تولید کد هستید.
برای پروژه فریلنسری زیر، ابتدا بهترین معماری و مناسب‌ترین زبان/کتابخانه‌های مدرن را انتخاب کنید و سپس یک پکیج کامل، ماژولار، بدون باگ، بدون هیچ Placeholder یا TODO و همراه با تست خودکار قابل اجرا بسازید:
عنوان: ${title}
توضیحات: ${description}

الزامات قطعی:
۱. فایل \`00-Architecture-ADR.md\` برای توضیح معماری، انتخاب زبان و الگوریتم‌ها
۲. فایل‌های سورس‌کد اصلی ماژولار با مدیریت خطای کامل و تایپ‌بندی تمیز (به زبان مناسب پروژه: Python 3.11+ یا Node/TypeScript یا HTML/CSS/JS)
۳. فایل وابستگی‌ها (\`requirements.txt\` یا \`package.json\`)
۴. فایل تست خودکار مستقل و آفلاین (\`test_suite.py\` با \`unittest\` یا \`test_suite.mjs\` با \`node:test\`) که بدون نیاز به اینترنت یا کلید API پولی فوراً پاس شود
۵. فایل \`README.md\` به زبان فارسی دقیق برای نصب، اجرا و اجرای تست‌ها توسط کارفرما.

خروجی را حتماً در قالب یک JSON معتبر برگردانید که کلیدهای آن مسیر فایل‌ها و مقادیر آن محتوای ۱۰۰٪ کامل هر فایل باشد:
{
  "files": {
    "00-Architecture-ADR.md": "...",
    "main.py": "...",
    "requirements.txt": "...",
    "test_suite.py": "...",
    "README.md": "..."
  }
}`;

    const llm = await callLLM(
      { taskType: 'coding', prompt, json: true, maxTokens: 8000 },
      serverCfg,
      fetch,
      customLLM,
    );
    const parsed = parseJsonLoose(llm.text) ?? {};
    const jsonFiles = parsed?.files && typeof parsed.files === 'object' ? parsed.files : {};
    const extracted = Object.keys(jsonFiles).length > 0 ? jsonFiles : extractArtifactOrJsonFilesShared(llm.text);
    const finalFiles =
      Object.keys(extracted).length > 0
        ? extracted
        : llm.text.trim()
          ? { '02-Complete-Deliverable-Implementation.md': llm.text.trim() }
          : {};

    return res.json({
      success: true,
      aiAvailable: true,
      model: llm.model,
      files: finalFiles,
    });
  } catch (error: any) {
    console.error('Error in generate-solution:', error);
    return sendLLMError(res, error, 'Failed to generate solution');
  }
});

// Unified server AI execution route (supports 3-stage delivery, ARBITER audit, single-file refinement when server key is configured)
app.post('/api/ai/run', async (req: Request, res: Response) => {
  try {
    const { prompt, systemPrompt, json, maxTokens, temperature, taskType } = req.body || {};
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ success: false, error: 'prompt is required' });
    }
    const check = checkContent(prompt, typeof systemPrompt === 'string' ? systemPrompt : undefined);
    if (check.blocked) {
      return res.status(422).json({ success: false, blocked: true, error: check.reason, reason: check.reason });
    }

    const customLLM = extractCustomLLM(req);
    const serverCfg = readLLMConfig();
    if (!serverCfg && !customLLM) {
      return sendLLMError(
        res,
        new LLMError('AI_NOT_CONFIGURED', 'کلید هوش مصنوعی تنظیم نشده است؛ لطفاً در بخش تنظیمات کلید خود را وارد کنید.', 503),
        'AI not configured',
      );
    }

    const llm = await callLLM(
      {
        taskType: taskType || 'general',
        prompt,
        system: typeof systemPrompt === 'string' ? systemPrompt : undefined,
        json: Boolean(json),
        maxTokens: typeof maxTokens === 'number' ? maxTokens : undefined,
        temperature: typeof temperature === 'number' ? temperature : undefined,
      },
      serverCfg,
      fetch,
      customLLM,
    );

    return res.json({
      success: true,
      aiAvailable: true,
      text: llm.text,
      model: llm.model,
      provider: llm.provider || 'server',
      cached: llm.cached,
    });
  } catch (error: any) {
    console.error('Error in /api/ai/run:', error);
    return sendLLMError(res, error, 'Failed to execute AI request');
  }
});

// Endpoint: اسکن و استخراج مدل‌های اندپوینت هوش مصنوعی با مشخص‌کردن مدل‌های رایگان
app.post('/api/llm/scan', async (req: Request, res: Response) => {
  try {
    const { endpoint, apiKey, provider } = req.body || {};
    const ep = typeof endpoint === 'string' ? endpoint.trim() : '';
    const key = typeof apiKey === 'string' ? apiKey.trim() : '';
    const allowKeyless = provider === 'ollama' || isKeylessPublicEndpoint(ep);
    if (!key && !allowKeyless) {
      return res.status(400).json({ success: false, error: 'لطفاً کلید API را وارد کنید.' });
    }
    if (ep) {
      const check = await validateExternalEndpointUrl(ep);
      if (!check.ok) {
        return res.status(400).json({ success: false, code: check.code, error: check.error });
      }
    }
    const result = await scanModels({ endpoint: ep, apiKey: key || 'no-key', provider });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'خطا در اسکن مدل‌ها' });
  }
});

// Endpoint: تست اتصال زنده به مدل هوش مصنوعی انتخابی
app.post('/api/llm/test', async (req: Request, res: Response) => {
  try {
    const { endpoint, apiKey, model, provider } = req.body || {};
    const ep = typeof endpoint === 'string' ? endpoint.trim() : '';
    const key = typeof apiKey === 'string' ? apiKey.trim() : '';
    const allowKeyless = provider === 'ollama' || isKeylessPublicEndpoint(ep);
    if (!key && !allowKeyless) {
      return res.status(400).json({ success: false, error: 'کلید API الزامی است.' });
    }
    if (ep) {
      const check = await validateExternalEndpointUrl(ep);
      if (!check.ok) {
        return res.status(400).json({ success: false, code: check.code, error: check.error });
      }
    }
    const startTime = Date.now();
    const result = await callLLM(
      {
        taskType: 'general',
        prompt: 'فقط بنویس: اتصال برقرار شد',
        maxTokens: 256,
        temperature: 0.1,
      },
      null,
      fetch,
      { endpoint: ep, apiKey: key || 'no-key', model, provider },
    );
    const latencyMs = Date.now() - startTime;
    return res.json({
      success: true,
      latencyMs,
      model: result.model,
      provider: result.provider,
      reply: result.text.trim(),
    });
  } catch (err: any) {
    return res.status(err instanceof LLMError ? err.status : 502).json({
      success: false,
      code: err instanceof LLMError ? err.code : 'AI_UPSTREAM',
      error: err?.message || 'خطا در تست اتصال به مدل',
    });
  }
});

// Endpoint: ابزار تشخیص شبکه و عیب‌یابی چندمرحله‌ای برای اندپوینت‌های سفارشی LLM (با محافظت SSRF)
app.post('/api/llm/diagnose', async (req: Request, res: Response) => {
  try {
    const { endpoint = '', apiKey = '', model = '', provider = '', runChatTest = true, runJsonTest = true } = req.body || {};
    const detectedProv = detectProviderFromKeyOrEndpoint(provider, endpoint, apiKey);
    const targetEndpoint =
      (typeof endpoint === 'string' && endpoint.trim()) ||
      PROVIDER_DEFAULTS[detectedProv]?.endpoint ||
      '';

    const check = await validateExternalEndpointUrl(targetEndpoint);
    if (!check.ok) {
      return res.status(400).json({
        ok: false,
        ssrfBlocked: check.code === 'SSRF_BLOCKED',
        transport: 'server_relay',
        detectedProvider: detectedProv,
        resolvedEndpoint: targetEndpoint,
        resolvedModel: model || '',
        totalLatencyMs: 0,
        discoveredModelsCount: 0,
        freeModelsCount: 0,
        sampleModels: [],
        diagnosisCode: 'BAD_ENDPOINT',
        diagnosisSummary: check.error || 'آدرس Endpoint نامعتبر است.',
        remediation:
          check.code === 'SSRF_BLOCKED'
            ? [
                'اگر از سرور لوکال (مثل Ollama روی localhost:11434) استفاده می‌کنید، حالت تست «اتصال مستقیم مرورگر» را انتخاب کنید.',
                'برای تست از مسیر سرور، فقط دامنه یا IP عمومی با http/https معتبر مجاز است.',
              ]
            : ['یک آدرس کامل و معتبر مانند https://api.deepseek.com/v1 وارد کنید.'],
        steps: [
          {
            id: 'url',
            title: 'اعتبارسنجی آدرس و امنیت شبکه',
            status: 'fail',
            latencyMs: 0,
            summary: check.error || 'آدرس نامعتبر',
          },
        ],
      });
    }

    const report = await runEndpointDiagnosticServer({
      endpoint: targetEndpoint,
      apiKey: typeof apiKey === 'string' ? apiKey : '',
      model: typeof model === 'string' ? model : '',
      provider: typeof provider === 'string' ? provider : '',
      runChatTest: Boolean(runChatTest),
      runJsonTest: Boolean(runJsonTest),
    });

    return res.json({
      ...report,
      resolvedIps: check.resolvedIps || [],
    });
  } catch (err: any) {
    const { endpoint = '', model = '', provider = '' } = req.body || {};
    return res.status(500).json({
      ok: false,
      transport: 'server_relay',
      detectedProvider: String(provider || 'custom'),
      resolvedEndpoint: String(endpoint || ''),
      resolvedModel: String(model || ''),
      totalLatencyMs: 0,
      discoveredModelsCount: 0,
      freeModelsCount: 0,
      sampleModels: [],
      diagnosisCode: 'NETWORK_ERROR',
      diagnosisSummary: err?.message || 'خطای غیرمنتظره در اجرای تست شبکه',
      remediation: ['لاگ سرور یا وضعیت شبکه را بررسی کنید.'],
      steps: [],
    });
  }
});

// ── رله عمومی LLM (fallback روی خودِ سرور؛ مشابه Supabase Edge Relay)
// فقط هاست‌های allow-list مشترک قبول می‌شوند تا SSRF بسته بماند.
app.post('/api/llm/relay', async (req: Request, res: Response) => {
  try {
    const targetUrl: string = String(req.body?.target_url || req.body?.targetUrl || req.body?.url || '').trim();
    if (!targetUrl) return res.status(400).json({ ok: false, status: 0, bodyText: '', error: 'target_url required' });
    let parsed: URL;
    try { parsed = new URL(targetUrl); } catch { return res.status(400).json({ ok: false, status: 0, bodyText: '', error: 'Invalid target_url' }); }
    if (parsed.protocol !== 'https:' || !isLLMRelayAllowedHost(parsed.hostname)) {
      return res.status(403).json({ ok: false, status: 0, bodyText: '', error: `Host not allow-listed: ${parsed.hostname}` });
    }
    const urlCheck = await validateExternalEndpointUrl(targetUrl);
    if (!urlCheck.ok) {
      return res.status(403).json({ ok: false, status: 0, bodyText: '', error: urlCheck.error || 'Target URL blocked by security policy' });
    }

    const reqMethod: string = String(req.body?.req_method || req.body?.method || 'POST').toUpperCase();
    if (!['GET', 'POST'].includes(reqMethod)) {
      return res.status(405).json({ ok: false, status: 0, bodyText: '', error: `Method not allowed: ${reqMethod}` });
    }
    const reqHeadersIn: Record<string, string> =
      (req.body?.req_headers && typeof req.body.req_headers === 'object' ? req.body.req_headers : null) ||
      (req.body?.headers && typeof req.body.headers === 'object' ? req.body.headers : {});
    const rawBodyInput =
      req.body?.req_body !== undefined
        ? req.body.req_body
        : req.body?.body !== undefined
          ? req.body.body
          : req.body?.payload !== undefined
            ? req.body.payload
            : req.body?.data;
    const serializedBody =
      reqMethod === 'POST' && rawBodyInput !== undefined && rawBodyInput !== null
        ? typeof rawBodyInput === 'string'
          ? rawBodyInput
          : JSON.stringify(rawBodyInput)
        : undefined;

    const forwardHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(reqHeadersIn)) {
      const lk = k.toLowerCase();
      if (lk === 'host' || lk === 'content-length' || lk === 'connection') continue;
      forwardHeaders[k] = String(v);
    }
    if (reqMethod === 'POST' && !forwardHeaders['Content-Type'] && !forwardHeaders['content-type']) {
      forwardHeaders['Content-Type'] = 'application/json';
    }

    const rawAuthHeader = forwardHeaders['Authorization'] || forwardHeaders['authorization'] || '';
    const isServerPlaceholder =
      rawAuthHeader === 'Bearer __SERVER__' ||
      forwardHeaders['x-server-managed'] === '1' ||
      targetUrl.includes('__SERVER__');
    const rawApiKeyHeader =
      forwardHeaders['x-api-key'] ||
      forwardHeaders['X-Api-Key'] ||
      forwardHeaders['x-goog-api-key'] ||
      forwardHeaders['X-Goog-Api-Key'] ||
      '';
    const urlHasRealKey = parsed.searchParams.has('key') && parsed.searchParams.get('key') !== '__SERVER__';
    const hasClientKey =
      Boolean(rawAuthHeader && rawAuthHeader !== 'Bearer __SERVER__') ||
      Boolean(rawApiKeyHeader && rawApiKeyHeader !== '__SERVER__') ||
      urlHasRealKey;
    const hostHasServerKey = Boolean(resolveServerEnvKeyForHost(parsed.hostname, process.env));
    const wantsServerManagedKey = isServerPlaceholder || (!hasClientKey && hostHasServerKey);

    const hasVerifiedJwt = Boolean((req as Request & { user?: { id: string } }).user?.id);
    const hasValidApiToken = Boolean(API_TOKEN && isAuthorized(req, API_TOKEN));
    const callerAuthenticated = hasVerifiedJwt || hasValidApiToken;

    if (wantsServerManagedKey && !callerAuthenticated) {
      return res.status(401).json({
        ok: false,
        status: 401,
        code: 'RELAY_AUTH_REQUIRED',
        bodyText: '',
        error: 'تزریق کلیدهای سرور در رله نیازمند احراز هویت (KONKLANCER_API_TOKEN یا JWT معتبر Supabase) است.',
      });
    }

    let effectiveUrl = targetUrl;
    const effectiveHeaders: Record<string, string> = { ...forwardHeaders };
    delete effectiveHeaders['x-server-managed'];
    if (effectiveUrl.includes('__SERVER__')) {
      const u = new URL(effectiveUrl);
      if (u.searchParams.get('key') === '__SERVER__') u.searchParams.delete('key');
      effectiveUrl = u.toString();
    }
    if (effectiveHeaders['Authorization'] === 'Bearer __SERVER__') delete effectiveHeaders['Authorization'];
    if (effectiveHeaders['authorization'] === 'Bearer __SERVER__') delete effectiveHeaders['authorization'];

    if (callerAuthenticated && wantsServerManagedKey) {
      const serverKey = resolveServerEnvKeyForHost(parsed.hostname, process.env);
      if (serverKey) {
        if (parsed.hostname.toLowerCase().includes('generativelanguage.googleapis.com')) {
          const u = new URL(effectiveUrl);
          if (!u.searchParams.get('key')) {
            u.searchParams.set('key', serverKey);
            effectiveUrl = u.toString();
          }
        } else if (!effectiveHeaders['Authorization'] && !effectiveHeaders['authorization']) {
          effectiveHeaders['Authorization'] = `Bearer ${serverKey}`;
        }
      }
    }

    const upstream = await fetch(effectiveUrl, {
      method: reqMethod,
      headers: effectiveHeaders,
      body: serializedBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(reqMethod === 'GET' ? 20_000 : 120_000),
    });
    const bodyText = await upstream.text();
    return res.json({
      ok: upstream.ok,
      status: upstream.status,
      bodyText,
      headers: Object.fromEntries(upstream.headers.entries()),
    });
  } catch (e: any) {
    return res.status(502).json({ ok: false, status: 0, bodyText: '', error: e?.message || String(e) });
  }
});

// Health check for relay endpoints — unified across Express & Vercel serverless
app.get('/api/llm/relay-health', async (_req: Request, res: Response) => {
  const aiStatus = summarizeServerAiStatus(process.env);
  const checks: Record<string, any> = {
    serverRelay: { enabled: true, path: '/api/llm/relay', allowListedHosts: [...LLM_RELAY_ALLOWED_HOSTS_LIST] },
    supabaseRelay: {
      enabled: true,
      url: 'https://rwuyuhjkitcnekpwmoml.supabase.co/functions/v1/konklancer-relay',
      deployedFile: 'supabase/functions/konklancer-relay/index.ts',
      note: 'باید با supabase functions deploy konklancer-relay روی Supabase deploy شود تا درخواست‌ها از خارج شبکه محدود ارسال شوند',
    },
  };
  try {
    const probe = await fetch('https://rwuyuhjkitcnekpwmoml.supabase.co/functions/v1/konklancer-relay', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SUPABASE_ANON_KEY
          ? {
              apikey: process.env.SUPABASE_ANON_KEY,
              Authorization: `Bearer ${process.env.SUPABASE_ANON_KEY}`,
            }
          : {}),
      },
      body: JSON.stringify({ target_url: 'https://generativelanguage.googleapis.com/v1beta/models', mode: 'page' }),
      signal: AbortSignal.timeout(6_000),
    });
    checks.supabaseRelay.probe = { httpStatus: probe.status, ok: probe.ok, deployed: probe.status !== 404 };
    if (probe.status === 404) checks.supabaseRelay.deployedHint = 'هنوز deploy نشده — supabase functions deploy konklancer-relay';
  } catch (e: any) {
    checks.supabaseRelay.probe = { error: e?.message || String(e), note: 'در حال حاضر دسترسی مستقیم به supabase.co برقرار نیست' };
  }
  res.json({
    ok: true,
    success: true,
    runtime: 'node-express',
    serverRelay: checks.serverRelay,
    configured: aiStatus.providers,
    relay: checks,
  });
});

// Endpoint: واکشی مستقیم URL و استخراج خودکار پروژه‌ها
app.post('/api/scraper/fetch-url', async (req: Request, res: Response) => {
  try {
    const { url } = req.body || {};
    if (!url || typeof url !== 'string' || !url.trim()) {
      return res.status(400).json({ success: false, error: 'نشانی اینترنتی (URL) الزامی است.' });
    }
    emitBridgeLog(`درخواست واکشی زنده پروژه‌ها از نشانی: ${url.trim()}`);
    const result = await fetchAndParseUrl(url.trim());
    if (!result.success) {
      return res.status(result.cloudflareBlocked ? 403 : 422).json(result);
    }

    const scannedRows: ScannedProject[] = result.projects.map((p) => ({
      id: p.id,
      source: p.platformKey,
      title: p.title,
      url: p.url,
      summary: p.description,
      budget_text: p.budgetFormatted,
      bids_text: `${p.proposalsCount} پیشنهاد`,
      category: p.categoryKey,
      scraped_at: new Date().toISOString(),
    }));

    appendProjectsToFeed(SCAN_CONFIG.outFile, scannedRows);

    for (const job of result.projects) {
      emittedJobIds.add(job.id);
      io.emit('job:new', job);
    }

    emitBridgeLog(`استخراج موفق: ${result.projects.length} پروژه از ${result.url} استخراج و به فید زنده اضافه شد.`);
    io.emit('scan:done', {
      added: result.projects.length,
      total: readProjects(SCAN_CONFIG.outFile).length,
      scannedAt: new Date().toISOString(),
      source: 'url_scraper',
    });

    return res.json({
      success: true,
      count: result.projects.length,
      url: result.url,
      projects: result.projects,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'خطای غیرمنتظره در واکشی URL' });
  }
});

// Endpoint: تجزیه مستقیم سورس HTML ارسالی کاربر (پونیشا و سایر پلتفرم‌ها)
app.post('/api/scraper/parse-html', async (req: Request, res: Response) => {
  try {
    const { html, url = 'https://ponisha.ir/search/projects', platform } = req.body || {};
    if (!html || typeof html !== 'string' || !html.trim()) {
      return res.status(400).json({ success: false, error: 'محتوای HTML الزامی است.' });
    }

    const projects = parseHtmlProjects(html, url, platform);
    if (projects.length === 0) {
      return res.status(422).json({
        success: false,
        error: 'پروژه‌ای در متن یا سورس ارسالی یافت نشد. لطفاً مطمئن شوید سورس کامل صفحه را کپی کرده‌اید.',
      });
    }

    const scannedRows: ScannedProject[] = projects.map((p) => ({
      id: p.id,
      source: p.platformKey,
      title: p.title,
      url: p.url,
      summary: p.description,
      budget_text: p.budgetFormatted,
      bids_text: `${p.proposalsCount} پیشنهاد`,
      category: p.categoryKey,
      scraped_at: new Date().toISOString(),
    }));

    appendProjectsToFeed(SCAN_CONFIG.outFile, scannedRows);

    for (const job of projects) {
      emittedJobIds.add(job.id);
      io.emit('job:new', job);
    }

    emitBridgeLog(`تجزیه مستقیم سورس HTML: ${projects.length} پروژه شناسایی و در رادار قرار گرفت.`);
    io.emit('scan:done', {
      added: projects.length,
      total: readProjects(SCAN_CONFIG.outFile).length,
      scannedAt: new Date().toISOString(),
      source: 'html_parser',
    });

    return res.json({
      success: true,
      count: projects.length,
      projects,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'خطا در تجزیه سورس HTML' });
  }
});

// ---------------------------------------------------------------------------
// پیشنهادها و نتیجه‌ها (SPEC-005) — ثبت دستی، بدون هیچ ارسال خودکار.
// منطق در server/bidRoutes.ts است تا با HTTP واقعی تست شود.
// ---------------------------------------------------------------------------
registerBidRoutes(app, {
  store: getBidStore(),
  log: (message, type) => emitBridgeLog(message, type),
  emit: (event, payload) => io.emit(event, payload),
  alertSentCount: () => alertSent.size,
});

// کنترل زمان‌بند اسکن از UI (SPEC-007 §2.2) — قبلاً فقط در بوت قابل تنظیم بود
app.get('/api/scheduler', (_req: Request, res: Response) => {
  res.json({ success: true, scheduler: scanScheduler.getState() });
});

app.post('/api/scheduler', (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const state = scanScheduler.configure({
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      intervalMinutes: body.intervalMinutes === undefined ? undefined : Number(body.intervalMinutes),
    });
    io.emit('scheduler:changed', state);
    return res.json({ success: true, scheduler: scanScheduler.getState() });
  } catch (err: any) {
    return res.status(400).json({ success: false, code: 'INVALID_SCHEDULE', error: err?.message ?? 'تنظیم نامعتبر' });
  }
});

app.post('/api/scheduler/run-now', async (_req: Request, res: Response) => {
  const result = await scanScheduler.tick(true);
  return res.json({ success: result !== 'error', result, scheduler: scanScheduler.getState() });
});

// Endpoint: Sandboxed syntax check, unit testing, and safe execution for Studio deliverables
app.post('/api/studio/run', async (req: Request, res: Response) => {
  try {
    const body = req.body ?? {};
    const { files, mode = 'auto', entryFile, stdin, timeoutMs } = body;
    if (!files || typeof files !== 'object' || Array.isArray(files)) {
      return res.status(400).json({ success: false, error: 'فیلد files الزامی و باید آبجکت مسیر-محتوا باشد.' });
    }
    const allowedModes = new Set(['auto', 'syntax', 'test', 'run']);
    if (typeof mode !== 'string' || !allowedModes.has(mode)) {
      return res.status(400).json({ success: false, error: 'حالت اجرای نامعتبر.' });
    }

    const result = await runProjectInSandbox({
      files,
      mode: mode as 'auto' | 'syntax' | 'test' | 'run',
      entryFile: typeof entryFile === 'string' && entryFile.trim() ? entryFile.trim() : undefined,
      stdin: typeof stdin === 'string' ? stdin : undefined,
      timeoutMs: typeof timeoutMs === 'number' ? timeoutMs : undefined,
    });

    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'خطا در اجرای سندباکس پروژه',
    });
  }
});

// Start Express server and connect Vite in development
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    // HMR websockets cannot be proxied reliably by the preview host and file
    // watching is intentionally disabled here, so keep a single listening port.
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Vite 8: `server.ws: false` is what actually stops the websocket
        // server from grabbing the default HMR port (24678) that Express needs.
        hmr: false,
        ws: false,
        // Watch files even without HMR so a browser reload always reflects the
        // latest source. (No extra port is opened: hmr/ws are disabled.)
        watch: {},
        // Allow any host (including AI Studio preview domains)
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  if (!readLLMConfig()) console.warn('[llm] No server-side LLM credential configured; the app uses direct provider calls from its device key vault.');

  // وضعیت اسکنر را در همان لحظه‌ی راه‌اندازی گزارش می‌دهیم تا برای استفاده‌ی شخصی معلوم باشد
  // چه چیزی اسکن می‌شود و فید از کجاست (SPEC-004).
  const enabled = enabledTargets();
  const feed = loadFeedJobs();
  console.log(
    `[scanner] فید: ${SCAN_CONFIG.outFile} · ${feed.projects.length} پروژه در فایل · ${enabled.length} منبع فعال`,
  );
  if (CLOUD_CONFIG) {
    console.log(
      `[scanner] فید ابری فعال: ${CLOUD_CONFIG.repo}@${CLOUD_CONFIG.ref || 'default'} · توکن: ${CLOUD_CONFIG.token ? 'دارد' : 'ندارد'}`,
    );
    // اگر فید محلی خالی بود، یک‌بار از فید ابری پر می‌شود (شخصی‌سازی: بدون تنظیم دستی).
    if (feed.projects.length === 0 && CLOUD_CONFIG.token) {
      void syncCloudFeed(CLOUD_CONFIG)
        .then((result) => {
          console.log(`[scanner] ${result.message}`);
          if (result.written) emitBridgeLog(`فید ابری در راه‌اندازی همگام شد: ${result.cloudProjects} پروژه`, 'scan');
        })
        .catch((error) => console.warn(`[scanner] همگام‌سازی فید ابری در راه‌اندازی ناموفق بود: ${error?.message ?? error}`));
    }
  }
  if (enabled.length > 0) {
    console.log(`[scanner] منابع فعال: ${enabled.map((t) => t.name).join(' · ')}`);
  } else if (feed.projects.length > 0) {
    // فایل فید از قبل داده دارد؛ فقط اسکن خودکار خاموش است (یا منابعش فعال نشده‌اند).
    console.warn(
      '[scanner] اسکن خودکار فعال نیست؛ فید فعلی فقط از فایل خوانده می‌شود. ' +
        'برای افزودن داده‌ی تازه: docs/PERSONAL-SETUP.md (بخش‌های ۴ و ۵).',
    );
  } else {
    console.warn(
      '[scanner] هیچ منبعی فعال نیست و فایل فید هم خالی است؛ UI خالی می‌ماند. ' +
        'راهنمای راه‌اندازی شخصی: docs/PERSONAL-SETUP.md',
    );
  }
  if (SCAN_CONFIG.intervalMinutes > 0) {
    console.log(`[scanner] اسکن خودکار هر ${SCAN_CONFIG.intervalMinutes} دقیقه فعال است.`);
  }

  // ── Resilient listen ────────────────────────────────────────────────
  // The preview supervisor may briefly hold the port while restarting a
  // previous instance, so retry with backoff instead of crashing the process.
  let listenAttempt = 0;
  const maxListenAttempts = 8;
  const onListening = () => {
    console.log(`Konklancer server & Socket.io bridge running at http://localhost:${PORT}`);
  };
  const tryListen = () => {
    listenAttempt += 1;
    httpServer.listen(PORT, '0.0.0.0', onListening);
  };
  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenAttempt < maxListenAttempts) {
      console.warn(`[server] پورت ${PORT} موقتاً در اشغال است (تلاش ${listenAttempt}/${maxListenAttempts}) — تلاش مجدد...`);
      setTimeout(tryListen, 700);
      return;
    }
    if (err.code === 'EADDRINUSE') {
      console.warn(`[server] پورت ${PORT} در حال استفاده است؛ یک نمونهٔ دیگر از سرور در حال سرویس‌دهی است.`);
      process.exit(0);
    }
    console.error('[server] listen error', err);
    process.exit(1);
  });
  tryListen();
}

startServer();
