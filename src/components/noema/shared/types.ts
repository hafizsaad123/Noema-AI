// Shared types for the NOEMA frontend.
export interface Citation {
  itemId: string
  title: string
  snippet: string
  contentType: string
  section?: string | null
}

export interface WorkspaceSummary {
  id: string
  name: string
  type: 'personal' | 'team'
  role: 'owner' | 'admin' | 'member'
  memberCount: number
}

export interface SessionData {
  authenticated: boolean
  user: {
    id: string
    email: string
    name: string | null
    avatarColor: string
    onboarded: boolean
    useCase: string | null
    preferences: {
      theme: string
      aiMemoryEnabled: boolean
      aiAccessMode: 'none' | 'permission' | 'full'
      notifyProcessing: boolean
      notifyAgents: boolean
      notifyTeam: boolean
      saveSearchHistory: boolean
    } | null
  }
  workspaces: WorkspaceSummary[]
  activeWorkspaceId: string
  badges: { unreadNotifications: number; activeTasks: number; processingItems: number; failedItems: number }
  emailConfigured: boolean
}

export interface KnowledgeListItem {
  id: string
  title: string
  contentType: string
  sourceType: string
  originalUrl: string | null
  fileName: string | null
  status: 'pending' | 'processing' | 'ready' | 'failed'
  progress: number
  summary: string | null
  topics: string[]
  tags: string[]
  processingError: string | null
  projectId: string | null
  project: { id: string; name: string; color: string } | null
  visibility: string
  createdAt: string
  updatedAt: string
}

export interface ProjectSummary {
  id: string
  name: string
  description: string | null
  color: string
  status: string
  createdAt: string
  updatedAt: string
  counts?: { knowledge: number; decisions: number; documents: number; conversations: number }
  knowledgeCount?: number
}

export interface ConversationSummary {
  id: string
  title: string
  projectId: string | null
  project: { id: string; name: string; color: string } | null
  createdAt: string
  updatedAt: string
}

export interface MessageActionData {
  status: 'proposed' | 'executed' | 'declined' | 'failed'
  intent: {
    intent: 'question' | 'note' | 'project' | 'document'
    note?: { title?: string; tags?: string[]; summary?: string; content?: string }
    project?: { name?: string; description?: string; color?: string }
    document?: { title?: string; docType?: string; content?: string }
  }
  result?: {
    id: string
    type: 'note' | 'project' | 'document'
    title: string
    url: string
    detail: string
    connections: { id: string; otherId: string; otherTitle: string; kind: string; reason: string | null }[]
  }
}

export interface MessageData {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  grounded: boolean
  feedback: 'helpful' | 'unhelpful' | null
  action: MessageActionData | null
  createdAt: string
}

export interface AgentStepData {
  id: string
  stepIndex: number
  name: string
  description: string | null
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'waiting_approval'
  toolName: string | null
  output: Record<string, unknown> | null
  startedAt: string | null
  completedAt: string | null
}

export interface AgentApprovalData {
  id: string
  action: string
  details: Record<string, unknown> | null
  status: 'pending' | 'approved' | 'declined'
  createdAt: string
  decidedAt: string | null
}

export interface AgentTaskData {
  id: string
  title: string
  request: string
  workflow: string
  status: 'queued' | 'running' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled'
  summary: string | null
  error: string | null
  projectId: string | null
  createdAt: string
  completedAt: string | null
  result: Record<string, unknown> | null
}

export interface DecisionData {
  id: string
  title: string
  context: string | null
  statement: string
  alternatives: string | null
  rationale: string | null
  evidence: { itemId?: string; title?: string; quote?: string }[]
  status: 'proposed' | 'accepted' | 'superseded' | 'reversed'
  projectId: string | null
  project: { id: string; name: string; color: string } | null
  reviewDate: string | null
  createdAt: string
}

export interface DocumentData {
  id: string
  title: string
  content?: string
  docType: string
  source?: string
  version?: number
  projectId: string | null
  project?: { id: string; name: string; color: string } | null
  updatedAt: string
  createdAt: string
}

export interface NotificationData {
  id: string
  type: string
  title: string
  body: string | null
  link: string | null
  read: boolean
  createdAt: string
}

export const CONTENT_TYPE_LABELS: Record<string, string> = {
  note: 'Note',
  url: 'Web page',
  file: 'File',
  image: 'Image',
  'agent-report': 'Agent report',
}

export const WORKFLOW_LABELS: Record<string, string> = {
  retrieval: 'Knowledge retrieval',
  research: 'Research',
  organization: 'Organization',
  document: 'Document creation',
  'project-intelligence': 'Project intelligence',
}

export interface SkillData {
  id: string
  name: string
  slug: string
  description: string
  instructions: string
  icon: string
  color: string
  isBuiltin: boolean
  enabled: boolean
  usageCount: number
  createdAt: string
}

export interface McpServerData {
  id: string
  name: string
  url: string
  description: string
  status: 'connected' | 'disconnected' | 'error'
  enabled: boolean
  lastCheckedAt: string | null
  lastError: string | null
  createdAt: string
}

export interface IntegrationData {
  id: string
  key: string
  name: string
  description: string
  category: string
  source: 'builtin' | 'custom'
  status: 'connected' | 'disconnected'
  enabled: boolean
  alwaysOn: boolean
  controlsPipeline: boolean
  capabilities: string[]
  usedBy: string[]
  url: string | null
  createdAt: string
}
