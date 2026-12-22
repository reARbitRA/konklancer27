import { CustomLLMConfig, LLMProviderId, SavedApiKeyProfile } from '../types';

/* ------------------------------------------------------------------
 * Storage wrapper with in-memory Map fallback.
 * On old Android WebView / content:// HTML files, `window.localStorage`
 * can throw SecurityError/TypeError. The index.html shim covers most
 * cases, but as a second line of defense we also keep a memory Map and
 * route every accessor through this wrapper.
 * ------------------------------------------------------------------ */

const _memoryStore = new Map<string, string>();

function _memGet(key: string): string | null {
  return _memoryStore.has(key) ? (_memoryStore.get(key) as string) : null;
}
function _memSet(key: string, value: string): void {
  _memoryStore.set(key, value);
}
function _memRemove(key: string): void {
  _memoryStore.delete(key);
}

/** Read with fallback: localStorage → in-memory Map → null */
function _getItem(key: string): string | null {
  try {
    const v = window.localStorage.getItem(key);
    if (v !== null) return v;
  } catch {
    // SecurityError / TypeError on Android WebView & file://
  }
  return _memGet(key);
}

/** Write with fallback: localStorage → in-memory Map */
function _setItem(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
    return;
  } catch {
    // QuotaExceeded / SecurityError — keep in memory so the current session continues
  }
  _memSet(key, value);
}

/** Remove from both localStorage and in-memory fallback */
function _removeItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
  _memRemove(key);
}

export interface ActiveCustomLLM {
  id?: string;
  label?: string;
  provider: string;
  endpoint: string;
  apiKey: string;
  model: string;
}

export const KEY_VAULT_STORAGE_KEY = 'konklancer_key_vault_v2';
export const LLM_CHANGED_EVENT = 'konklancer:llm-changed';

const IDB_NAME = 'konklancer_vault_db';
const IDB_STORE = 'vault_records';
const IDB_KEY = 'primary_vault_state';

function saveToIndexedDB(state: KeyVaultState): void {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(state, IDB_KEY);
      tx.oncomplete = () => db.close();
    };
  } catch {
    // ignore
  }
}

function deleteFromIndexedDB(): void {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onsuccess = () => {
      const db = req.result;
      if (db.objectStoreNames.contains(IDB_STORE)) {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
      }
      db.close();
    };
  } catch {
    // ignore
  }
}

/** بازیابی خودکار کلیدها از IndexedDB در صورت پاک شدن موقت localStorage در اندروید */
export function initKeyVaultPersistence(): void {
  if (typeof window === 'undefined' || !('indexedDB' in window)) return;
  try {
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => {
        const idbState = getReq.result as KeyVaultState | undefined;
        if (idbState && Array.isArray(idbState.profiles) && idbState.profiles.length > 0) {
          const currentVault = readKeyVault();
          if (currentVault.profiles.length === 0) {
            writeKeyVault(idbState.profiles, idbState.activeProfileId, idbState.autoFailoverKeys);
            notifyLLMChanged();
          }
        }
        db.close();
      };
    };
  } catch {
    // ignore
  }
}

export function purgeAllApiKeys(): void {
  try {
    _removeItem(KEY_VAULT_STORAGE_KEY);
    _removeItem('freelanceflow_custom_llm');
    deleteFromIndexedDB();
    for (const settingsKey of ['konklancer_settings', 'freelanceflow_settings']) {
      try {
        const prevRaw = _getItem(settingsKey);
        if (prevRaw) {
          const prevObj = JSON.parse(prevRaw);
          delete prevObj.customLLM;
          delete prevObj.apiKeyProfiles;
          delete prevObj.activeProfileId;
          _setItem(settingsKey, JSON.stringify(prevObj));
        }
      } catch {
        // ignore
      }
    }
    _memoryStore.clear();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(LLM_CHANGED_EVENT, { detail: null }));
    }
  } catch {
    // ignore
  }
}

export const PROVIDER_DEFAULTS_MAP: Record<
  LLMProviderId,
  { label: string; endpoint: string; defaultModel: string; quickModels: string[] }
