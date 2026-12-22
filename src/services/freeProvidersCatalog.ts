/**
 * Comprehensive December 2026 catalog of Free-Tier OpenAI-compatible LLM API providers
 * and ready-to-run Free GPU Notebook launchers (Kaggle, Google Colab, Lightning AI, HF Spaces).
 */

export interface FreeApiProvider {
  id: string;
  name: string;
  endpoint: string;
  defaultModel: string;
  freeQuotaFa: string;
  noCardRequired: boolean;
  signupUrl: string;
  notesFa: string;
}

export interface FreeGpuLauncher {
  id: 'kaggle' | 'colab' | 'lightning' | 'huggingface';
  name: string;
  vram: string;
  quotaFa: string;
  recommendedModel: string;
  launchUrl: string;
  script: string;
  stepsFa: string[];
}

export const FREE_API_PROVIDERS: FreeApiProvider[] = [
  {
    id: 'arena',
    name: 'Arena.ai API',
    endpoint: 'https://api.arena.ai/v1',
    defaultModel: 'arena-auto',
    freeQuotaFa: 'دسترسی یکپارچه به مدل‌های پرچمدار با arena-auto',
    noCardRequired: false,
    signupUrl: 'https://platform.arena.ai',
    notesFa: 'سازگار با فرمت OpenAI و Anthropic (ریشه https://api.arena.ai)',
  },
  {
    id: 'cerebras',
    name: 'Cerebras Cloud',
    endpoint: 'https://api.cerebras.ai/v1',
    defaultModel: 'gpt-oss-120b',
    freeQuotaFa: '~1,000,000 توکن/روز (30 RPM)',
    noCardRequired: true,
    signupUrl: 'https://cloud.cerebras.ai',
    notesFa: 'سریع‌ترین استنتاج حال حاضر، عالی برای پاسخ‌های فوری',
  },
  {
    id: 'nvidia-nim',
    name: 'NVIDIA NIM',
    endpoint: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    freeQuotaFa: '~40 RPM / ~1,000 درخواست/روز',
    noCardRequired: true,
    signupUrl: 'https://build.nvidia.com',
    notesFa: 'شامل DeepSeek، Llama، Nemotron، Gemma و MiniMax',
  },
  {
    id: 'zai-glm',
    name: 'Z.ai (GLM Flash)',
    endpoint: 'https://api.z.ai/api/paas/v4',
    defaultModel: 'glm-4.7-flash',
    freeQuotaFa: '~1,000 درخواست/روز (1 req/sec)',
    noCardRequired: true,
    signupUrl: 'https://z.ai',
    notesFa: 'اندپوینت بین‌المللی، شامل GLM-4.6V-Flash (تصویر) و GLM-4.7-Flash',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    endpoint: 'https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1',
    defaultModel: '@cf/google/gemma-4-26b-a4b-it',
    freeQuotaFa: '10,000 Neurons/روز',
    noCardRequired: true,
    signupUrl: 'https://dash.cloudflare.com',
    notesFa: 'نیاز به جایگزینی ACCOUNT_ID در آدرس اندپوینت',
  },
  {
    id: 'sambanova',
    name: 'SambaNova Cloud',
    endpoint: 'https://api.sambanova.ai/v1',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    freeQuotaFa: 'پلن رایگان با rate-limit (بدون کارت)',
    noCardRequired: true,
    signupUrl: 'https://cloud.sambanova.ai',
    notesFa: 'مناسب تست و اجرای سریع مدل‌های آزاد',
  },
  {
    id: 'cohere',
    name: 'Cohere (Trial Key)',
    endpoint: 'https://api.cohere.ai/compatibility/v1',
    defaultModel: 'command-a-03-2025',
    freeQuotaFa: '1,000 تماس/ماه (20 RPM)',
    noCardRequired: true,
    signupUrl: 'https://dashboard.cohere.com',
    notesFa: 'کلید آزمایشی فقط برای توسعه و استفاده غیرتجاری',
  },
  {
    id: 'ovh',
    name: 'OVHcloud AI Endpoints',
    endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1',
    defaultModel: 'Qwen3.8-27B',
    freeQuotaFa: '2 RPM به ازای هر IP (حتی بدون اکانت!)',
    noCardRequired: true,
    signupUrl: 'https://endpoints.ai.cloud.ovh.net',
    notesFa: 'میزبانی اروپایی، عالی برای تست سریع بدون ثبت‌نام',
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    endpoint: 'https://api.groq.com/openai/v1',
    defaultModel: 'openai/gpt-oss-120b',
    freeQuotaFa: '30 RPM / 1,000 درخواست/روز',
    noCardRequired: true,
    signupUrl: 'https://console.groq.com',
    notesFa: 'سرعت بسیار بالا روی چیپ LPU + پشتیبانی از Whisper',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (:free)',
    endpoint: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    freeQuotaFa: '50 درخواست/روز (1,000/روز با $10 شارژ)',
    noCardRequired: true,
    signupUrl: 'https://openrouter.ai',
    notesFa: 'بیش از ۲۰ مدل رایگان با پسوند :free',
  },
  {
    id: 'gemini',
    name: 'Google AI Studio (Gemini)',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-4-hydrogen',
    freeQuotaFa: 'پلن رایگان دائمی روی مدل‌های Flash و Gemma 4',
    noCardRequired: true,
    signupUrl: 'https://aistudio.google.com',
    notesFa: 'پنجره کانتکست بزرگ و پشتیبانی عالی از تصویر/کد',
  },
];

