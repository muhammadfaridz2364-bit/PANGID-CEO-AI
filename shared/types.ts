import type { AgentId, RoomId } from './agents';

export type { AgentId, RoomId };

export type BuiltinProviderId = 'gemini' | 'openai' | 'openrouter' | 'groq';
/** Provider bawaan atau provider kustom OpenAI-compatible yang ditambahkan pengguna. */
export type ProviderId = string;

export type TaskStatus = 'pending' | 'working' | 'reviewing' | 'completed' | 'failed';
export type Priority = 'low' | 'normal' | 'high' | 'critical';
export type JobKind = 'command' | 'meeting' | 'direct';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface Task {
  id: string;
  title: string;
  description: string;
  agentId: AgentId;
  priority: Priority;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  result: string | null;
  logs: { at: string; text: string }[];
  source: string;
  jobId: string | null;
}

export interface Activity {
  id: number;
  actor: string;
  action: string;
  detail: string;
  kind: 'command' | 'plan' | 'task' | 'agent' | 'system' | 'meeting' | 'error';
  at: string;
}

export interface JobStep {
  agentId: AgentId;
  title: string;
  status: TaskStatus | 'skipped';
  taskId?: string;
}

export interface Job {
  id: string;
  kind: JobKind;
  status: JobStatus;
  command: string;
  summary: string;
  steps: JobStep[];
  output: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Notification {
  id: number;
  title: string;
  body: string;
  kind: 'success' | 'error' | 'info';
  read: boolean;
  at: string;
}

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  kind: 'gemini' | 'openai';
  builtin: boolean;
  hasKey: boolean;
  keyMask: string;
  model: string;
  /** Katalog bawaan yang dikurasi (chip gratis); kosong untuk provider kustom. */
  catalog: string[];
  /** Katalog + model hasil deteksi + model yang ditambahkan manual. */
  models: string[];
  baseUrl: string;
  /** `busy` = API key accepted but the provider/model is temporarily overloaded. */
  status: 'connected' | 'disconnected' | 'testing' | 'failed' | 'busy';
  lastTested: string | null;
  lastError: string | null;
  tokensIn: number;
  tokensOut: number;
  isActive: boolean;
  envKey: boolean;
}

export interface AgentRuntime {
  id: AgentId;
  name: string;
  role: string;
  shortRole: string;
  room: RoomId;
  color: string;
  tagline: string;
  expertise: string[];
  bio: string;
  persona: string;
  howToBrief: string;
  activity: string;
  status: 'idle' | 'working' | 'thinking' | 'reviewing' | 'talking' | 'resting' | 'completed' | 'failed';
  message: string;
  currentTaskId: string | null;
  currentTaskTitle: string | null;
  progress: number;
  completed: number;
  failed: number;
  provider: ProviderId | null;
  model: string | null;
  aiReady: boolean;
}

export interface AgentConfig {
  agentId: AgentId;
  provider: ProviderId | null;
  model: string;
  temperature: number;
}

export interface CameraPrefs {
  rotation: number;
  zoom: number;
  follow: boolean;
  targetX: number;
  targetY: number;
}

export interface Settings {
  activeProvider: ProviderId;
  activeModel: string;
  simulationSpeed: 1 | 2 | 4;
  paused: boolean;
  audio: boolean;
  sfx: boolean;
  showLabels: boolean;
  scanlines: boolean;
  theme: 'dark' | 'midnight';
  camera: CameraPrefs;
  ceoPos: { x: number; y: number } | null;
  quality: 'auto' | 'high' | 'low';
  ceoOutfit: 'polo' | 'hoodie';
  ceoBio: string;
}

export interface Stats {
  totalAgents: number;
  activeAgents: number;
  workingAgents: number;
  idleAgents: number;
  completedTasks: number;
  failedTasks: number;
  pendingTasks: number;
  totalTasks: number;
  productivity: number;
  tokensIn: number;
  tokensOut: number;
  archiveCount: number;
}

export interface MeetingResponse {
  agentId: AgentId;
  name: string;
  content: string;
}

export interface Meeting {
  id: string;
  topic: string;
  participants: AgentId[];
  responses: MeetingResponse[];
  notes: string | null;
  status: 'running' | 'completed' | 'failed';
  createdAt: string;
}

export interface ArchiveEntry {
  id: string;
  taskId: string | null;
  agentId: AgentId | 'nova' | 'system';
  title: string;
  kind: string;
  content: string;
  createdAt: string;
}

export interface OfficeState {
  company: { name: string; office: string; ceo: string; ceoTitle: string; concept: string };
  agents: AgentRuntime[];
  stats: Stats;
  tasks: Task[];
  activity: Activity[];
  jobs: Job[];
  notifications: Notification[];
  providers: ProviderStatus[];
  agentConfigs: AgentConfig[];
  settings: Settings;
  meetings: Meeting[];
  time: string;
}
