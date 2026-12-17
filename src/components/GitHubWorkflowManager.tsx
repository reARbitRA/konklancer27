import React, { useState } from 'react';
import { Octokit } from 'octokit';
import { GitBranch, Loader2, AlertCircle } from 'lucide-react';
import { FreelanceJob } from '../types';

interface GitHubWorkflowManagerProps {
  job: FreelanceJob;
  githubToken: string;
  githubUseSSH?: boolean;
  githubSSHKey?: string;
  onRepoCreated: (repoUrl: string) => void;
  autoStart?: boolean;
}

export const GitHubWorkflowManager: React.FC<GitHubWorkflowManagerProps> = ({
  job,
  githubToken,
  githubUseSSH = false,
  onRepoCreated,
  autoStart = false,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initWorkflow = async () => {
    if (!githubUseSSH && !githubToken) {
      setError('توکن یا کلید SSH گیت‌هاب تنظیم نشده است.');
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const repoName = `auto-${job.platformKey}-${job.id}`;
      let repoUrl = '';

      const octokit = new Octokit({ auth: githubToken });
      const { data: repo } = await octokit.rest.repos.createForAuthenticatedUser({
        name: repoName,
        private: true,
        auto_init: true,
      });
      repoUrl = repo.html_url;
      
      onRepoCreated(repoUrl);
    } catch (err: any) {
      setError(err.message || 'خطا در راه‌اندازی ورک‌فلو');
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    if (autoStart && !loading && !error) {
      initWorkflow();
    }
  }, [autoStart]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] space-y-3">
      <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
        <GitBranch className="h-4 w-4 text-indigo-500" />
        مدیریت گردش‌کار گیت‌هاب
      </h3>
      {error && (
        <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1 font-medium">
          <AlertCircle className="h-3.5 w-3.5" /> {error}
        </p>
      )}
      <button
        onClick={initWorkflow}
        disabled={loading}
        className="w-full kl-btn kl-btn--primary"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'شروع خودکار مخزن گیت‌هاب'}
      </button>
    </div>
  );
};
