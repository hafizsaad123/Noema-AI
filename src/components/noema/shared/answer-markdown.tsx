// Markdown renderer for AI answers and documents, with clickable [n] citation chips.
'use client'

import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useRouter } from '@/app/router'
import type { Citation } from '@/components/noema/shared/types'

export function AnswerMarkdown({
  content,
  citations = [],
  className,
}: {
  content: string
  citations?: Citation[]
  className?: string
}) {
  const router = useRouter()

  const withCitations = ReactMarkdown
  void withCitations

  return (
    <div className={`noema-prose ${className ?? ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Intercept text to render [1] citation markers as chips.
          p: ({ children }) => <p>{renderWithCitations(children, citations, router.go)}</p>,
          li: ({ children }) => <li>{renderWithCitations(children, citations, router.go)}</li>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}

function renderWithCitations(
  children: React.ReactNode,
  citations: Citation[],
  go: (path: string) => void
): React.ReactNode {
  if (!citations.length || typeof children !== 'string') return children
  const parts = children.split(/(\[\d{1,2}\])/g)
  return parts.map((part, i) => {
    const m = part.match(/^\[(\d{1,2})\]$/)
    if (!m) return <span key={i}>{part}</span>
    const idx = parseInt(m[1], 10) - 1
    const citation = citations[idx]
    if (!citation) return <span key={i}>{part}</span>
    return (
      <button
        key={i}
        className="noema-cite"
        title={citation.title}
        aria-label={`Open source ${idx + 1}: ${citation.title}`}
        onClick={() => go(`/app/knowledge/${citation.itemId}`)}
      >
        {idx + 1}
      </button>
    )
  })
}
