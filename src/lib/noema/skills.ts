// NOEMA skills — starter presets and slug helpers.
// Skills are reusable instruction presets that tune the assistant's behavior;
// when active, their instructions are injected into the Ask synthesis prompts.
import { db } from '@/lib/db'

/** Starter skills seeded into a workspace the first time skills are listed. */
export const STARTER_SKILLS = [
  {
    name: 'Research Analyst',
    slug: 'research-analyst',
    icon: 'search',
    color: 'blue',
    description: 'Deep, structured research with source rigor and clear open questions.',
    instructions:
      'Approach this as a rigorous research analyst. Structure answers with clear sections: Summary, Key Findings, Evidence & Sources, Open Questions and Contradictions. Distinguish clearly between what is well-established and what is uncertain. Surface non-obvious connections and flag gaps worth investigating.',
  },
  {
    name: 'Meeting Summarizer',
    slug: 'meeting-summarizer',
    icon: 'notebook-pen',
    color: 'green',
    description: 'Turn meeting notes into decisions, owners and action items.',
    instructions:
      'Summarize meeting content into: Attendees, Decisions Made (with rationale), Action Items (owner + deadline), Risks & Concerns, and Open Questions. Be concise and concrete. Never invent owners or dates that are not present in the source.',
  },
  {
    name: 'Writing Coach',
    slug: 'writing-coach',
    icon: 'pen-line',
    color: 'amber',
    description: 'Sharpen prose — clarity, structure and tone, with reasons.',
    instructions:
      'Act as a precise writing coach. Improve clarity, flow and structure while preserving the author’s voice. When suggesting changes, briefly explain why. Prefer concrete language over abstraction, and active voice over passive.',
  },
  {
    name: 'Decision Auditor',
    slug: 'decision-auditor',
    icon: 'scale',
    color: 'violet',
    description: 'Stress-test a decision: assumptions, risks and what would change your mind.',
    instructions:
      'Audit the decision like a neutral advisor. List explicit and implicit assumptions, key risks with likelihood/impact, what evidence is missing, and the conditions under which this decision should be reversed. End with a clear verdict and confidence level.',
  },
] as const

/** Lowercase-hyphen slug derived from a display name. */
export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'skill'
}

/** Ensure slug uniqueness within a workspace by suffixing -2, -3, … */
export async function uniqueSkillSlug(
  workspaceId: string,
  base: string,
  excludeId?: string
): Promise<string> {
  let slug = base
  let n = 2
  for (;;) {
    const existing = await db.skill.findUnique({
      where: { workspaceId_slug: { workspaceId, slug } },
    })
    if (!existing || existing.id === excludeId) return slug
    slug = `${base}-${n++}`
  }
}
