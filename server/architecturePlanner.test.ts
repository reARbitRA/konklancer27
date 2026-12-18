import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FreelanceJob } from '../src/types';
import {
  ArchitecturePlannerError,
  answerArchitectureQuestion,
  applyArchitecturePlanEdit,
  approveArchitecturePlan,
  assertPlanApprovedForGeneration,
  buildApprovedPlanGenerationContext,
  generateArchitecturePlan,
  selectRecommendedOption,
  validateAndNormalizeArchitecturePlan,
} from '../src/services/architecturePlanner';
import { generateEnterpriseDeliverablePackage } from '../src/services/deliveryEngine';

const geminiProfile = {
  provider: 'gemini' as const,
  endpoint: 'https://generativelanguage.googleapis.com/v1beta',
  apiKey: 'test-gemini-key',
  model: 'gemini-3.5-flash-lite',
};

function makeJob(overrides: Partial<FreelanceJob> = {}): FreelanceJob {
  return {
    id: 'job-arch-1',
    title: 'ساخت سرویس خزنده و گزارش‌گیر قیمت محصولات با داشبورد وب',
    description:
      'نیاز به یک ابزار پایتون برای جمع‌آوری قیمت از ۳ فروشگاه آنلاین، ذخیره محلی تاریخچه در SQLite، خروجی اکسل و داشبورد ساده تحت وب روی سرور لینوکس تک‌گره‌ای داریم.',
    budget: 18000000,
    budgetFormatted: '۱۸٬۰۰۰٬۰۰۰ تومان',
    deadline: '۱۴ روز',
    postedTime: 'امروز',
    platform: 'کارلنسر',
    platformKey: 'karlancer',
    clientName: 'کارفرمای تست',
    clientRating: 4.8,
    clientReviews: 12,
    category: 'هوش مصنوعی و اتوماسیون',
    categoryKey: 'ai',
    tags: ['Python', 'SQLite', 'Scraping'],
    proposalsCount: 4,
    avgBid: 17000000,
    url: 'https://example.com/job/1',
    status: 'new',
    priority: 'High',
    relevanceScore: 95,
    relevanceTier: 'prime',
    relevanceReason: 'تناسب مستقیم با اسکریپت‌نویسی و ابزار داده',
    ...overrides,
  };
}