> = {
  arena: {
    label: 'Arena.ai',
    endpoint: 'https://api.arena.ai/v1',
    defaultModel: 'arena-auto',
    quickModels: ['arena-auto'],
  },
  openrouter: {
    label: 'OpenRouter',
    endpoint: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    quickModels: [
      'openrouter/free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'deepseek/deepseek-r1:free',
      'deepseek/deepseek-chat:free',
      'qwen/qwen3-coder:free',
      'qwen/qwen-2.5-coder-32b-instruct:free',
      'mistralai/mistral-small-24b-instruct-2501:free',
      'anthropic/claude-3.7-sonnet',
      'openai/gpt-4o-mini',
    ],
  },
  gemini: {
    label: 'Google Gemini',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-4-hydrogen',
    quickModels: [
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
    ],
  },
  groq: {
    label: 'Groq Cloud',
    endpoint: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    quickModels: [
      'llama-3.3-70b-versatile',
      'qwen/qwen3-32b',
      'deepseek-r1-distill-llama-70b',
      'llama-3.1-8b-instant',
    ],
  },
  openai: {
    label: 'OpenAI',
    endpoint: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    quickModels: ['gpt-4o', 'gpt-4o-mini', 'o3-mini', 'o1-mini'],
  },
  ollama: {
    label: 'Ollama Local',
    endpoint: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    quickModels: ['llama3.2', 'qwen2.5-coder:14b', 'deepseek-r1:14b'],
  },
  custom: {
    label: 'DeepSeek / Custom',
    endpoint: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    quickModels: ['deepseek-chat', 'deepseek-reasoner', 'gpt-4o-mini'],
  },
};

export interface KeyVaultState {
  profiles: SavedApiKeyProfile[];
  activeProfileId: string;
  autoFailoverKeys: boolean;
}

export function notifyLLMChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LLM_CHANGED_EVENT));
  }
}

