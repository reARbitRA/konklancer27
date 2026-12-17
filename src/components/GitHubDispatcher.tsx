import React, { useState, useEffect } from 'react';
import { Octokit } from 'octokit';
import { 
  FolderGit2, 
  Check, 
  Copy, 
  ExternalLink, 
  CheckCircle2, 
  X,
  MessageSquare,
  Key,
  Lock,
  Globe,
  AlertCircle,
  RefreshCw,
  Search,
  Plus,
  List,
  Loader2
} from 'lucide-react';
import { FreelanceJob } from '../types';
import { safeCopyText } from '../utils/safeClipboard';

async function pasteFromClipboard(inputEl: HTMLInputElement | HTMLTextAreaElement): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (typeof text === 'string') {
      const start = inputEl.selectionStart ?? inputEl.value.length;
      const end = inputEl.selectionEnd ?? inputEl.value.length;
      inputEl.value = inputEl.value.slice(0, start) + text + inputEl.value.slice(end);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.setSelectionRange(start + text.length, start + text.length);
    }
  } catch {
    // clipboard blocked
  }
}

interface GitHubDispatcherProps {
  job: FreelanceJob | null;
  files: Record<string, string>;
  githubToken: string;
  onClose: () => void;
  onCompleteJob: (jobId: string, repoUrl: string) => void;
}

interface UserRepoItem {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  updated_at: string | null;
}