function buildValidRawPlan(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 1,
    isTrivialProject: false,
    projectGoal: 'تولید سامانه خودکار جمع‌آوری و تحلیل تاریخچه قیمت فروشگاه‌ها به همراه گزارش اکسل و داشبورد.',
    projectUnderstanding:
      'سیستم باید زمان‌بندی جمع‌آوری داده از ۳ منبع را اجرا کرده، تاریخچه قیمت را محلی ذخیره کند و امکان خروجی اکسل و مرور در داشبورد سبک را بدهد.',
    users: [
      { role: 'تحلیلگر قیمت', description: 'مشاهده نوسانات و دانلود فایل اکسل' },
      { role: 'مدیر محصول', description: 'تعریف لیست محصولات هدف و بررسی گزارش روزانه' },
    ],
    userJourneys: [
      'افزودن لینک محصول -> اجرای پایش زمان‌بندی‌شده -> مشاهده نمودار تغییرات و خروجی اکسل',
    ],
    functionalRequirements: [
      {
        id: 'REQ-1',
        text: 'دریافت قیمت و موجودی از ۳ آداپتور فروشگاهی با retry و مدیریت خطا',
        priority: 'must',
        acceptance: ['ثبت رکورد قیمت با timestamp و وضعیت در دسترس بودن'],
      },
      {
        id: 'REQ-2',
        text: 'خروجی فایل اکسل مرتب‌سازی‌شده و داشبورد تحت وب محلی',
        priority: 'must',
        acceptance: ['تولید xlsx معتبر بدون نیاز به سرویس بیرونی'],
      },
    ],
    nonGoals: [
      'پرداخت آنلاین و درگاه بانکی',
      'اپلیکیشن موبایل بومی iOS/Android',
    ],
    constraints: {
      platform: ['Linux VPS (تک‌گره‌ای)'],
      budget: '۱۸٬۰۰۰٬۰۰۰ تومان',
      schedule: 'نامشخص / اعلام‌نشده',
      deployment: ['اجرای تک‌گره‌ای بدون کلاستر کانتینری'],
      other: [],
    },
    dataAndSecurity: {
      entities: [
        { name: 'ProductWatch', fields: ['id', 'url', 'store', 'active'], sensitivity: 'internal' },
        { name: 'PriceSnapshot', fields: ['id', 'productId', 'price', 'capturedAt'], sensitivity: 'internal' },
      ],
      rolesAndPermissions: [
        { role: 'owner', permissions: ['manage_targets', 'export_reports'] },
      ],
      securityNotes: ['عدم ذخیره رمز عبور فروشگاه‌ها در متن ساده و رعایت نرخ درخواست مجاز'],
    },
    nonFunctionalRequirements: [
      {
        id: 'NFR-1',
        category: 'deployment',
        text: 'اجرا روی سرور لینوکس تک‌گره‌ای با حداقل مصرف حافظه',
        source: 'stated',
      },
      {
        id: 'NFR-2',
        category: 'reliability',
        text: 'تحمل خطای موقت شبکه با مکانیزم backoff (فرض پیشنهادی)',
        source: 'assumption',
      },
    ],
    assumptions: [
      {
        id: 'ASM-1',
        text: 'فروشگاه‌های هدف نیاز به حل کپچای تعاملی انسانی ندارند.',
        impact: 'در صورت وجود کپچای پیچیده نیاز به یکپارچه‌سازی مرورگر یا تعویض منبع است.',
      },
    ],
    openQuestions: [],
    options: [
      {
        id: 'option-a',
        title: 'مونولیت ماژولار Python + FastAPI + SQLite',
        summary: 'یک سرویس واحد سبک با آداپتورهای مجزا، SQLite و داشبورد HTML سروری.',
        evaluation: {
          fit: 'عالی — کاملاً منطبق با مقیاس تک‌گره‌ای',
          implementationEffort: 'کم تا متوسط',
          maintainability: 'بالا — یک زبان و استقرار ساده',
          operationalBurden: 'بسیار پایین — تک فایل دیتابیس و تک پردازش',
          security: 'مناسب برای محیط داخلی با کنترل ورودی URL',
          cost: 'حداقل هزینه سرور',
          migrationRisk: 'متوسط — امکان انتقال schema به Postgres در آینده',
        },
        pros: ['راه‌اندازی سریع', 'بدون وابستگی به دیتابیس خارجی'],
        cons: ['هم‌زمانی نوشتن محدود در مقیاس ده‌ها هزار رکوئست هم‌زمان'],
        techStack: [
          {
            layer: 'backend',
            choice: 'Python 3 + FastAPI + SQLite',
            purpose: 'زمان‌بندی خزش، API و ذخیره تاریخچه قیمت',
            rationale: 'هم‌راستا با بریف پایتون و محدودیت سرور تک‌گره‌ای',
            alternatives: ['Node.js + Express + SQLite'],
            tradeoffs: 'مقیاس‌پذیری افقی ندارد اما برای ۳ فروشگاه ایده‌آل است',
            versionConfidence: 'نیازمند تطبیق با نسخه Python نصب‌شده روی سرور مقصد',
          },
        ],
      },
      {
        id: 'option-b',
        title: 'پایپ‌لاین Node.js TypeScript + Worker جداگانه + PostgreSQL',
        summary: 'معماری دوقسمتی با صف کار و دیتابیس مستقل.',
        evaluation: {
          fit: 'متوسط — فراتر از نیاز فعلی ۳ فروشگاه',
          implementationEffort: 'متوسط تا بالا',
          maintainability: 'مناسب در تیم‌های بزرگ‌تر',
          operationalBurden: 'متوسط رو به بالا — نگهداری دیتابیس و دو سرویس',
          security: 'خوب با تفکیک دسترسی شبکه',
          cost: 'نیازمند منابع بیشتر',
          migrationRisk: 'کم',
        },
        pros: ['آماده برای افزایش تعداد منابع به صدها فروشگاه'],
        cons: ['پیچیدگی عملیاتی بیشتر و خارج از اولویت پایتون بریف'],
        techStack: [
          {
            layer: 'backend',
            choice: 'TypeScript + PostgreSQL',
            purpose: 'صف خزش و گزارش‌گیری',
            rationale: 'مناسب پروژه‌های هم‌زمانی بالا',
            alternatives: ['Python + Celery'],
            tradeoffs: 'بار نگهداری بیشتر نسبت به SQLite',
            versionConfidence: 'نامشخص تا زمان تایید محیط هدف',
          },
        ],
      },
    ],
    recommendedOptionId: 'option-a',
    recommendationRationale: 'گزینه A با حداقل سربار عملیاتی دقیقاً روی سرور تک‌گره‌ای و نیاز پایتون پروژه منطبق است.',
    tradeOffsSummary: 'پشتیبانی از نوشتن هم‌زمان بالا در ازای استقرار بسیار ساده و بی‌دردسر به تعویق افتاده است.',
    architectureDesign: {
      moduleBoundaries: [
        { name: 'store_adapters', responsibility: 'واکشی و پارس استاندارد از هر فروشگاه', dependsOn: [] },
        { name: 'price_repository', responsibility: 'ثبت و کوئری تاریخچه در SQLite', dependsOn: [] },
        { name: 'excel_exporter', responsibility: 'ساخت خروجی اکسل', dependsOn: ['price_repository'] },
      ],
      keyInterfaces: [
        {
          name: 'StoreAdapter.fetchPrice',
          kind: 'type',
          contract: '(url: string) => Promise<{ price: number; inStock: boolean; capturedAt: string }>',
        },
      ],
      deploymentApproach: 'اجرای سرویس واحد با systemd یا Docker تک‌کانتینری و فایل SQLite محلی',
      testingStrategy: 'تست واحد با HTML فیکسچر محلی و تست ادغام SQLite موقت بدون نیاز به اینترنت',
    },
    decisions: [
      {
        id: 'ADR-1',
        decision: 'استفاده از SQLite به جای PostgreSQL در نسخه اول',
        rationale: 'استقرار تک‌گره‌ای بدون نیاز به مدیریت سرور دیتابیس جداگانه',
        alternatives: ['PostgreSQL'],
        consequences: ['بکاپ‌گیری ساده با کپی فایل اما محدود به یک گره'],
      },
    ],
    risks: [
      {
        id: 'RISK-1',
        risk: 'تغییر ساختار DOM فروشگاه‌های هدف',
        severity: 'high',
        mitigation: 'جداسازی هر فروشگاه در آداپتور مستقل و ثبت هشدار خطای پارس',
      },
    ],
    roadmap: [
      {
        id: 'STAGE-1',
        goal: 'مدل داده SQLite و آداپتور پایه با تست فیکسچر محلی',
        deliverables: ['schema.sql', 'price_repository.py', 'tests/test_adapters.py'],
        dependencies: [],
        acceptanceChecks: ['پاس شدن تمام تست‌های واحد آفلاین'],
      },
      {
        id: 'STAGE-2',
        goal: 'داشبورد وب و خروجی اکسل',
        deliverables: ['app.py', 'exporter.py'],
        dependencies: ['STAGE-1'],
        acceptanceChecks: ['تولید فایل xlsx و نمایش تاریخچه'],
      },
    ],
    ...overrides,
  };
}

