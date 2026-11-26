// Product Hunt "Featured on Product Hunt" badge, shared between the marketing
// hero and the site footer. Renders the official embed SVG (light theme).
import { cn } from '@/lib/utils'

const PRODUCT_HUNT_URL =
  'https://www.producthunt.com/products/noema-2?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-noema-2'

const PRODUCT_HUNT_IMAGE_URL =
  'https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1299200&theme=light&t=1793425769782'

export function ProductHuntBadge({
  className,
  width = 250,
  height = 54,
}: {
  className?: string
  width?: number
  height?: number
}) {
  return (
    <a
      href={PRODUCT_HUNT_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Noema AI — featured on Product Hunt"
      className={cn(
        'inline-block rounded-md transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-text',
        className
      )}
    >
      <img
        src={PRODUCT_HUNT_IMAGE_URL}
        alt="Noema AI - Noema AI is an agentic AI knowledge workspace | Product Hunt"
        width={width}
        height={height}
        loading="lazy"
        className="h-auto w-full"
        style={{ maxWidth: width }}
      />
    </a>
  )
}
