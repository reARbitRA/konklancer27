export type PlatformKey = 'all' | 'ponisha' | 'karlancer' | 'parskoders' | 'global';

export type CategoryKey = 'all' | (string & {});

export type PriorityLevel = 'High' | 'Medium' | 'Low';

export type JobCategoryTag = string;

export type RelevanceTier = 'prime' | 'digital' | 'junk';

export type LLMProviderId = 'arena' | 'openrouter' | 'gemini' | 'groq' | 'openai' | 'ollama' | 'custom';

export type DeliverableBlueprintMode =
  | 'auto'
  | 'deep_technical_spec'
  | 'software_mvp'
  | 'ai_workflow_automation'
  | 'data_excel_financial'
  | 'feasibility_strategy_seo'
  | 'bilingual_editorial_ux';

export interface FreelanceJob {
  id: string;
  platform: string;
  platformKey: 'ponisha' | 'karlancer' | 'parskoders' | 'global';
  title: string;
  clientName: string;
  clientRating: number;
  clientReviews: number;
  budget: number;
  budgetFormatted: string;
  deadline: string;
  postedTime: string;
  category: string;
  categoryKey: CategoryKey;
  tags: string[];
  description: string;
  proposalsCount: number;
  avgBid: number;
  status: 'new' | 'bidded' | 'in_progress' | 'ready' | 'completed';
  priority?: PriorityLevel;
  categorizedTag?: JobCategoryTag;
  completedAt?: string;
  /** زمان ثبت پیشنهاد (برای یادآور ۴ ساعته — SPEC-002) */
  bidAt?: string;
  /** زمان ثبت نتیجه‌ی پیشنهاد (won/lost/no_reply) */
  outcomeAt?: string;
  /** شناسه‌ی پیشنهاد در جدول bids سرور (SPEC-005) */
  bidId?: string;
  url?: string;
  source?: string;
  score?: number;
  scoreReasons?: string[];
  scrapedAt?: string;
  isManual?: boolean;
  pinned?: boolean;
  relevanceTier?: RelevanceTier;
  relevanceScore?: number;
  relevanceReason?: string;
  aiAnalysis?: AIAnalysis;
  proposal?: string;
  proposedPrice?: number;
  generatedFiles?: Record<string, string>;
  solutionCode?: Record<string, string>;
  executiveSummary?: string;
  blueprintMode?: DeliverableBlueprintMode;
  architecturePlan?: ArchitecturePlan;
  architecturePlanStatus?: ArchitecturePlanStatus;
  repoUrl?: string;
}

export type ArchitecturePlanStatus = 'draft' | 'needs-answers' | 'ready-for-review' | 'approved';

export interface ArchitecturePlanUser {
  role: string;
  description: string;
}

export interface ArchitectureRequirement {
  id: string;
  text: string;
  priority: 'must' | 'should' | 'could';
  acceptance: string[];
}

export interface ArchitectureNonFunctionalRequirement {
  id: string;
  category: string;
  text: string;
  source: 'stated' | 'assumption';
}

export interface ArchitectureConstraints {
  platform: string[];
  budget: string;
  schedule: string;
  deployment: string[];
  other: string[];
}

export interface ArchitectureDataEntity {
  name: string;
  fields: string[];
  sensitivity: 'public' | 'internal' | 'sensitive' | 'unknown';
}

export interface ArchitectureRolePermission {
  role: string;
  permissions: string[];
}

export interface ArchitectureDataAndSecurity {
  entities: ArchitectureDataEntity[];
  rolesAndPermissions: ArchitectureRolePermission[];
  securityNotes: string[];
}

export interface ArchitectureAssumption {
  id: string;
  text: string;
  impact: string;
}

export interface ArchitectureQuestion {
  id: string;
  question: string;
  whyItMatters: string;
  answer?: string;
}

export interface ArchitectureTechChoice {
  layer: string;
  choice: string;
  purpose: string;
  rationale: string;
  alternatives: string[];
  tradeoffs: string;
  versionConfidence: string;
}

export interface ArchitectureOptionEvaluation {
  fit: string;
  implementationEffort: string;
  maintainability: string;
  operationalBurden: string;
  security: string;
  cost: string;
  migrationRisk: string;
}

export interface ArchitectureOption {
  id: string;
  title: string;
  summary: string;
  evaluation: ArchitectureOptionEvaluation;
  pros: string[];
  cons: string[];
  techStack: ArchitectureTechChoice[];
}

export interface ArchitectureModuleBoundary {
  name: string;
  responsibility: string;
  dependsOn: string[];
}

