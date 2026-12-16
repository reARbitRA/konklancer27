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
  GitBranch,
  RefreshCw,
  Search,
  Plus,
  List
} from 'lucide-react';
import { FreelanceJob } from '../types';
import { safeCopyText } from '../utils/safeClipboard';

/** fallback نچسباندن کلیپ‌بورد در Internet/file:// / Android WebView */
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
    // clipboard blocked; user can still type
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
  
  // New repo options
  const [repoName, setRepoName] = useState<string>(
    job
      ? `delivery-${job.platformKey}-${job.id.replace(/[^a-zA-Z0-9-]/g, '')}`
      : `delivery-task-${Date.now()}`
  );
  const [isPrivate, setIsPrivate] = useState<boolean>(true); // SPEC-003 R1: private by default
  const [commitMessage, setCommitMessage] = useState<string>('Production delivery: source code and documentation');

  // Existing repos list from Octokit
  const [userRepos, setUserRepos] = useState<UserRepoItem[]>([]);
  const [selectedExistingRepo, setSelectedExistingRepo] = useState<string>('');
  const [repoSearchFilter, setRepoSearchFilter] = useState<string>('');
  const [loadingRepos, setLoadingRepos] = useState<boolean>(false);

  // Authenticated user state
  const [verifyingToken, setVerifyingToken] = useState<boolean>(false);
  const [authenticatedUser, setAuthenticatedUser] = useState<{
    login: string;
    avatar_url: string;
    name: string | null;
  } | null>(null);

  // Push state
  const [loading, setLoading] = useState<boolean>(false);
  const [pushProgress, setPushProgress] = useState<string>('');
  const [repoUrl, setRepoUrl] = useState<string | null>(job?.repoUrl || null);
  const [deliveryMessage, setDeliveryMessage] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedMsg, setCopiedMsg] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Verify and fetch user's repositories using Octokit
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
      // 1. Initialize real Octokit instance
      const octokit = new Octokit({ auth: tokenToUse });

      // 2. Authenticate user
      const { data: user } = await octokit.rest.users.getAuthenticated();
      setAuthenticatedUser({
        login: user.login,
        avatar_url: user.avatar_url,
        name: user.name || null,
      });

      // 3. Fetch user's repository list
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

  // Safe UTF-8 to Base64 encoder for multi-byte code/comments (Persian support)
  const encodeBase64Utf8 = (str: string): string => {
    const utf8Bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binary += String.fromCharCode(utf8Bytes[i]);
    }
    return btoa(binary);
  };

  /**
   * pushCodeToGitHub:
   * Commits the files generated in gitHubPushState to the user-specified repository
   * using octokit.rest.repos.createOrUpdateFileContents
   */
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
      // Initialize Octokit with user token
      const octokit = new Octokit({ auth: activeToken });

      // Fetch or verify authenticated user identity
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
          // If already exists, use existing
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
        // Use user-specified existing repository
        const { data: existingRepo } = await octokit.rest.repos.get({
          owner,
          repo: targetRepoName,
        });
        targetRepoHtmlUrl = existingRepo.html_url;
      }

      // Commit each file from files payload using octokit.rest.repos.createOrUpdateFileContents
      const fileEntries = Object.entries(files);
      let fileCounter = 0;

      for (const [filePath, fileContent] of fileEntries) {
        fileCounter++;
        setPushProgress(`در حال ثبت فایل ${filePath} (${fileCounter}/${fileEntries.length})...`);

        // Check if file already exists in repository to fetch its SHA for update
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
          // File does not exist yet; new file creation
        }

        const base64Content = encodeBase64Utf8(fileContent);

        // Commit/Update file contents using Octokit
        await octokit.rest.repos.createOrUpdateFileContents({
          owner,
          repo: targetRepoName,
          path: filePath,
          message: `${commitMessage}: ${filePath}`,
          content: base64Content,
          sha: existingSha,
        });
      }

      // Successful push
      const finalUrl = targetRepoHtmlUrl || `https://github.com/${owner}/${targetRepoName}`;
      setRepoUrl(finalUrl);
      setDeliveryMessage(
        `سلام کارفرمای محترم،\n` +
        `پروژه شما با موفقیت تکمیل شد و تست‌های کارکرد آن انجام گرفت.\n` +
        `سورس کد کامل، پیش‌نیازها و راهنمای نصب و اجرای فارسی در این مخزن رسمی گیت‌هاب قرار گرفت:\n` +
        `${finalUrl}\n\n` +
        `لطفاً بررسی بفرمایید و تایید آزادسازی مرحله پرداخت را ثبت فرمایید. در صورت نیاز به هرگونه راهنمایی در خدمتتان هستم.`
      );
      setPushProgress('');
    } catch (err: any) {
      console.error('pushCodeToGitHub failed:', err);
      let errMsg = err.message || 'خطا در ارتباط با گیت‌هاب رخ داد.';
      if (err.status === 401) {
        errMsg = 'خطای احراز هویت گیت‌هاب (401 Bad credentials): توکن منقضی شده یا فاقد دسترسی repo است.';
      } else if (err.status === 422) {
        errMsg = `خطای ۴۲۲ گیت‌هاب: نام مخزن '${targetRepoName}' نامعتبر است یا با قوانین گیت‌هاب همخوانی ندارد.`;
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
    <div className="fixed inset-0 z-[70] flex items-start sm:items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-label="انتشار در گیت‌هاب">
      <div className="w-full max-w-3xl bg-white border-[3px] border-[#0a0a0a] shadow-[8px_8px_0px_0px_#000] overflow-hidden my-4 sm:my-8 flex flex-col max-h-[calc(100vh-2rem)]">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b-[3px] border-[#0a0a0a] bg-[#0a0a0a] text-[#FFFBF0]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 shrink-0 flex items-center justify-center bg-[#00E599] border-[2px] border-[#0a0a0a] text-[#0a0a0a]">
              <FolderGit2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-[13px] font-black tracking-wide uppercase leading-5">انتشار مستقیم در گیت‌هاب</h2>
              <p className="text-[11px] font-mono opacity-70 truncate">پروژه: {job.title.slice(0, 45)}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 shrink-0 bg-white text-[#0a0a0a] border-[2px] border-[#0a0a0a] flex items-center justify-center hover:bg-[#FFDE03] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto brutal-scroll flex-1">
          {/* Job summary badge */}
          <div className="flex items-center justify-between p-3.5 bg-[#FFFBF0] border-[2px] border-[#0a0a0a]  text-xs">
            <div className="space-y-0.5">
              <span className="font-semibold text-[#0a0a0a] block">{job.title}</span>
              <span className="text-[11px] text-[#4a4a4a]">کارفرما: {job.clientName} ({job.platform})</span>
            </div>
            <div className="text-left font-mono">
              <span className="text-[#00875A] font-bold block tabular-nums">{job.budgetFormatted}</span>
              <span className="text-[10px] text-[#6b6b6b]">{Object.keys(files).length} فایل آماده ارسال</span>
            </div>
          </div>

          {!repoUrl ? (
            /* Octokit Form */
            <div className="space-y-4">
              {/* GitHub Token Field */}
              <div className="space-y-1.5 p-3.5 bg-[#FFFBF0] border-[2px] border-[#0a0a0a] ">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#1a1a1a] flex items-center gap-1.5">
                    <Key className="h-3.5 w-3.5 text-[#00875A]" />
                    <span>توکن گیت‌هاب (GitHub Personal Access Token):</span>
                  </label>
                  <a
                    href="https://github.com/settings/tokens/new?scopes=repo&description=FreelanceFlow-AI"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-[#00875A] hover:underline flex items-center gap-1"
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
                    className="w-full bg-white border-[2px] border-[#0a0a0a]  px-3 py-2 pr-24 text-xs font-mono text-[#00875A] dir-ltr text-left focus:outline-none focus:border-[#0066FF]"
                  />
                  <button
                    type="button"
                    onClick={(e) =>
                      pasteFromClipboard(
                        (e.currentTarget.previousElementSibling as HTMLInputElement) ||
                          (document.activeElement as HTMLInputElement),
                      )
                    }
                    className="absolute right-1.5 top-1.5 px-2 py-1 text-[10px] font-bold text-[#00875A] bg-white hover:bg-[#FFDE03] border-[2px] border-[#0a0a0a] "
                  >
                    پِست
                  </button>
                </div>

                {/* Verified user badge or loading status */}
                {authenticatedUser ? (
                  <div className="flex items-center justify-between pt-1.5 text-xs text-[#00875A]">
                    <div className="flex items-center gap-2">
                      <img
                        src={authenticatedUser.avatar_url}
                        alt={authenticatedUser.login}
                        className="h-5 w-5 rounded-full border-[2px] border-[#0a0a0a]"
                      />
                      <span>
                        متصل به اکانت: <strong>@{authenticatedUser.login}</strong>
                        {authenticatedUser.name ? ` (${authenticatedUser.name})` : ''}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => initializeOctokitAndFetchRepos(token.trim())}
                      className="text-[10px] text-[#4a4a4a] hover:text-[#0a0a0a] flex items-center gap-1"
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingRepos ? 'animate-spin' : ''}`} />
                      <span>بروزرسانی مخازن</span>
                    </button>
                  </div>
                ) : verifyingToken ? (
                  <div className="text-[11px] text-[#4a4a4a] flex items-center gap-1.5 pt-1">
                    <div className="h-3 w-3 border-2 border-[2px] border-[#0a0a0a] border-t-transparent rounded-full animate-spin"></div>
                    <span>در حال اعتبارسنجی با Octokit و دریافت لیست مخازن...</span>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#4a4a4a] pt-1">
                    توکن با دسترسی <code className="text-[#00875A] font-mono">repo</code> جهت ایجاد یا بروزرسانی مخازن الزامی است.
                  </p>
                )}
              </div>

              {/* Repository Target Mode (Create New vs Select Existing) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#333333] font-semibold">
                  <span>مخزن مقصد در گیت‌هاب:</span>
                  <div className="flex items-center gap-1 p-0.5 bg-[#FFFBF0] border-[2px] border-[#0a0a0a]  text-[11px]">
                    <button
                      type="button"
                      onClick={() => setRepoMode('create_new')}
                      className={`flex items-center gap-1 px-2.5 py-1  transition-colors ${
                        repoMode === 'create_new'
                          ? 'bg-white text-[#00875A] font-bold'
                          : 'text-[#4a4a4a] hover:text-[#0a0a0a]'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      <span>ایجاد مخزن جدید</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRepoMode('select_existing')}
                      disabled={userRepos.length === 0}
                      className={`flex items-center gap-1 px-2.5 py-1  transition-colors disabled:opacity-40 ${
                        repoMode === 'select_existing'
                          ? 'bg-white text-[#00875A] font-bold'
                          : 'text-[#4a4a4a] hover:text-[#0a0a0a]'
                      }`}
                    >
                      <List className="h-3 w-3" />
                      <span>انتخاب از مخازن من ({userRepos.length})</span>
                    </button>
                  </div>
                </div>

                {repoMode === 'create_new' ? (
                  /* Create New Repo Inputs */
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-xs text-[#4a4a4a]">نام مخزن جدید:</label>
                      <input
                        type="text"
                        value={repoName}
                        onChange={(e) => setRepoName(e.target.value)}
                        className="w-full bg-[#FFFBF0] border-[2px] border-[#0a0a0a]  px-3 py-2 text-xs font-mono text-[#00875A] dir-ltr text-left focus:outline-none focus:border-[#0066FF]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs text-[#4a4a4a]">سطح دسترسی:</label>
                      <button
                        type="button"
                        onClick={() => setIsPrivate(!isPrivate)}
                        className={`w-full py-2 px-3 border  text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                          isPrivate
                            ? 'bg-[#FFFBF0] border-[2px] border-[#0a0a0a] text-[#7a5c00]'
                            : 'bg-[#FFFBF0] border-[2px] border-[#0a0a0a] text-[#333333]'
                        }`}
                      >
                        {isPrivate ? <Lock className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
                        <span>{isPrivate ? 'خصوصی (Private)' : 'عمومی (Public)'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Select Existing Repo from fetched list */
                  <div className="space-y-2 p-3 bg-[#FFFBF0] border-[2px] border-[#0a0a0a] ">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#6b6b6b]" />
                        <input
                          type="text"
                          value={repoSearchFilter}
                          onChange={(e) => setRepoSearchFilter(e.target.value)}
                          placeholder="جستجو در بین مخازن شما..."
                          className="w-full bg-white border-[2px] border-[#0a0a0a]  pr-8 pl-3 py-1.5 text-xs text-[#1a1a1a] focus:outline-none focus:border-[#0066FF]"
                        />
                      </div>
                    </div>

                    <div className="max-h-36 overflow-y-auto space-y-1 divide-y divide-[#0a0a0a]">
                      {filteredRepos.length === 0 ? (
                        <p className="text-[11px] text-[#6b6b6b] py-3 text-center">مخزنی یافت نشد.</p>
                      ) : (
                        filteredRepos.map((r) => (
                          <div
                            key={r.id}
                            onClick={() => setSelectedExistingRepo(r.name)}
                            className={`flex items-center justify-between p-2  cursor-pointer text-xs transition-colors ${
                              selectedExistingRepo === r.name
                                ? 'bg-[#00E599]/25 text-[#00875A] border-[2px] border-[#0a0a0a]'
                                : 'text-[#333333] hover:bg-white'
                            }`}
                          >
                            <span className="font-mono">{r.name}</span>
                            <span className="text-[10px] text-[#6b6b6b]">{r.private ? 'Private' : 'Public'}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Commit Message */}
              <div className="space-y-1">
                <label className="block text-xs text-[#333333]">پیام کامیت (Commit Message):</label>
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  className="w-full bg-[#FFFBF0] border-[2px] border-[#0a0a0a]  px-3 py-2 text-xs font-mono text-[#333333] dir-ltr text-left focus:outline-none focus:border-[#0066FF]"
                />
              </div>

              {/* Error Box */}
              {error && (
                <div className="p-3 bg-[#FF3B30]/15 border-[2px] border-[#0a0a0a]  text-xs text-[#C1121F] flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-[#C1121F] shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {/* Action Button: calls pushCodeToGitHub */}
              <button
                type="button"
                onClick={pushCodeToGitHub}
                disabled={loading || !token.trim()}
                className="w-full py-2.5 bg-[#00E599] hover:bg-[#3DFFC0] text-[#0a0a0a] font-bold  text-xs shadow-[3px_3px_0px_0px_#000] transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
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
            /* Post-Push Success and Delivery Message */
            <div className="space-y-5 animate-brutal-in">
              <div className="p-4 bg-[#00E599]/25 border-[2px] border-[#0a0a0a]  space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[#00875A]">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>کدها با موفقیت توسط Octokit در مخزن ثبت و کامیت شدند!</span>
                  </span>
                  {authenticatedUser && (
                    <span className="font-mono text-[11px] text-[#00875A]">@{authenticatedUser.login}</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 p-2 bg-[#FFFBF0] border-[2px] border-[#0a0a0a] ">
                  <a
                    href={repoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-xs text-[#0066FF] hover:underline dir-ltr truncate flex items-center gap-1"
                  >
                    <span>{repoUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>

                  <button
                    onClick={handleCopyLink}
                    className="flex items-center gap-1 px-3 py-1 bg-[#FFFBF0] hover:bg-white text-[#1a1a1a]  text-[11px] shrink-0"
                  >
                    {copiedLink ? <Check className="h-3 w-3 text-[#00875A]" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedLink ? 'کپی شد' : 'کپی لینک'}</span>
                  </button>
                </div>
              </div>

              {/* Delivery Message to Employer */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[#333333] font-semibold flex items-center gap-1.5">
                    <MessageSquare className="h-3.5 w-3.5 text-[#00875A]" />
                    <span>متن پیام تحویل برای چت کارفرما (در پونیشا / کارلانسر / پارسکدرز):</span>
                  </label>

                  <button
                    onClick={handleCopyMessage}
                    className="text-[11px] text-[#00875A] hover:underline flex items-center gap-1"
                  >
                    {copiedMsg ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedMsg ? 'کپی شد!' : 'کپی پیام تحویل'}</span>
                  </button>
                </div>

                <textarea
                  rows={6}
                  value={deliveryMessage}
                  onChange={(e) => setDeliveryMessage(e.target.value)}
                  className="w-full bg-[#FFFBF0] border-[2px] border-[#0a0a0a]  p-3.5 text-xs text-[#1a1a1a] leading-relaxed focus:outline-none focus:border-[#0066FF] font-sans"
                />

                <p className="text-[11px] text-[#4a4a4a]">
                  💡 این پیام را در چت پروژه برای کارفرما ارسال کنید تا پروژه را تست کرده و تسویه حساب را تایید کند.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t-[3px] border-[#0a0a0a] bg-[#FFFBF0]">
          <button
            onClick={onClose}
            className="brutal-btn brutal-btn--sm"
          >
            بستن
          </button>

          {repoUrl && (
            <button
              onClick={handleFinishAndRelease}
              className="flex items-center gap-1.5 px-5 py-2 bg-[#00E599] hover:bg-[#3DFFC0] text-[#0a0a0a] font-bold  text-xs shadow-[3px_3px_0px_0px_#000] transition-all active:scale-95"
            >
              <Check className="h-4 w-4" />
              <span>تکمیل پروژه و ثبت درآمد در پایپ‌لاین</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