function mockGeminiJsonResponse(payload: unknown): Response {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: typeof payload === 'string' ? payload : JSON.stringify(payload) }],
          },
        },
      ],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

test('1. Sufficiently specified brief yields validated ArchitecturePlan with options, NFR distinction, and boundaries', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedBody: any;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedBody = JSON.parse(String(init?.body));
    return mockGeminiJsonResponse(buildValidRawPlan());
  }) as typeof fetch;

  try {
    const plan = await generateArchitecturePlan(makeJob(), { overrideConfig: geminiProfile });
    assert.ok(capturedUrl.includes('/models/gemini-3.5-flash-lite:generateContent'));
    assert.equal(capturedBody.generationConfig?.responseMimeType, 'application/json');
    assert.equal(plan.status, 'ready-for-review');
    assert.equal(plan.options.length, 2);
    assert.equal(plan.recommendedOptionId, 'option-a');
    assert.equal(plan.nonGoals.length, 2);
    assert.equal(plan.nonFunctionalRequirements.find((n) => n.id === 'NFR-1')?.source, 'stated');
    assert.equal(plan.nonFunctionalRequirements.find((n) => n.id === 'NFR-2')?.source, 'assumption');
    assert.equal(plan.architectureDesign.moduleBoundaries.length, 3);
    assert.equal(plan.modelUsed, 'gemini-3.5-flash-lite');
    assert.equal(plan.providerUsed, 'gemini');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('2. Incomplete brief preserves unknown constraints and returns needs-answers with targeted questions & assumptions', async () => {
  const originalFetch = globalThis.fetch;
  const incompleteRaw = buildValidRawPlan({
    constraints: {
      platform: [],
      budget: '',
      schedule: '',
      deployment: [],
      other: [],
    },
    assumptions: [
      {
        id: 'ASM-1',
        text: 'تعداد کاربران هم‌زمان زیر ۱۰۰ نفر فرض شده است.',
        impact: 'در مقیاس بالاتر کش و صف لازم می‌شود.',
      },
    ],
    openQuestions: [
      {
        id: 'Q-1',
        question: 'آیا سیستم باید روی هاست اشتراکی اجرا شود یا VPS اختصاصی؟',
        whyItMatters: 'محدودیت اجرای پردازش پس‌زمینه را تعیین می‌کند.',
      },
    ],
  });

  globalThis.fetch = (async () => mockGeminiJsonResponse(incompleteRaw)) as typeof fetch;

  try {
    const sparseJob = makeJob({
      title: 'داشبورد مدیریت سفارش',
      description: 'یک پنل ساده برای مدیریت سفارش‌ها می‌خواهم.',
      budget: 0,
      budgetFormatted: 'نامشخص',
    });
    const plan = await generateArchitecturePlan(sparseJob, { overrideConfig: geminiProfile });
    assert.equal(plan.status, 'needs-answers');
    assert.equal(plan.constraints.budget, 'نامشخص / اعلام‌نشده');
    assert.equal(plan.constraints.schedule, 'نامشخص / اعلام‌نشده');
    assert.equal(plan.assumptions.length, 1);
    assert.equal(plan.openQuestions.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('3. Option comparison evaluates all required criteria and selectRecommendedOption switches chosen option cleanly', () => {
  const plan = validateAndNormalizeArchitecturePlan(buildValidRawPlan());
  for (const opt of plan.options) {
    assert.ok(opt.evaluation.fit);
    assert.ok(opt.evaluation.implementationEffort);
    assert.ok(opt.evaluation.maintainability);
    assert.ok(opt.evaluation.operationalBurden);
    assert.ok(opt.evaluation.security);
    assert.ok(opt.evaluation.cost);
    assert.ok(opt.evaluation.migrationRisk);
    assert.ok(opt.techStack.length >= 1);
  }

  const approved = approveArchitecturePlan(plan);
  assert.equal(approved.status, 'approved');

  const switched = selectRecommendedOption(approved, 'option-b');
  assert.equal(switched.recommendedOptionId, 'option-b');
  assert.equal(switched.editedByOwner, true);
  assert.equal(switched.status, 'ready-for-review');
  assert.equal(switched.approvedAt, undefined);
});

test('4. Malformed, incomplete, or invalid model outputs fail with explicit ArchitecturePlannerError codes', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // Non-JSON response
    globalThis.fetch = (async () =>
      mockGeminiJsonResponse('Here is my plan in plain markdown without JSON.')) as typeof fetch;
    await assert.rejects(
      generateArchitecturePlan(makeJob(), { overrideConfig: geminiProfile }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'INVALID_JSON',
    );

    // Non-trivial brief with < 2 options
    globalThis.fetch = (async () =>
      mockGeminiJsonResponse(
        buildValidRawPlan({ options: [buildValidRawPlan().options && (buildValidRawPlan().options as any[])[0]] }),
      )) as typeof fetch;
    await assert.rejects(
      generateArchitecturePlan(makeJob(), { overrideConfig: geminiProfile }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'INSUFFICIENT_OPTIONS',
    );

    // Missing functionalRequirements / invalid recommendedOptionId
    assert.throws(
      () =>
        validateAndNormalizeArchitecturePlan(
          buildValidRawPlan({ functionalRequirements: [], recommendedOptionId: 'non-existent' }),
        ),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'MALFORMED_PLAN_OUTPUT',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('5. Owner edits and question answers are preserved, clear stale approval, and survive storage round-trip', () => {
  const rawWithQuestion = buildValidRawPlan({
    openQuestions: [
      {
        id: 'Q-1',
        question: 'فرمت خروجی گزارش چیست؟',
        whyItMatters: 'کتابخانه تولید گزارش را مشخص می‌کند.',
      },
    ],
  });

  const initial = validateAndNormalizeArchitecturePlan(rawWithQuestion);
  assert.equal(initial.status, 'needs-answers');

  // Answering the question moves status to ready-for-review
  const answered = answerArchitectureQuestion(initial, 'Q-1', 'فقط XLSX');
  assert.equal(answered.status, 'ready-for-review');
  assert.equal(answered.editedByOwner, true);
  assert.equal(answered.openQuestions[0].answer, 'فقط XLSX');

  // Approve plan
  const approved = approveArchitecturePlan(answered);
  assert.equal(approved.status, 'approved');
  assert.ok(approved.approvedAt);

  // Subsequent owner edit invalidates approval and clears approvedAt
  const editedAfterApproval = applyArchitecturePlanEdit(approved, (draft) => ({
    ...draft,
    nonGoals: [...draft.nonGoals, 'رابط گرافیکی پیچیده دسکتاپ'],
    ownerNotes: 'تمرکز بر سادگی اجرا',
  }));
  assert.equal(editedAfterApproval.status, 'ready-for-review');
  assert.equal(editedAfterApproval.approvedAt, undefined);
  assert.equal(editedAfterApproval.editedByOwner, true);
  assert.ok(editedAfterApproval.nonGoals.includes('رابط گرافیکی پیچیده دسکتاپ'));

  // Re-approve and verify persistence round-trip
  const reApproved = approveArchitecturePlan(editedAfterApproval);
  const persisted = JSON.parse(JSON.stringify(reApproved));
  const restored = assertPlanApprovedForGeneration(persisted);
  assert.equal(restored.status, 'approved');
  assert.equal(restored.ownerNotes, 'تمرکز بر سادگی اجرا');
  assert.ok(restored.nonGoals.includes('رابط گرافیکی پیچیده دسکتاپ'));
});

test('6. Approval gate blocks unapproved code generation and hands off full edited plan without truncation', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  const capturedPrompts: string[] = [];

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    fetchCount += 1;
    const body = JSON.parse(String(init?.body || '{}'));
    const text = body?.contents?.[0]?.parts?.[0]?.text || '';
    capturedPrompts.push(text);

    if (fetchCount <= 2) {
      return mockGeminiJsonResponse(`# سند مرحله ${fetchCount}\nتایید و تطبیق کامل با طرح.`);
    }
    return mockGeminiJsonResponse(
      '### FILE: main.py\n```python\ndef run() -> str:\n    return "ok"\n```\n\n### FILE: tests/test_suite.py\n```python\nimport unittest\nfrom main import run\n\nclass TestApp(unittest.TestCase):\n    def test_run(self):\n        self.assertEqual(run(), "ok")\n```',
    );
  }) as typeof fetch;

  try {
    // 6a. Missing plan is rejected with 0 network calls
    await assert.rejects(
      generateEnterpriseDeliverablePackage(makeJob(), {
        requireApprovedPlan: true,
        overrideConfig: geminiProfile,
      }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'PLAN_NOT_APPROVED',
    );
    assert.equal(fetchCount, 0);

    // 6b. Unapproved plan is rejected with 0 network calls
    const unapprovedPlan = validateAndNormalizeArchitecturePlan(buildValidRawPlan());
    await assert.rejects(
      generateEnterpriseDeliverablePackage(makeJob({ architecturePlan: unapprovedPlan }), {
        overrideConfig: geminiProfile,
      }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'PLAN_NOT_APPROVED',
    );
    assert.equal(fetchCount, 0);

    // 6c. Edited & approved plan hands off decision-critical fields cleanly to all 3 stages
    const customEdited = applyArchitecturePlanEdit(unapprovedPlan, (draft) => ({
      ...draft,
      recommendedOptionId: 'option-b',
      nonGoals: [...draft.nonGoals, 'UNIQUE_OWNER_NON_GOAL_TOKEN_987'],
      ownerNotes: 'UNIQUE_OWNER_NOTE_TOKEN_456',
    }));
    const approved = approveArchitecturePlan(customEdited);
    const handoff = buildApprovedPlanGenerationContext(approved);
    assert.equal(handoff.record.selectedOption.id, 'option-b');
    assert.equal(handoff.record.rejectedOptions.length, 1);
    assert.equal(handoff.record.rejectedOptions[0].id, 'option-a');

    const pkg = await generateEnterpriseDeliverablePackage(
      makeJob({ architecturePlan: approved, architecturePlanStatus: 'approved' }),
      { overrideConfig: geminiProfile },
    );

    assert.equal(fetchCount, 3);
    assert.ok(pkg.files['00-Architecture-Plan.md'].includes('UNIQUE_OWNER_NON_GOAL_TOKEN_987'));
    assert.ok(pkg.files['00-Architecture-Plan.md'].includes('UNIQUE_OWNER_NOTE_TOKEN_456'));
    assert.ok(pkg.files['main.py'].includes('def run()'));
    assert.ok(pkg.files['tests/test_suite.py'].includes('unittest.TestCase'));

    // Structured handoff reaches Stage 1, Stage 2, and Stage 3 intact (no truncation)
    for (const promptText of capturedPrompts) {
      assert.ok(promptText.includes('UNIQUE_OWNER_NON_GOAL_TOKEN_987'));
      assert.ok(promptText.includes('UNIQUE_OWNER_NOTE_TOKEN_456'));
      assert.ok(promptText.includes('"recommendedOptionId":') || promptText.includes('"selectedOption":'));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('7. Provider HTTP failure, cancellation (AbortSignal), and Gemini safety block surface cleanly', async () => {
  const originalFetch = globalThis.fetch;

  try {
    // 7a. Pre-aborted AbortController -> CANCELLED
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      generateArchitecturePlan(makeJob(), {
        overrideConfig: geminiProfile,
        signal: controller.signal,
      }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'CANCELLED',
    );

    // 7b. HTTP 503 Provider error -> PROVIDER_ERROR
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'Service Unavailable' } }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    await assert.rejects(
      generateArchitecturePlan(makeJob(), { overrideConfig: geminiProfile }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'PROVIDER_ERROR',
    );

    // 7c. Gemini safety block (empty candidates + promptFeedback.blockReason) -> PROVIDER_ERROR
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          candidates: [],
          promptFeedback: { blockReason: 'SAFETY' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )) as typeof fetch;

    await assert.rejects(
      generateArchitecturePlan(makeJob(), { overrideConfig: geminiProfile }),
      (err: any) =>
        err instanceof ArchitecturePlannerError &&
        err.code === 'PROVIDER_ERROR' &&
        err.message.includes('SAFETY'),
    );

    // 7d. Truncated partial JSON stream response -> INVALID_JSON
    globalThis.fetch = (async () =>
      mockGeminiJsonResponse('{"schemaVersion": 1, "projectGoal": "partial')) as typeof fetch;

    await assert.rejects(
      generateArchitecturePlan(makeJob(), { overrideConfig: geminiProfile }),
      (err: any) => err instanceof ArchitecturePlannerError && err.code === 'INVALID_JSON',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