export interface ArchitectureKeyInterface {
  name: string;
  kind: 'api' | 'type' | 'event' | 'cli' | 'ui' | 'other';
  contract: string;
}

export interface ArchitectureDesignDetails {
  moduleBoundaries: ArchitectureModuleBoundary[];
  keyInterfaces: ArchitectureKeyInterface[];
  deploymentApproach: string;
  testingStrategy: string;
}

export interface ArchitectureDecision {
  id: string;
  decision: string;
  rationale: string;
  alternatives: string[];
  consequences: string[];
}

export interface ArchitectureRisk {
  id: string;
  risk: string;
  severity: 'low' | 'medium' | 'high';
  mitigation: string;
}

export interface ArchitectureRoadmapStage {
  id: string;
  goal: string;
  deliverables: string[];
  dependencies: string[];
  acceptanceChecks: string[];
}

export interface ArchitecturePlan {
  schemaVersion: number;
  status: ArchitecturePlanStatus;
  isTrivialProject: boolean;
  projectGoal: string;
  projectUnderstanding: string;
  users: ArchitecturePlanUser[];
  userJourneys: string[];
  functionalRequirements: ArchitectureRequirement[];
  nonGoals: string[];
  constraints: ArchitectureConstraints;
  dataAndSecurity: ArchitectureDataAndSecurity;
  nonFunctionalRequirements: ArchitectureNonFunctionalRequirement[];
  assumptions: ArchitectureAssumption[];
  openQuestions: ArchitectureQuestion[];
  options: ArchitectureOption[];
  recommendedOptionId: string;
  recommendationRationale: string;
  tradeOffsSummary: string;
  architectureDesign: ArchitectureDesignDetails;
  decisions: ArchitectureDecision[];
  risks: ArchitectureRisk[];
  roadmap: ArchitectureRoadmapStage[];
  ownerNotes?: string;
  editedByOwner?: boolean;
  modelUsed?: string;
  providerUsed?: string;
  generatedAt: string;
  approvedAt?: string;
}

export interface AIAnalysisRiskItem {
  risk: string;
  mitigation: string;
}

export interface AIAnalysisPricingStrategy {
  competitiveBid: number;
  anchorBid: number;
  fastTrackBid: number;
  reasoning: string;
}

export interface AIAnalysis {
  automatabilityScore: number;
  recommendedBid: number;
  recommendedBidFormatted: string;
  suggestedDuration: string;
  technicalStack: string[];
  feasibilityReason: string;
  riskLevel: 'low' | 'medium' | 'high';
  winProbability: string;
  suggestedKicker: string;
  recommendedArchitecture?: string;
  hiddenRisks?: AIAnalysisRiskItem[];
  deliverablesChecklist?: string[];
  clientQuestions?: string[];
  pricingStrategy?: AIAnalysisPricingStrategy;
}

export interface ProposalResult {
  proposal: string;
  proposedPrice: number;
  proposedPriceFormatted: string;
  deliveryTime: string;
  hookSentence?: string;
  followUpMessage?: string;
  whyThisWins?: string;
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  type: 'scan' | 'bid' | 'code' | 'github' | 'payment';
  message: string;
  meta?: string;
}

export interface ScannedModelItem {
  id: string;
  name: string;
  isFree: boolean;
  contextLength?: number;
  description?: string;
}

export interface CustomLLMConfig {
  enabled: boolean;
  provider: LLMProviderId;
  endpoint: string;
  apiKey: string;
  selectedModel: string;
  availableModels?: ScannedModelItem[];
  lastPingMs?: number;
}

export interface SavedApiKeyProfile {
  id: string;
  label: string;
  provider: LLMProviderId;
  endpoint: string;
  apiKey: string;
  selectedModel: string;
  availableModels?: ScannedModelItem[];
  lastPingMs?: number;
  lastError?: string;
  enabled: boolean;
}

export interface UserSettings {
  githubToken: string;
  githubUseSSH?: boolean;
  githubSSHKey?: string;
  defaultDiscountRate: number;
  autoBidThreshold: number;
  cyborgMode: boolean;
  preferredTone: 'friendly_expert' | 'direct_urgent' | 'technical_detailed';
  dailyEarningsGoal: number;
  customLLM?: CustomLLMConfig;
  apiKeyProfiles?: SavedApiKeyProfile[];
  activeProfileId?: string;
  autoFailoverKeys?: boolean;
  /** یادآور مرورگر برای پیشنهادهای بی‌نتیجه (SPEC-002) */
  notificationsEnabled?: boolean;
  /** توکن اختیاری API سرور (SPEC-003 R5) — در صورت تنظیم KONKLANCER_API_TOKEN */
  apiToken?: string;
}
