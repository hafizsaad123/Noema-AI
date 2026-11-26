// Shared serializers for API responses.
import { safeJSON } from './retrieval'
import { BUILTIN_CONNECTORS } from './integrations'

export interface ItemRecord {
  id: string
  title: string
  contentType: string
  sourceType: string
  originalUrl: string | null
  fileName: string | null
  status: string
  progress: number
  summary: string | null
  topics: string | null
  tags: string | null
  processingError: string | null
  projectId: string | null
  project?: { id: string; name: string; color: string } | null
  visibility: string
  duplicateOfId?: string | null
  createdAt: Date
  updatedAt: Date
}

export function serializeItem(item: ItemRecord) {
  return {
    id: item.id,
    title: item.title,
    contentType: item.contentType,
    sourceType: item.sourceType,
    originalUrl: item.originalUrl,
    fileName: item.fileName,
    status: item.status,
    progress: item.progress,
    summary: item.summary,
    topics: safeJSON<string[]>(item.topics) ?? [],
    tags: safeJSON<string[]>(item.tags) ?? [],
    processingError: item.processingError,
    projectId: item.projectId,
    project: item.project ?? null,
    visibility: item.visibility,
    duplicateOfId: item.duplicateOfId ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }
}

export interface SkillRecord {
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
  createdAt: Date
  updatedAt: Date
}

export function serializeSkill(skill: SkillRecord) {
  return {
    id: skill.id,
    name: skill.name,
    slug: skill.slug,
    description: skill.description,
    instructions: skill.instructions,
    icon: skill.icon,
    color: skill.color,
    isBuiltin: skill.isBuiltin,
    enabled: skill.enabled,
    usageCount: skill.usageCount,
    createdAt: skill.createdAt,
    updatedAt: skill.updatedAt,
  }
}

export interface McpServerRecord {
  id: string
  name: string
  url: string
  description: string
  status: string
  enabled: boolean
  lastCheckedAt: Date | null
  lastError: string | null
  createdAt: Date
  updatedAt: Date
}

export function serializeMcpServer(server: McpServerRecord) {
  return {
    id: server.id,
    name: server.name,
    url: server.url,
    description: server.description,
    status: server.status,
    enabled: server.enabled,
    lastCheckedAt: server.lastCheckedAt,
    lastError: server.lastError,
    createdAt: server.createdAt,
    updatedAt: server.updatedAt,
  }
}

export interface IntegrationRecord {
  id: string
  key: string
  name: string
  description: string
  category: string
  status: string
  enabled: boolean
  source: string
  url: string | null
  createdAt: Date
  updatedAt: Date
}

export function serializeIntegration(row: IntegrationRecord) {
  const builtin = row.source === 'builtin' ? BUILTIN_CONNECTORS.find((c) => c.key === row.key) : undefined
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    category: row.category,
    source: row.source as 'builtin' | 'custom',
    status: (row.enabled ? 'connected' : 'disconnected') as 'connected' | 'disconnected',
    enabled: row.enabled,
    alwaysOn: Boolean(builtin?.alwaysOn),
    controlsPipeline: Boolean(builtin?.controlsPipeline),
    capabilities: builtin?.capabilities ?? ['Awareness context for Noema AI'],
    usedBy: builtin?.usedBy ?? ['Noema AI context'],
    url: row.url,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
