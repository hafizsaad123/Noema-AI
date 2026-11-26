// Hybrid search across the workspace knowledge base.
'use client'

import { useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api } from '@/lib/noema/client'
import { useQuery } from '@tanstack/react-query'
import { ContentTypeIcon, TYPE_LABELS } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Reveal, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import type { ProjectSummary } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { MessageSquareText, Search, SearchX, X } from 'lucide-react'

interface SearchResponse {
  results: {
    itemId: string
    title: string
    contentType: string
    status: string
    projectId: string | null
    snippet: string
    section: string | null
    score: number
    topics: string[]
  }[]
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const valid = terms.map((t) => t.trim()).filter(Boolean)
  let parts: string[] | null = null
  if (valid.length > 0) {
    try {
      parts = text.split(new RegExp(`(${valid.map(escapeRegExp).join('|')})`, 'gi'))
    } catch {
      parts = null
    }
  }
  if (!parts) return <>{text}</>
  const lower = new Set(valid.map((t) => t.toLowerCase()))
  return (
    <>
      {parts.map((part, i) =>
        part && lower.has(part.toLowerCase()) ? (
          <mark key={i} className="rounded-[4px] bg-brand/35 px-0.5 font-medium text-foreground">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  )
}

export function SearchView() {
  const router = useRouter()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const urlQ = router.query.get('q') ?? ''
  const [input, setInput] = useState(urlQ)
  const [q, setQ] = useState(urlQ)
  const [projectId, setProjectId] = useState('all')

  // Follow ?q= changes from navigation — adjust during render (no effect).
  const [syncedUrlQ, setSyncedUrlQ] = useState(urlQ)
  if (urlQ !== syncedUrlQ) {
    setSyncedUrlQ(urlQ)
    setInput(urlQ)
    setQ(urlQ)
  }

  const { data: projectsData } = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () =>
      api<{ projects: ProjectSummary[] }>(
        `/api/projects${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`
      ),
  })

  const trimmedQ = q.trim()
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['search', trimmedQ, projectId, workspaceId],
    queryFn: () => {
      const params = new URLSearchParams()
      params.set('q', trimmedQ)
      if (projectId !== 'all') params.set('projectId', projectId)
      if (workspaceId) params.set('workspaceId', workspaceId)
      return api<SearchResponse>(`/api/search?${params.toString()}`)
    },
    enabled: trimmedQ.length > 0,
  })

  const submit = () => {
    setQ(input)
  }

  const clearSearch = () => {
    setInput('')
    setQ('')
  }

  const terms = trimmedQ.split(/\s+/).filter(Boolean)
  const projectNameById = new Map((projectsData?.projects ?? []).map((p) => [p.id, p.name]))

  // Presentation-only grouping of the ranked results by content type.
  const groupedResults = new Map<string, SearchResponse['results']>()
  if (data) {
    for (const r of data.results) {
      const existing = groupedResults.get(r.contentType)
      if (existing) existing.push(r)
      else groupedResults.set(r.contentType, [r])
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        className="mb-0"
        eyebrow="Workspace"
        title="Search"
        description="Hybrid search — exact names and conceptual questions both work."
      />

      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="space-y-3"
      >
        <div className="noema-inset noema-field flex h-12 items-center gap-2.5 pl-4 pr-2">
          <Search
            className="h-5 w-5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search your knowledge…"
            aria-label="Search your knowledge"
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          />
          {input !== '' && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="noema-pop flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <Button type="submit" className="noema-press h-9 shrink-0">
            Search
          </Button>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger size="sm" className="w-[160px]" aria-label="Filter results by project">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              {(projectsData?.projects ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
            <span>Press</span>
            <kbd className="noema-kbd">⌘K</kbd>
            <span>anywhere to search</span>
          </p>
        </div>
      </form>

      {trimmedQ.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Type to search your knowledge base"
          description="Search titles, content and concepts — results are ranked by relevance to your query."
        />
      ) : isLoading ? (
        <LoadingRows rows={3} />
      ) : isError ? (
        <ErrorNote
          message={error instanceof Error ? error.message : 'Search failed'}
          onRetry={() => void refetch()}
        />
      ) : !data || data.results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No matching knowledge"
          description="Try different terms, or ask Noema AI instead."
          action={{
            label: 'Ask Noema AI instead',
            onClick: () => router.go(`/app/ask?q=${encodeURIComponent(trimmedQ)}`),
          }}
        />
      ) : (
        <div className={isFetching ? 'space-y-5 opacity-70 transition-opacity' : 'space-y-5 transition-opacity'}>
          <p className="noema-count text-xs text-muted-foreground">
            {data.results.length} {data.results.length === 1 ? 'result' : 'results'} for &ldquo;{trimmedQ}&rdquo;
          </p>
          <div className="space-y-7">
            {[...groupedResults.entries()].map(([type, results], groupIndex) => (
              <Reveal key={type} as="section" delay={groupIndex * 0.06}>
                <div className="mb-2.5 flex items-center gap-2">
                  <p className="noema-label">{TYPE_LABELS[type] ?? type}</p>
                  <span className="noema-chip noema-count">{results.length}</span>
                </div>
                <Stagger key={`${type}:${trimmedQ}`} className="space-y-2.5" gap={0.05}>
                  {results.map((r) => {
                    const projectName = r.projectId ? projectNameById.get(r.projectId) : undefined
                    return (
                      <StaggerItem key={r.itemId}>
                        <a
                          href={`#/app/knowledge/${r.itemId}`}
                          className="group flex items-start gap-3.5 rounded-xl border border-border bg-card p-4 noema-shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-deep/35 hover:bg-brand-soft/40 hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
                        >
                          <span
                            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                            aria-hidden="true"
                          >
                            <ContentTypeIcon type={r.contentType} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium leading-snug transition-colors duration-150 group-hover:text-brand-text">
                              {r.title}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="noema-chip">{TYPE_LABELS[r.contentType] ?? r.contentType}</span>
                              {projectName && <span className="noema-chip">{projectName}</span>}
                              {r.section && <span className="truncate">{r.section}</span>}
                            </div>
                            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                              <Highlight text={r.snippet} terms={terms} />
                            </p>
                            {r.topics.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                {r.topics.slice(0, 6).map((t) => (
                                  <span key={t} className="noema-chip">
                                    {t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </a>
                      </StaggerItem>
                    )
                  })}
                </Stagger>
              </Reveal>
            ))}
          </div>
          <div className="pt-1 text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.go(`/app/ask?q=${encodeURIComponent(trimmedQ)}`)}
            >
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              Didn&apos;t find it? Ask Noema AI
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