export const FREE_GPU_LAUNCHERS: FreeGpuLauncher[] = [
  {
    id: 'kaggle',
    name: 'Kaggle Notebooks (2× T4)',
    vram: '32 GB VRAM (2× 16GB T4)',
    quotaFa: 'حدود ۳۰ ساعت GPU رایگان در هفته',
    recommendedModel: 'qwen3.8:27b',
    launchUrl: 'https://www.kaggle.com/code',
    stepsFa: [
      'یک نوت‌بوک جدید بسازید و Accelerator را روی GPU T4 x2 بگذارید.',
      'گزینه Internet را در تنظیمات نوت‌بوک روشن کنید.',
      'اسکریپت زیر را در یک سلول اجرا کرده و URL تونل را در Konklancer قرار دهید.',
    ],
    script: `# Kaggle 2x T4 (32GB VRAM) — Run qwen3.8:27b via Ollama + Cloudflare Tunnel
import subprocess, time, re
subprocess.run("curl -fsSL https://ollama.com/install.sh | sh", shell=True, check=True)
subprocess.run("curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared", shell=True, check=True)
subprocess.Popen(["ollama", "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(3)
subprocess.run(["ollama", "pull", "qwen3.8:27b"], check=True)
log = open("/tmp/cf.log", "w")
subprocess.Popen(["cloudflared", "tunnel", "--url", "http://127.0.0.1:11434", "--no-autoupdate"], stdout=log, stderr=log)
for _ in range(30):
    time.sleep(1)
    m = re.search(r"https://[a-z0-9-]+\\.trycloudflare\\.com", open("/tmp/cf.log").read())
    if m:
        print("Base URL:", m.group(0) + "/v1")
        print("Model   : qwen3.8:27b")
        print("API Key : ollama")
        break`,
  },
  {
    id: 'colab',
    name: 'Google Colab (T4)',
    vram: '16 GB VRAM (T4)',
    quotaFa: 'سهمیه رایگان روزانه با قطع‌شدن دوره‌ای',
    recommendedModel: 'gemma4:12b',
    launchUrl: 'https://colab.research.google.com',
    stepsFa: [
      'از منوی Runtime نوع پردازنده را روی T4 GPU قرار دهید.',
      'اسکریپت زیر را در یک سلول اجرا کنید تا gemma4:12b با فضای کانتکست مناسب بالا بیاید.',
      'آدرس trycloudflare.com/v1 را در تنظیمات Custom LLM وارد کنید.',
    ],
    script: `# Google Colab T4 (16GB VRAM) — Run gemma4:12b via Ollama + Cloudflare Tunnel
import subprocess, time, re
subprocess.run("curl -fsSL https://ollama.com/install.sh | sh", shell=True, check=True)
subprocess.run("curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared", shell=True, check=True)
subprocess.Popen(["ollama", "serve"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(3)
subprocess.run(["ollama", "pull", "gemma4:12b"], check=True)
log = open("/tmp/cf.log", "w")
subprocess.Popen(["cloudflared", "tunnel", "--url", "http://127.0.0.1:11434", "--no-autoupdate"], stdout=log, stderr=log)
for _ in range(30):
    time.sleep(1)
    m = re.search(r"https://[a-z0-9-]+\\.trycloudflare\\.com", open("/tmp/cf.log").read())
    if m:
        print("Base URL:", m.group(0) + "/v1")
        print("Model   : gemma4:12b")
        print("API Key : ollama")
        break`,
  },
  {
    id: 'lightning',
    name: 'Lightning AI Studios',
    vram: 'T4 / L4 (ساعات رایگان ماهانه)',
    quotaFa: 'محیط VS Code کامل با حافظه پایدار',
    recommendedModel: 'qwen3-coder:30b',
    launchUrl: 'https://lightning.ai',
    stepsFa: [
      'یک Studio جدید با GPU رایگان بسازید.',
      'اسکریپت Bash زیر را در ترمینال Studio اجرا کنید.',
      'مدل روی دیسک Studio ذخیره می‌ماند و بارهای بعدی فوراً اجرا می‌شود.',
    ],
    script: `#!/usr/bin/env bash
set -e
curl -fsSL https://ollama.com/install.sh | sh
nohup ollama serve >/tmp/ollama.log 2>&1 &
sleep 3
ollama pull qwen3-coder:30b
echo "Ready at http://127.0.0.1:11434/v1 — expose port 11434 or use cloudflared."`,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Spaces (ZeroGPU)',
    vram: 'ZeroGPU (اشتراکی A10G / H200)',
    quotaFa: 'رایگان برای دمو و اندپوینت سبک',
    recommendedModel: 'Qwen/Qwen3.8-27B',
    launchUrl: 'https://huggingface.co/spaces',
    stepsFa: [
      'یک Space جدید از نوع Gradio بسازید و سخت‌افزار ZeroGPU را انتخاب کنید.',
      'فایل app.py زیر را قرار دهید تا یک API سریع و رایگان داشته باشید.',
    ],
    script: `import gradio as gr
import spaces
from transformers import pipeline

pipe = pipeline("text-generation", model="Qwen/Qwen3-8B", device_map="auto")

@spaces.GPU
def generate(prompt: str):
    return pipe(prompt, max_new_tokens=512)[0]["generated_text"]

gr.Interface(fn=generate, inputs="text", outputs="text", title="Konklancer HF Endpoint").launch()`,
  },
];