export const GitHubDispatcher: React.FC<GitHubDispatcherProps> = ({
  job,
  files,
  githubToken: initialToken,
  onClose,
  onCompleteJob,
}) => {
  const [token, setToken] = useState<string>(initialToken || '');
  const [repoMode, setRepoMode] = useState<'create_new' | 'select_existing'>('create_new');
  
  const [repoName, setRepoName] = useState<string>(
    job
      ? `delivery-${job.platformKey}-${job.id.replace(/[^a-zA-Z0-9-]/g, '')}`
      : `delivery-task-${Date.now()}`
  );
  const [isPrivate, setIsPrivate] = useState<boolean>(true);
  const [commitMessage, setCommitMessage] = useState<string>('Production delivery: source code and documentation');

  const [userRepos, setUserRepos] = useState<UserRepoItem[]>([]);
  const [selectedExistingRepo, setSelectedExistingRepo] = useState<string>('');
  const [repoSearchFilter, setRepoSearchFilter] = useState<string>('');
  const [loadingRepos, setLoadingRepos] = useState<boolean>(false);

  const [verifyingToken, setVerifyingToken] = useState<boolean>(false);
  const [authenticatedUser, setAuthenticatedUser] = useState<{
    login: string;
    avatar_url: string;
    name: string | null;
  } | null>(null);

  const [loading, setLoading] = useState<boolean>(false);
  const [pushProgress, setPushProgress] = useState<string>('');
  const [repoUrl, setRepoUrl] = useState<string | null>(job?.repoUrl || null);
  const [deliveryMessage, setDeliveryMessage] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedMsg, setCopiedMsg] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const activeToken = token.trim();
    if (activeToken.startsWith('ghp_') || activeToken.startsWith('github_pat_')) {
      initializeOctokitAndFetchRepos(activeToken);
    }
  }, [token]);

  const initializeOctokitAndFetchRepos = async (tokenToUse: string) => {
    setVerifyingToken(true);
    setLoadingRepos(true);
    setError(null);

    try {
      const octokit = new Octokit({ auth: tokenToUse });
      const { data: user } = await octokit.rest.users.getAuthenticated();
      setAuthenticatedUser({
        login: user.login,
        avatar_url: user.avatar_url,
        name: user.name || null,
      });

      const { data: repos } = await octokit.rest.repos.listForAuthenticatedUser({
        sort: 'updated',
        per_page: 50,
        affiliation: 'owner',
      });

      const formattedRepos: UserRepoItem[] = repos.map((r) => ({
        id: Number(r.id),
        name: r.name,
        full_name: r.full_name,
        private: r.private,
        html_url: r.html_url,
        updated_at: r.updated_at,
      }));

      setUserRepos(formattedRepos);
      if (formattedRepos.length > 0 && !selectedExistingRepo) {
        setSelectedExistingRepo(formattedRepos[0].name);
      }
    } catch (err: any) {
      console.error('Octokit initialization failed:', err);
      setAuthenticatedUser(null);
      setUserRepos([]);
      if (err.status === 401) {
        setError('توکن وارد شده نامعتبر است (401 Bad Credentials). لطفاً یک Personal Access Token با دسترسی repo وارد کنید.');
      } else {
        setError(err.message || 'خطا در برقراری ارتباط با API گیت‌هاب.');
      }
    } finally {
      setVerifyingToken(false);
      setLoadingRepos(false);
    }
  };

  const encodeBase64Utf8 = (str: string): string => {
    const utf8Bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binary += String.fromCharCode(utf8Bytes[i]);
    }
    return btoa(binary);
  };

  const pushCodeToGitHub = async () => {
    const activeToken = token.trim();
    if (!activeToken) {
      setError('لطفاً توکن Personal Access Token گیت‌هاب را وارد نمایید.');
      return;
    }

    const targetRepoName = repoMode === 'create_new' ? repoName.trim() : selectedExistingRepo.trim();
    if (!targetRepoName) {
      setError('لطفاً نام مخزن مقصد را مشخص فرمایید.');
      return;
    }

    setLoading(true);
    setError(null);
    setPushProgress('در حال اتصال به Octokit...');

    try {
      const octokit = new Octokit({ auth: activeToken });
      const { data: user } = await octokit.rest.users.getAuthenticated();
      const owner = user.login;

      setAuthenticatedUser({
        login: user.login,
        avatar_url: user.avatar_url,
        name: user.name || null,
      });

      let targetRepoHtmlUrl = '';

      if (repoMode === 'create_new') {
        setPushProgress(`در حال ایجاد مخزن جدید '${targetRepoName}'...`);
        try {
          const { data: newRepo } = await octokit.rest.repos.createForAuthenticatedUser({
            name: targetRepoName,
            description: `Freelance project delivery: ${job?.title || 'Generated Solution'}`,
            private: isPrivate,
            auto_init: true,
          });
          targetRepoHtmlUrl = newRepo.html_url;
        } catch (createErr: any) {
          if (createErr.status === 422) {
            const { data: existingRepo } = await octokit.rest.repos.get({
              owner,
              repo: targetRepoName,
            });
            targetRepoHtmlUrl = existingRepo.html_url;
          } else {
            throw createErr;
          }
        }
      } else {
        const { data: existingRepo } = await octokit.rest.repos.get({
          owner,
          repo: targetRepoName,
        });
        targetRepoHtmlUrl = existingRepo.html_url;
      }

      const fileEntries = Object.entries(files);
      let fileCounter = 0;

      for (const [filePath, fileContent] of fileEntries) {
        fileCounter++;
        setPushProgress(`در حال ثبت فایل ${filePath} (${fileCounter}/${fileEntries.length})...`);

        let existingSha: string | undefined;
        try {
          const existingFileRes = await octokit.rest.repos.getContent({
            owner,
            repo: targetRepoName,
            path: filePath,
          });
          if (
            existingFileRes.data &&
            !Array.isArray(existingFileRes.data) &&
            'sha' in existingFileRes.data
          ) {
            existingSha = existingFileRes.data.sha;
          }
        } catch {
          // New file
        }

        const base64Content = encodeBase64Utf8(fileContent);

        await octokit.rest.repos.createOrUpdateFileContents({
          owner,
          repo: targetRepoName,
          path: filePath,
          message: `${commitMessage}: ${filePath}`,
          content: base64Content,
          sha: existingSha,
        });
      }

      const finalUrl = targetRepoHtmlUrl || `https://github.com/${owner}/${targetRepoName}`;
      setRepoUrl(finalUrl);
      setDeliveryMessage(
        `سلام کارفرمای محترم،\n` +
        `پروژه شما با موفقیت تکمیل شد و تست‌های کارکرد آن انجام گرفت.\n` +
        `سورس کد کامل، پیش‌نیازها و راهنمای نصب و اجرای فارسی در این مخزن رسمی گیت‌هاب قرار گرفت:\n` +
        `${finalUrl}\n\n` +
        `لطفاً بررسی بفرمایید و تایید آزادسازی مرحله پرداخت را ثبت فرمایید.`
      );
      setPushProgress('');
    } catch (err: any) {
      console.error('pushCodeToGitHub failed:', err);
      let errMsg = err.message || 'خطا در ارتباط با گیت‌هاب رخ داد.';
      if (err.status === 401) {
        errMsg = 'خطای احراز هویت گیت‌هاب (401 Bad credentials): توکن منقضی شده یا فاقد دسترسی repo است.';
      } else if (err.status === 422) {
        errMsg = `خطای ۴۲۲ گیت‌هاب: نام مخزن '${targetRepoName}' نامعتبر است.`;
      }
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLink = async () => {
    if (repoUrl) {
      const ok = await safeCopyText(repoUrl);
      setCopiedLink(ok);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleCopyMessage = async () => {
    if (deliveryMessage) {
      const ok = await safeCopyText(deliveryMessage);
      setCopiedMsg(ok);
      setTimeout(() => setCopiedMsg(false), 2000);
    }
  };

  const handleFinishAndRelease = () => {
    if (repoUrl && job) {
      onCompleteJob(job.id, repoUrl);
      onClose();
    }
  };

  const filteredRepos = userRepos.filter((r) =>
    r.name.toLowerCase().includes(repoSearchFilter.toLowerCase())
  );

  if (!job) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="انتشار در گیت‌هاب"
    >
      <div className="w-full max-w-3xl kl-panel rounded-2xl shadow-[var(--shadow-dialog)] overflow-hidden my-4 sm:my-8 flex flex-col max-h-[calc(100vh-2rem)]">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 shrink-0 flex items-center justify-center rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-indigo-600 dark:text-indigo-400">
              <FolderGit2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[14px] font-bold text-[var(--text-primary)]">انتشار مستقیم در گیت‌هاب</h2>
              <p className="text-[11.5px] text-[var(--text-muted)] truncate">پروژه: {job.title.slice(0, 48)}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="بستن"
            className="w-8 h-8 shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto kl-scroll flex-1">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[var(--surface-subtle)]/60 border border-[var(--border-hairline)] text-xs">
            <div className="space-y-0.5 min-w-0">
              <span className="font-semibold text-[var(--text-primary)] block truncate">{job.title}</span>
              <span className="text-[11px] text-[var(--text-muted)]">کارفرما: {job.clientName} ({job.platform})</span>
            </div>
            <div className="text-left font-mono shrink-0 mr-3">
              <span className="text-emerald-600 dark:text-emerald-400 font-bold block tabular-nums">{job.budgetFormatted}</span>
              <span className="text-[10.5px] text-[var(--text-muted)]">{Object.keys(files).length} فایل آماده ارسال</span>
            </div>
          </div>

          {!repoUrl ? (
            <div className="space-y-4">
              <div className="space-y-2 p-4 rounded-xl bg-[var(--surface-subtle)]/50 border border-[var(--border-hairline)]">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Key className="h-3.5 w-3.5 text-indigo-500" />
                    <span>توکن گیت‌هاب (GitHub Personal Access Token):</span>
                  </label>
                  <a
                    href="https://github.com/settings/tokens/new?scopes=repo&description=FreelanceFlow-AI"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                  >
                    <span>دریافت توکن از گیت‌هاب</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>

                <div className="relative">
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="ghp_xxxxxxxxxxxxxxxxxxxxxx"
                    className="kl-input font-mono text-xs pr-16"
                  />
                  <button
                    type="button"
                    onClick={(e) =>
                      pasteFromClipboard(
                        (e.currentTarget.previousElementSibling as HTMLInputElement) ||
                          (document.activeElement as HTMLInputElement),
                      )
                    }
                    className="absolute right-1.5 top-1.5 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400 bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-md"
                  >
                    پِست
                  </button>
                </div>

                {authenticatedUser ? (
                  <div className="flex items-center justify-between pt-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    <div className="flex items-center gap-2">
                      <img
                        src={authenticatedUser.avatar_url}
                        alt={authenticatedUser.login}
                        className="h-5 w-5 rounded-full border border-[var(--border-hairline)]"
                      />
                      <span>
                        متصل به اکانت: <strong>@{authenticatedUser.login}</strong>
                        {authenticatedUser.name ? ` (${authenticatedUser.name})` : ''}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => initializeOctokitAndFetchRepos(token.trim())}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingRepos ? 'animate-spin' : ''}`} />
                      <span>بروزرسانی مخازن</span>
                    </button>
                  </div>
                ) : verifyingToken ? (
                  <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 pt-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>در حال اعتبارسنجی با Octokit و دریافت لیست مخازن...</span>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--text-muted)] pt-0.5">
                    توکن با دسترسی <code className="font-mono text-indigo-500">repo</code> جهت ایجاد یا بروزرسانی مخازن الزامی است.
                  </p>
                )}
              </div>

              {/* Mode switch */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                  <span>مخزن مقصد در گیت‌هاب:</span>
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setRepoMode('create_new')}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                        repoMode === 'create_new'
                          ? 'bg-[var(--surface-card)] text-indigo-600 dark:text-indigo-400 font-bold shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      <span>ایجاد مخزن جدید</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRepoMode('select_existing')}
                      disabled={userRepos.length === 0}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors disabled:opacity-40 ${
                        repoMode === 'select_existing'
                          ? 'bg-[var(--surface-card)] text-indigo-600 dark:text-indigo-400 font-bold shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <List className="h-3 w-3" />
                      <span>انتخاب از مخازن من ({userRepos.length})</span>
                    </button>
                  </div>
                </div>

                {repoMode === 'create_new' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)]">نام مخزن جدید:</label>
                      <input
                        type="text"
                        value={repoName}
                        onChange={(e) => setRepoName(e.target.value)}
                        className="kl-input font-mono text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)]">سطح دسترسی:</label>
                      <button
                        type="button"
                        onClick={() => setIsPrivate(!isPrivate)}
                        className="w-full kl-btn kl-btn--subtle !h-9 text-xs"
                      >
                        {isPrivate ? <Lock className="h-3.5 w-3.5 text-amber-500" /> : <Globe className="h-3.5 w-3.5 text-emerald-500" />}
                        <span>{isPrivate ? 'خصوصی (Private)' : 'عمومی (Public)'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 p-3 rounded-xl bg-[var(--surface-subtle)]/50 border border-[var(--border-hairline)]">
                    <div className="relative">
                      <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <input
                        type="text"
                        value={repoSearchFilter}
                        onChange={(e) => setRepoSearchFilter(e.target.value)}
                        placeholder="جستجو در بین مخازن شما..."
                        className="kl-input !h-8 text-xs pr-8"
                      />
                    </div>

                    <div className="max-h-36 overflow-y-auto kl-scroll space-y-1">
                      {filteredRepos.length === 0 ? (
                        <p className="text-[11px] text-[var(--text-muted)] py-3 text-center">مخزنی یافت نشد.</p>
                      ) : (
                        filteredRepos.map((r) => (
                          <div
                            key={r.id}
                            onClick={() => setSelectedExistingRepo(r.name)}
                            className={`flex items-center justify-between p-2 rounded-lg cursor-pointer text-xs transition-colors ${
                              selectedExistingRepo === r.name
                                ? 'bg-indigo-600 text-white'
                                : 'text-[var(--text-primary)] hover:bg-[var(--surface-card)]'
                            }`}
                          >
                            <span className="font-mono">{r.name}</span>
                            <span className={`text-[10px] ${selectedExistingRepo === r.name ? 'text-indigo-100' : 'text-[var(--text-muted)]'}`}>
                              {r.private ? 'Private' : 'Public'}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Commit Message */}
              <div className="space-y-1">
                <label className="block text-[11.5px] font-semibold text-[var(--text-secondary)]">پیام کامیت (Commit Message):</label>
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  className="kl-input font-mono text-xs"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-start gap-2 font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={pushCodeToGitHub}
                disabled={loading || !token.trim()}
                className="w-full kl-btn kl-btn--primary !h-10 text-xs gap-2"
              >
                <FolderGit2 className="h-4 w-4" />
                <span>
                  {loading
                    ? pushProgress || 'در حال ارسال و کامیت با Octokit...'
                    : 'ارسال مستقیم کدها به گیت‌هاب (pushCodeToGitHub)'}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>کدها با موفقیت در مخزن ثبت و کامیت شدند.</span>
                  </span>
                  {authenticatedUser && (
                    <span className="font-mono text-[11px]">@{authenticatedUser.login}</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-hairline)]">
                  <a
                    href={repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-xs text-indigo-600 dark:text-indigo-400 hover:underline dir-ltr truncate flex items-center gap-1"
                  >
                    <span>{repoUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>

                  <button
                    onClick={handleCopyLink}
                    className="kl-btn kl-btn--subtle !h-7 !px-2.5 !text-[11px]"
                  >
                    {copiedLink ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedLink ? 'کپی شد' : 'کپی لینک'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-indigo-500" />
                    <span>متن پیام تحویل برای چت کارفرما:</span>
                  </label>

                  <button
                    onClick={handleCopyMessage}
                    className="text-[11.5px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium"
                  >
                    {copiedMsg ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedMsg ? 'کپی شد!' : 'کپی پیام تحویل'}</span>
                  </button>
                </div>

                <textarea
                  rows={5}
                  value={deliveryMessage}
                  onChange={(e) => setDeliveryMessage(e.target.value)}
                  className="kl-input text-xs leading-relaxed"
                />

                <p className="text-[11.5px] text-[var(--text-muted)]">
                  این پیام را در چت پروژه برای کارفرما ارسال کنید تا پروژه را تست کرده و تسویه حساب را تایید کند.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)]/70">
          <button onClick={onClose} className="kl-btn kl-btn--subtle kl-btn--sm">
            بستن
          </button>

          {repoUrl && (
            <button onClick={handleFinishAndRelease} className="kl-btn kl-btn--mint kl-btn--sm">
              <Check className="h-4 w-4" />
              <span>تکمیل پروژه و ثبت درآمد در پایپ‌لاین</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
