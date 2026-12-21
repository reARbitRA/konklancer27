import React, { useMemo, useState } from 'react';
import {
  Bot,
  Cpu,
  Monitor,
  Palette,
  Server,
  Send,
  Smartphone,
  Tablet,
  Terminal,
  RotateCcw,
} from 'lucide-react';

type PreviewTarget = 'web' | 'api' | 'bot' | 'mcp' | 'cli';
type Viewport = 'desktop' | 'tablet' | 'mobile';

interface UiEditorState {
  theme: 'dark' | 'light';
  accent: string;
  radiusPx: number;
  fontScale: number;
  dir: 'rtl' | 'ltr';
}

const DEFAULT_EDITOR: UiEditorState = {
  theme: 'light',
  accent: '#4f46e5',
  radiusPx: 12,
  fontScale: 100,
  dir: 'rtl',
};

const ACCENT_PRESETS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#e11d48', '#8b5cf6'];

interface BotMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  time: string;
  buttons?: string[];
}

export interface MultiTargetPreviewProps {
  previewHtmlDoc: string;
  effectiveHtml: string;
  htmlFiles: string[];
  onSelectHtml: (file: string) => void;
}

export const MultiTargetPreview: React.FC<MultiTargetPreviewProps> = ({
  previewHtmlDoc,
  effectiveHtml,
  htmlFiles,
  onSelectHtml,
}) => {
  const [target, setTarget] = useState<PreviewTarget>('web');
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [showEditor, setShowEditor] = useState(false);
  const [editor, setEditor] = useState<UiEditorState>(DEFAULT_EDITOR);

  // Bot simulator state
  const [botInput, setBotInput] = useState('');
  const [botPlatform, setBotPlatform] = useState<'telegram' | 'discord'>('telegram');
  const [botMessages, setBotMessages] = useState<BotMessage[]>([
    {
      id: 'init',
      sender: 'bot',
      text: 'سلام! من شبیه‌ساز بات هستم. می‌توانید دستوراتی مثل /start، /help یا /status را تست کنید.',
      time: 'الان',
      buttons: ['/start', '/status', '/help'],
    },
  ]);

  // MCP simulator state
  const [mcpTool, setMcpTool] = useState('list_projects');
  const [mcpPayload, setMcpPayload] = useState('{\n  "limit": 5,\n  "minScore": 80\n}');
  const [mcpResponse, setMcpResponse] = useState<string>('');

  // API tester state
  const [apiMethod, setApiMethod] = useState<'GET' | 'POST' | 'PUT' | 'DELETE'>('GET');
  const [apiPath, setApiPath] = useState('/api/health');
  const [apiBody, setApiBody] = useState('{\n  "sample": true\n}');
  const [apiResponse, setApiResponse] = useState<string>('');

  // CLI simulator state
  const [cliInput, setCliInput] = useState('');
  const [cliLog, setCliLog] = useState<string[]>([
    '$ konklancer --version',
    'konklancer-cli v1.0.0 (ready)',
  ]);

  const patchedHtmlDoc = useMemo(() => {
    const styleInjection = `<style id="kl-live-ui-editor">
      :root {
        --kl-preview-accent: ${editor.accent};
        --kl-preview-radius: ${editor.radiusPx}px;
      }
      html {
        direction: ${editor.dir};
        font-size: ${editor.fontScale}% !important;
      }
      body {
        ${
          editor.theme === 'dark'
            ? 'background-color: #0b1020 !important; color: #e2e8f0 !important;'
            : ''
        }
      }
      button, .btn, input, select, textarea, .card {
        border-radius: ${editor.radiusPx}px !important;
      }
      a, button.primary, .btn-primary {
        accent-color: ${editor.accent};
      }
    </style>`;

    if (previewHtmlDoc.includes('</head>')) {
      return previewHtmlDoc.replace('</head>', `${styleInjection}</head>`);
    }
    return `${styleInjection}${previewHtmlDoc}`;
  }, [previewHtmlDoc, editor]);

  const viewportWidth =
    viewport === 'mobile' ? 'max-w-[390px]' : viewport === 'tablet' ? 'max-w-[768px]' : 'w-full';

  const sendBotMessage = (raw?: string) => {
    const text = (raw ?? botInput).trim();
    if (!text) return;
    const now = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
    const userMsg: BotMessage = { id: `u-${Date.now()}`, sender: 'user', text, time: now };

    let reply = `پیام «${text}» دریافت شد و توسط هندلر پیش‌فرض بات پردازش شد.`;
    let buttons: string[] | undefined;
    if (text === '/start') {
      reply = `به بات (${botPlatform === 'telegram' ? 'Telegram' : 'Discord'}) خوش آمدید! یک گزینه را انتخاب کنید:`;
      buttons = ['/status', '/help'];
    } else if (text === '/help') {
      reply = 'دستورات موجود:\n• /start — شروع و منوی اصلی\n• /status — بررسی سلامت سرویس\n• /help — نمایش راهنما';
    } else if (text === '/status') {
      reply = 'وضعیت بات: آنلاین ✓\nزمان پاسخ شبیه‌سازی‌شده: 42ms\nWebhook: آماده';
    }

    const botMsg: BotMessage = {
      id: `b-${Date.now() + 1}`,
      sender: 'bot',
      text: reply,
      time: now,
      buttons,
    };
    setBotMessages((prev) => [...prev, userMsg, botMsg]);
    if (!raw) setBotInput('');
  };

  const runMcpCall = () => {
    let parsedArgs: unknown = {};
    try {
      parsedArgs = mcpPayload.trim() ? JSON.parse(mcpPayload) : {};
    } catch {
      setMcpResponse(
        JSON.stringify(
          {
            jsonrpc: '2.0',
            error: { code: -32700, message: 'Parse error: Invalid JSON arguments' },
            id: 1,
          },
          null,
          2,
        ),
      );
      return;
    }

    const result = {
      jsonrpc: '2.0',
      id: Date.now(),
      result: {
        tool: mcpTool,
        receivedArguments: parsedArgs,
        status: 'simulated_ok',
        latencyMs: 18,
      },
    };
    setMcpResponse(JSON.stringify(result, null, 2));
  };

  const runApiTest = () => {
    let parsedBody: unknown = undefined;
    if (apiMethod !== 'GET' && apiBody.trim()) {
      try {
        parsedBody = JSON.parse(apiBody);
      } catch {
        setApiResponse(JSON.stringify({ status: 400, error: 'Invalid JSON request body' }, null, 2));
        return;
      }
    }
    setApiResponse(
      JSON.stringify(
        {
          status: 200,
          method: apiMethod,
          path: apiPath,
          latencyMs: 24,
          requestBody: parsedBody ?? null,
          response: { ok: true, mode: 'preview_simulation' },
        },
        null,
        2,
      ),
    );
  };

  const runCliCommand = () => {
    const cmd = cliInput.trim();
    if (!cmd) return;
    setCliLog((prev) => [
      ...prev,
      `$ ${cmd}`,
      cmd === 'help'
        ? 'Available: help, status, build, test, clear'
        : cmd === 'clear'
          ? ''
          : `[preview] executed "${cmd}" (exit 0)`,
    ].filter((l) => l !== ''));
    setCliInput('');
  };

  return (
    <div className="p-4 space-y-3">
      {/* Top control bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
          {([
            { id: 'web', icon: Monitor, label: 'وب' },
            { id: 'api', icon: Server, label: 'API / بک‌اند' },
            { id: 'bot', icon: Bot, label: 'بات' },
            { id: 'mcp', icon: Cpu, label: 'MCP' },
            { id: 'cli', icon: Terminal, label: 'CLI' },
          ] as const).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTarget(id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                target === id
                  ? 'bg-indigo-600 text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {target === 'web' && (
          <div className="flex flex-wrap items-center gap-2">
            {htmlFiles.length > 1 && (
              <select
                value={effectiveHtml}
                onChange={(e) => onSelectHtml(e.target.value)}
                dir="ltr"
                className="kl-input !h-8 !w-auto font-mono text-[11.5px]"
              >
                {htmlFiles.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
              {([
                { id: 'desktop', icon: Monitor, label: 'دسکتاپ' },
                { id: 'tablet', icon: Tablet, label: 'تبلت' },
                { id: 'mobile', icon: Smartphone, label: 'موبایل' },
              ] as const).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewport(id)}
                  title={label}
                  className={`p-1.5 rounded-md transition-colors ${
                    viewport === id
                      ? 'bg-indigo-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowEditor((s) => !s)}
              className={`kl-btn kl-btn--sm ${
                showEditor ? 'kl-btn--primary' : 'kl-btn--subtle'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>ویرایشگر UI/UX</span>
            </button>
          </div>
        )}
      </div>

      {/* User-friendly Visual UI/UX Editor */}
      {target === 'web' && showEditor && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 flex flex-wrap items-center gap-4 text-[11.5px]">
          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-secondary)] font-semibold">تم:</span>
            <button
              type="button"
              onClick={() => setEditor((e) => ({ ...e, theme: e.theme === 'dark' ? 'light' : 'dark' }))}
              className="kl-btn kl-btn--subtle kl-btn--sm"
            >
              {editor.theme === 'dark' ? 'تاریک' : 'روشن'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-secondary)] font-semibold">جهت:</span>
            <button
              type="button"
              onClick={() => setEditor((e) => ({ ...e, dir: e.dir === 'rtl' ? 'ltr' : 'rtl' }))}
              className="kl-btn kl-btn--subtle kl-btn--sm font-mono"
            >
              {editor.dir.toUpperCase()}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[var(--text-secondary)] font-semibold">رنگ:</span>
            <div className="flex items-center gap-1">
              {ACCENT_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setEditor((e) => ({ ...e, accent: c }))}
                  className={`w-5 h-5 rounded-full border-2 ${
                    editor.accent === c ? 'border-[var(--text-primary)] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                  title={c}
                />
              ))}
            </div>
          </div>

          <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="font-semibold">گردی:</span>
            <input
              type="range"
              min={0}
              max={24}
              value={editor.radiusPx}
              onChange={(e) => setEditor((prev) => ({ ...prev, radiusPx: Number(e.target.value) }))}
              className="w-20"
            />
            <span className="font-mono w-8">{editor.radiusPx}px</span>
          </label>

          <label className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="font-semibold">فونت:</span>
            <input
              type="range"
              min={85}
              max={120}
              value={editor.fontScale}
              onChange={(e) => setEditor((prev) => ({ ...prev, fontScale: Number(e.target.value) }))}
              className="w-20"
            />
            <span className="font-mono w-9">{editor.fontScale}%</span>
          </label>

          <button
            type="button"
            onClick={() => setEditor(DEFAULT_EDITOR)}
            className="kl-btn kl-btn--subtle kl-btn--sm ms-auto"
            title="بازنشانی تنظیمات"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Target 1: Web Live Preview */}
      {target === 'web' && (
        <div className="flex justify-center rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-sunken,#f1f5f9)] p-2">
          <div className={`${viewportWidth} transition-all duration-200 rounded-lg overflow-hidden border border-[var(--border-hairline)] bg-white shadow-sm`}>
            <iframe
              title={`Web Preview: ${effectiveHtml}`}
              sandbox="allow-scripts"
              srcDoc={patchedHtmlDoc}
              className="w-full h-[460px] border-0 bg-white"
            />
          </div>
        </div>
      )}

      {/* Target 2: Telegram / Discord Bot Simulator */}
      {target === 'bot' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <span className="text-[12px] font-bold text-[var(--text-primary)]">
              شبیه‌ساز پیام‌رسان ({botPlatform === 'telegram' ? 'Telegram' : 'Discord'})
            </span>
            <div className="inline-flex rounded-md border border-[var(--border-hairline)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setBotPlatform('telegram')}
                className={`px-2 py-0.5 rounded ${botPlatform === 'telegram' ? 'bg-sky-500 text-white' : ''}`}
              >
                Telegram
              </button>
              <button
                type="button"
                onClick={() => setBotPlatform('discord')}
                className={`px-2 py-0.5 rounded ${botPlatform === 'discord' ? 'bg-indigo-500 text-white' : ''}`}
              >
                Discord
              </button>
            </div>
          </div>

          <div className="h-[340px] overflow-y-auto p-3 space-y-2.5 bg-[var(--surface-app)]">
            {botMessages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender === 'user' ? 'items-start' : 'items-end'}`}
              >
                <div
                  className={`max-w-[82%] rounded-xl px-3 py-2 text-[12px] whitespace-pre-wrap ${
                    m.sender === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-[var(--surface-card)] border border-[var(--border-hairline)] text-[var(--text-primary)]'
                  }`}
                >
                  {m.text}
                </div>
                {m.buttons && (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {m.buttons.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => sendBotMessage(b)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-mono bg-sky-500/10 text-sky-600 border border-sky-500/30 hover:bg-sky-500/20"
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="p-2.5 border-t border-[var(--border-hairline)] flex items-center gap-2">
            <input
              type="text"
              value={botInput}
              onChange={(e) => setBotInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendBotMessage();
              }}
              placeholder="پیام یا دستور (مثلاً /start یا /status)..."
              className="kl-input !h-9 flex-1 text-[12px]"
            />
            <button type="button" onClick={() => sendBotMessage()} className="kl-btn kl-btn--primary kl-btn--sm">
              <Send className="w-3.5 h-3.5" /> ارسال
            </button>
          </div>
        </div>
      )}

      {/* Target 3: MCP JSON-RPC Inspector */}
      {target === 'mcp' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-bold text-[var(--text-primary)]">ابزار MCP:</span>
            <input
              type="text"
              value={mcpTool}
              onChange={(e) => setMcpTool(e.target.value)}
              dir="ltr"
              className="kl-input !h-8 !w-52 font-mono text-[11.5px]"
            />
            <button type="button" onClick={runMcpCall} className="kl-btn kl-btn--primary kl-btn--sm">
              اجرای tools/call
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                ورودی JSON (Arguments)
              </div>
              <textarea
                value={mcpPayload}
                onChange={(e) => setMcpPayload(e.target.value)}
                dir="ltr"
                rows={8}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-app)] p-2 font-mono text-[11.5px]"
              />
            </div>
            <div>
              <div className="text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                پاسخ JSON-RPC 2.0
              </div>
              <pre
                dir="ltr"
                className="h-[178px] overflow-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-app)] p-2 font-mono text-[11.5px] text-emerald-600"
              >
                {mcpResponse || '// روی «اجرای tools/call» کلیک کنید'}
              </pre>
            </div>
          </div>
        </div>
      )}
      {/* Target 4: API / Backend Tester */}
      {target === 'api' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={apiMethod}
              onChange={(e) => setApiMethod(e.target.value as 'GET' | 'POST' | 'PUT' | 'DELETE')}
              dir="ltr"
              className="kl-input !h-8 !w-24 font-mono text-[11.5px]"
            >
              {(['GET', 'POST', 'PUT', 'DELETE'] as const).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="text"
              value={apiPath}
              onChange={(e) => setApiPath(e.target.value)}
              dir="ltr"
              className="kl-input !h-8 flex-1 min-w-[180px] font-mono text-[11.5px]"
            />
            <button type="button" onClick={runApiTest} className="kl-btn kl-btn--primary kl-btn--sm">
              ارسال درخواست
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea
              value={apiBody}
              onChange={(e) => setApiBody(e.target.value)}
              dir="ltr"
              rows={7}
              disabled={apiMethod === 'GET'}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-app)] p-2 font-mono text-[11.5px] disabled:opacity-50"
            />
            <pre
              dir="ltr"
              className="h-[158px] overflow-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-app)] p-2 font-mono text-[11.5px] text-emerald-600"
            >
              {apiResponse || '// روی «ارسال درخواست» کلیک کنید'}
            </pre>
          </div>
        </div>
      )}

      {/* Target 5: CLI / Terminal Simulator */}
      {target === 'cli' && (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[#0b1020] text-slate-200 overflow-hidden font-mono text-[11.5px]">
          <div className="h-[260px] overflow-y-auto p-3 space-y-1" dir="ltr">
            {cliLog.map((line, i) => (
              <div key={i} className={line.startsWith('$') ? 'text-sky-400' : 'text-emerald-400'}>
                {line}
              </div>
            ))}
          </div>
          <div className="p-2 border-t border-white/10 flex items-center gap-2" dir="ltr">
            <span className="text-sky-400">$</span>
            <input
              type="text"
              value={cliInput}
              onChange={(e) => setCliInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') runCliCommand();
              }}
              placeholder="help | status | build | test"
              className="flex-1 bg-transparent outline-none text-white"
            />
            <button type="button" onClick={runCliCommand} className="kl-btn kl-btn--primary kl-btn--sm">
              Run
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