export function subscribeVaultChanges(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(LLM_CHANGED_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(LLM_CHANGED_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function readKeyVault(): KeyVaultState {
  let profiles: SavedApiKeyProfile[] = [];
  let activeProfileId = '';
  let autoFailoverKeys = true;

  try {
    const rawVault = _getItem(KEY_VAULT_STORAGE_KEY) || _memGet(KEY_VAULT_STORAGE_KEY);
    if (rawVault) {
      const parsed = JSON.parse(rawVault);
      if (Array.isArray(parsed?.profiles)) profiles = parsed.profiles;
      if (typeof parsed?.activeProfileId === 'string') activeProfileId = parsed.activeProfileId;
      if (typeof parsed?.autoFailoverKeys === 'boolean') autoFailoverKeys = parsed.autoFailoverKeys;
    }

    // مهاجرت خودکار کلید قبلی اگر خزانه جدید هنوز خالی باشد
    if (profiles.length === 0) {
      const legacyCandidates: Array<CustomLLMConfig | undefined> = [];
      for (const k of ['konklancer_settings', 'freelanceflow_settings']) {
        const s = _getItem(k);
        if (s) {
          try {
            const p = JSON.parse(s);
            if (Array.isArray(p?.apiKeyProfiles) && p.apiKeyProfiles.length > 0) {
              profiles = p.apiKeyProfiles;
              activeProfileId = p.activeProfileId || p.apiKeyProfiles[0].id;
            } else if (p?.customLLM?.apiKey?.trim()) {
              legacyCandidates.push(p.customLLM);
            }
          } catch {
            // ignore
          }
        }
      }
      const standalone = _getItem('freelanceflow_custom_llm');
      if (standalone) {
        try {
          const p = JSON.parse(standalone);
          if (p?.apiKey?.trim()) legacyCandidates.push(p);
        } catch {
          // ignore
        }
      }

      if (profiles.length === 0 && legacyCandidates[0]?.apiKey?.trim()) {
        const leg = legacyCandidates[0];
        const prov = (leg.provider || 'openrouter') as LLMProviderId;
        const migrated: SavedApiKeyProfile = {
          id: 'key-primary-1',
          label: `${PROVIDER_DEFAULTS_MAP[prov]?.label || prov} #1`,
          provider: prov,
          endpoint: leg.endpoint || PROVIDER_DEFAULTS_MAP[prov]?.endpoint || 'https://openrouter.ai/api/v1',
          apiKey: leg.apiKey.trim(),
          selectedModel:
            leg.selectedModel || PROVIDER_DEFAULTS_MAP[prov]?.defaultModel || 'meta-llama/llama-3.3-70b-instruct:free',
          availableModels: leg.availableModels || [],
          lastPingMs: leg.lastPingMs,
          enabled: true,
        };
        profiles = [migrated];
        activeProfileId = migrated.id;
      }
    }
  } catch {
    // ignore storage errors
  }

  profiles = profiles.map((p) => {
    if (p.provider !== 'gemini') return p;
    const raw = (p.selectedModel || '').trim().replace(/^models\//, '').toLowerCase();
    if (
      !raw ||
      raw === 'gemini-2.5-flash-lite' ||
      raw === 'gemini-2.5-flash' ||
      raw === 'gemini-2.5-pro' ||
      raw.startsWith('gemini-1.') ||
      raw.startsWith('gemini-2.0-')
    ) {
      return {
        ...p,
        selectedModel: raw.includes('lite') ? 'gemini-3.5-flash-lite' : 'gemini-4-hydrogen',
      };
    }
    return p;
  });

  if (profiles.length > 0 && !profiles.some((p) => p.id === activeProfileId)) {
    activeProfileId = profiles[0].id;
  }

  return { profiles, activeProfileId, autoFailoverKeys };
}

export function writeKeyVault(
  profiles: SavedApiKeyProfile[],
  activeProfileId?: string,
  autoFailoverKeys = true,
): KeyVaultState {
  const resolvedActiveId =
    profiles.find((p) => p.id === activeProfileId)?.id || profiles[0]?.id || '';
  const state: KeyVaultState = {
    profiles,
    activeProfileId: resolvedActiveId,
    autoFailoverKeys,
  };

  try {
    // ۱. ذخیره‌سازی همزمان در localStorage و حافظه فعال
    _setItem(KEY_VAULT_STORAGE_KEY, JSON.stringify(state));
    _memSet(KEY_VAULT_STORAGE_KEY, JSON.stringify(state));

    // ۲. ذخیره‌سازی پشتیبان در IndexedDB جهت تضمین بقا در ری‌استارت اندروید/تبلت
    saveToIndexedDB(state);

    // ۳. همگام‌سازی کامل با کلیدهای ماژول‌های قبلی
    const active = profiles.find((p) => p.id === resolvedActiveId);
    if (active) {
      const legacyObj: CustomLLMConfig = {
        enabled: true,
        provider: active.provider,
        endpoint: active.endpoint,
        apiKey: active.apiKey,
        selectedModel: active.selectedModel,
        availableModels: active.availableModels || [],
        lastPingMs: active.lastPingMs,
      };
      _setItem('freelanceflow_custom_llm', JSON.stringify(legacyObj));
      _memSet('freelanceflow_custom_llm', JSON.stringify(legacyObj));

      for (const settingsKey of ['konklancer_settings', 'freelanceflow_settings']) {
        try {
          const prevRaw = _getItem(settingsKey);
          const prevObj = prevRaw ? JSON.parse(prevRaw) : {};
          const nextObj = {
            ...prevObj,
            customLLM: legacyObj,
            apiKeyProfiles: profiles,
            activeProfileId: resolvedActiveId,
            autoFailoverKeys,
          };
          _setItem(settingsKey, JSON.stringify(nextObj));
        } catch {
          // ignore
        }
      }
    } else {
      // وقتی آخرین کلید حذف می‌شود، کلیدهای legacy هم پاک شوند تا دوباره مهاجرت نکنند
      _removeItem('freelanceflow_custom_llm');
      for (const settingsKey of ['konklancer_settings', 'freelanceflow_settings']) {
        try {
          const prevRaw = _getItem(settingsKey);
          if (!prevRaw) continue;
          const prevObj = JSON.parse(prevRaw);
          delete prevObj.customLLM;
          prevObj.apiKeyProfiles = [];
          prevObj.activeProfileId = '';
          prevObj.autoFailoverKeys = autoFailoverKeys;
          _setItem(settingsKey, JSON.stringify(prevObj));
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  notifyLLMChanged();
  return state;
}

/** سوییچ آنی (Real-Time) بین کلیدها و مدل‌ها از هر نقطه اپلیکیشن در صفر میلی‌ثانیه */
export function switchActiveKeyOrModel(profileId: string, newModel?: string): KeyVaultState {
  const vault = readKeyVault();
  const nextProfiles = vault.profiles.map((p) => {
    if (p.id !== profileId) return p;
    return {
      ...p,
      ...(newModel ? { selectedModel: newModel } : {}),
      lastError: undefined,
    };
  });
  return writeKeyVault(nextProfiles, profileId, vault.autoFailoverKeys);
}

/** افزودن سریع یک کلید جدید و فعال‌سازی بلافاصله آن */
export function addQuickApiKeyProfile(input: {
  label?: string;
  provider: LLMProviderId;
  apiKey: string;
  endpoint?: string;
  selectedModel?: string;
}): SavedApiKeyProfile {
  const vault = readKeyVault();
  const defaults = PROVIDER_DEFAULTS_MAP[input.provider] || PROVIDER_DEFAULTS_MAP.openrouter;
  const sameProviderCount = vault.profiles.filter((p) => p.provider === input.provider).length + 1;
  const created: SavedApiKeyProfile = {
    id: `key-${input.provider}-${Date.now().toString(36)}`,
    label: (input.label || '').trim() || `${defaults.label} #${sameProviderCount}`,
    provider: input.provider,
    endpoint: (input.endpoint || '').trim() || defaults.endpoint,
    apiKey: input.apiKey.trim(),
    selectedModel: (input.selectedModel || '').trim() || defaults.defaultModel,
    availableModels: [],
    enabled: true,
  };
  const next = [...vault.profiles, created];
  writeKeyVault(next, created.id, vault.autoFailoverKeys);
  return created;
}

function isKeylessProfile(p: { provider?: string; endpoint?: string }): boolean {
  const prov = (p.provider || '').toLowerCase();
  const ep = (p.endpoint || '').toLowerCase();
  return prov === 'ollama' || ep.includes(':11434') || ep.includes('oai.endpoints.kepler.ai.cloud.ovh.net');
}

function inferProviderId(endpoint?: string, explicit?: string, apiKey?: string): LLMProviderId {
  const key = (apiKey || '').trim();
  const ep = (endpoint || '').trim().toLowerCase();
  if (key.startsWith('AIza')) return 'gemini';
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('sk-or-')) return 'openrouter';
  if (ep.includes('generativelanguage.googleapis.com')) return 'gemini';
  if (ep.includes('api.arena.ai')) return 'arena';
  if (ep.includes('api.groq.com')) return 'groq';
  if (ep.includes('openrouter.ai')) return 'openrouter';
  if (ep.includes('api.openai.com')) return 'openai';
  if (ep.includes(':11434') || ep.includes('ollama')) return 'ollama';
  if (explicit && explicit in PROVIDER_DEFAULTS_MAP) return explicit as LLMProviderId;
  return ep ? 'custom' : 'openrouter';
}

export function readStoredCustomLLM(): ActiveCustomLLM | null {
  const vault = readKeyVault();
  const active =
    vault.profiles.find((p) => p.id === vault.activeProfileId && (p.apiKey?.trim() || isKeylessProfile(p))) ||
    vault.profiles.find((p) => p.apiKey?.trim() || isKeylessProfile(p));
  if (!active) return null;
  const key = active.apiKey?.trim() || (active.provider === 'ollama' || active.endpoint?.includes(':11434') ? 'ollama' : 'no-key');
  return {
    id: active.id,
    label: active.label,
    provider: active.provider,
    endpoint: active.endpoint,
    apiKey: key,
    model: active.selectedModel,
  };
}

/** لیست اولویت‌بندی‌شده کلیدهای فعال برای چرخش خودکار (Auto-Failover) در صورت خطای سهمیه/429 */
export function getOrderedVaultCandidates(override?: Partial<ActiveCustomLLM>): ActiveCustomLLM[] {
  if (override && (override.apiKey?.trim() || isKeylessProfile(override))) {
    const prov = inferProviderId(override.endpoint, override.provider, override.apiKey);
    const defs = PROVIDER_DEFAULTS_MAP[prov] || PROVIDER_DEFAULTS_MAP.custom;
    const key =
      override.apiKey?.trim() ||
      (prov === 'ollama' || (override.endpoint || '').includes(':11434') ? 'ollama' : 'no-key');
    return [
      {
        provider: prov,
        endpoint: override.endpoint || defs.endpoint,
        apiKey: key,
        model: override.model || defs.defaultModel,
      },
    ];
  }

  const vault = readKeyVault();
  const valid = vault.profiles.filter((p) => p.enabled !== false && (p.apiKey?.trim() || isKeylessProfile(p)));
  if (valid.length === 0) return [];

  const activeIdx = valid.findIndex((p) => p.id === vault.activeProfileId);
  const ordered =
    activeIdx > 0 ? [valid[activeIdx], ...valid.slice(0, activeIdx), ...valid.slice(activeIdx + 1)] : valid;

  const list = vault.autoFailoverKeys ? ordered : ordered.slice(0, 1);
  return list.map((p) => ({
    id: p.id,
    label: p.label,
    provider: p.provider,
    endpoint: p.endpoint,
    apiKey: p.apiKey?.trim() || (p.provider === 'ollama' || p.endpoint?.includes(':11434') ? 'ollama' : 'no-key'),
    model: p.selectedModel,
  }));
}

function toAsciiBase64(jsonStr: string): string {
  const bytes = new TextEncoder().encode(jsonStr);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function getCustomLLMHeaders(): Record<string, string> {
  const active = readStoredCustomLLM();
  if (!active) return {};
  return {
    'x-custom-llm-b64': toAsciiBase64(JSON.stringify(active)),
  };
}

export function getCustomLLMPayload(): { customLLM?: ActiveCustomLLM } {
  const active = readStoredCustomLLM();
  return active ? { customLLM: active } : {};
}
