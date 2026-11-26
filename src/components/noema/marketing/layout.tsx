// Marketing shell — sticky glass navigation with dropdown menus, mobile menu
// and a dark site footer shared by every marketing view. Root uses the
// sticky-footer pattern (flex column with flex-1 main and mt-auto footer).
'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bot,
  ChevronDown,
  Library,
  Menu,
  MessageSquareText,
  Network,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { NoemaLogo } from '@/components/noema/shared/logo'
import { ProductHuntBadge } from '@/components/noema/shared/product-hunt-badge'
import {
  SPRING,
  SPRING_POP,
  ScrollProgress,
} from '@/components/noema/shared/motion'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/* Navigation model                                                    */
/* ------------------------------------------------------------------ */

type MenuLink = {
  icon: typeof Library
  title: string
  desc: string
  href: string
  paths: readonly string[]
}

const PRODUCT_MENU: MenuLink[] = [
  {
    icon: MessageSquareText,
    title: 'Ask Noema AI',
    desc: 'Grounded answers with citations',
    href: '#/product',
    paths: ['/product'],
  },
  {
    icon: Library,
    title: 'Knowledge library',
    desc: 'Notes, files and pages — understood',
    href: '#/product',
    paths: ['/product'],
  },
  {
    icon: Network,
    title: 'Knowledge graph',
    desc: 'See how everything connects',
    href: '#/product',
    paths: ['/product'],
  },
  {
    icon: Bot,
    title: 'Agents',
    desc: 'Delegate work, keep oversight',
    href: '#/product',
    paths: ['/product'],
  },
  {
    icon: Sparkles,
    title: 'Skills',
    desc: 'Specialist capabilities on demand',
    href: '#/product',
    paths: ['/product'],
  },
]

const SOLUTIONS_MENU: MenuLink[] = [
  {
    icon: User,
    title: 'For individuals',
    desc: 'Founders, researchers, consultants',
    href: '#/use-cases',
    paths: ['/use-cases'],
  },
  {
    icon: Users,
    title: 'For teams',
    desc: 'A shared company memory',
    href: '#/use-cases',
    paths: ['/use-cases'],
  },
  {
    icon: BookOpen,
    title: 'How it works',
    desc: 'The loop from capture to action',
    href: '#/how-it-works',
    paths: ['/how-it-works'],
  },
  {
    icon: ShieldCheck,
    title: 'Security',
    desc: 'Honest by design',
    href: '#/security',
    paths: ['/security'],
  },
]

const FLAT_LINKS = [{ label: 'Pricing', href: '#/pricing', path: '/pricing' }] as const

const FOOTER_COLUMNS = [
  {
    heading: 'Product',
    links: [
      { label: 'Product', href: '#/product' },
      { label: 'How it works', href: '#/how-it-works' },
      { label: 'Pricing', href: '#/pricing' },
      { label: 'Use cases', href: '#/use-cases' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'About', href: '#/about' },
      { label: 'Contact', href: '#/contact' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { label: 'Privacy', href: '#/privacy' },
      { label: 'Terms', href: '#/terms' },
      { label: 'Security', href: '#/security' },
    ],
  },
] as const

/* ------------------------------------------------------------------ */
/* Header pieces                                                       */
/* ------------------------------------------------------------------ */

function menuActive(path: string, links: MenuLink[]): boolean {
  return links.some((l) => l.paths.some((p) => path === p || path.startsWith(`${p}/`)))
}

function NavDropdown({
  label,
  links,
  path,
}: {
  label: string
  links: MenuLink[]
  path: string
}) {
  const active = menuActive(path, links)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'group relative inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-foreground',
          active
            ? 'font-semibold text-foreground'
            : 'font-medium text-muted-foreground hover:text-foreground'
        )}
      >
        {label}
        <ChevronDown
          className="h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
        {active && (
          <motion.span
            layoutId="marketing-nav-active"
            className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[var(--brand)] to-[var(--brand-deep)]"
            transition={SPRING}
            aria-hidden="true"
          />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={10}
        className="noema-rise w-[19rem] p-2"
      >
        {links.map((link) => (
          <DropdownMenuItem key={link.title} asChild>
            <a
              href={link.href}
              className="group/item flex items-start gap-3 rounded-xl px-3 py-2.5 outline-none transition-colors focus:bg-accent data-[highlighted]:bg-accent"
            >
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-accent transition-colors group-data-[highlighted]/item:border-brand-deep/40 group-data-[highlighted]/item:bg-brand-soft">
                <link.icon
                  className="h-4 w-4 text-foreground"
                  aria-hidden="true"
                />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  {link.title}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                  {link.desc}
                </span>
              </span>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function DesktopNav({ path }: { path: string }) {
  return (
    <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
      <NavDropdown label="Product" links={PRODUCT_MENU} path={path} />
      <NavDropdown label="Solutions" links={SOLUTIONS_MENU} path={path} />
      {FLAT_LINKS.map((link) => {
        const active = path === link.path || path.startsWith(`${link.path}/`)
        return (
          <a
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'font-semibold text-foreground'
                : 'font-medium text-muted-foreground hover:text-foreground'
            )}
          >
            {link.label}
            {active && (
              <motion.span
                layoutId="marketing-nav-active"
                className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[var(--brand)] to-[var(--brand-deep)]"
                transition={SPRING}
                aria-hidden="true"
              />
            )}
          </a>
        )
      })}
    </nav>
  )
}

function AuthActions({ className }: { className?: string }) {
  const session = useSessionStore((s) => s.session)

  if (session) {
    return (
      <div className={cn('flex items-center gap-3', className)}>
        <a href="#/app" className="btn-3d-ink noema-press noema-ripple h-9 px-4 text-sm">
          Open workspace
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    )
  }

  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <a
        href="#/sign-in"
        className="noema-link px-2 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        Sign in
      </a>
      <a href="#/sign-up" className="btn-3d noema-press noema-ripple h-9 px-4 text-sm">
        Start free
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Mobile menu                                                         */
/* ------------------------------------------------------------------ */

function MobileMenuBody({ path, onNavigate }: { path: string; onNavigate?: () => void }) {
  return (
    <motion.div
      className="flex h-full flex-col"
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={SPRING_POP}
    >
      <nav aria-label="Mobile navigation" className="noema-scroll flex-1 overflow-y-auto p-3">
        <Accordion type="single" collapsible className="w-full">
          <AccordionItem value="product">
            <AccordionTrigger className="py-3 text-sm font-semibold">
              Product
            </AccordionTrigger>
            <AccordionContent className="space-y-1 pb-2">
              {PRODUCT_MENU.map((link) => (
                <SheetClose key={link.title} asChild>
                  <a
                    href={link.href}
                    onClick={onNavigate}
                    className="group flex min-h-11 items-center gap-3 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors group-hover:bg-brand-soft">
                      <link.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {link.title}
                  </a>
                </SheetClose>
              ))}
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="solutions">
            <AccordionTrigger className="py-3 text-sm font-semibold">
              Solutions
            </AccordionTrigger>
            <AccordionContent className="space-y-1 pb-2">
              {SOLUTIONS_MENU.map((link) => (
                <SheetClose key={link.title} asChild>
                  <a
                    href={link.href}
                    onClick={onNavigate}
                    className="group flex min-h-11 items-center gap-3 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors group-hover:bg-brand-soft">
                      <link.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    {link.title}
                  </a>
                </SheetClose>
              ))}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        {FLAT_LINKS.map((link) => {
          const active = path === link.path || path.startsWith(`${link.path}/`)
          return (
            <SheetClose key={link.href} asChild>
              <a
                href={link.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold transition-colors',
                  active ? 'bg-brand-soft text-foreground' : 'text-foreground hover:bg-accent'
                )}
              >
                {link.label}
              </a>
            </SheetClose>
          )
        })}
      </nav>
      <div className="flex flex-col gap-2.5 border-t p-4">
        <AuthActions className="flex-col items-stretch gap-2 [&>a]:justify-center" />
      </div>
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/* Layout                                                              */
/* ------------------------------------------------------------------ */

export function MarketingLayout({ children }: { children: React.ReactNode }) {
  const { path } = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const year = new Date().getFullYear()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header
        className={cn(
          'sticky top-0 z-40 transition-all duration-300',
          scrolled
            ? 'noema-glass border-b shadow-[var(--shadow-soft)]'
            : 'border-b border-transparent bg-transparent'
        )}
      >
        {/* Hairline gold reading progress along the top edge */}
        <ScrollProgress />
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-10">
          <div className="flex items-center gap-4 lg:gap-8">
            <a
              href="#/"
              aria-label="Noema AI — home"
              className="rounded-md transition-transform duration-200 hover:scale-[1.03] active:scale-95"
            >
              <NoemaLogo size={24} />
            </a>
            <DesktopNav path={path} />
          </div>

          <AuthActions className="hidden items-center md:flex" />

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger
              className="noema-press inline-flex h-11 w-11 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </SheetTrigger>
            <SheetContent side="right" className="w-[85%] gap-0 p-0 sm:max-w-sm">
              <div className="border-b p-4">
                <SheetTitle asChild>
                  <div>
                    <NoemaLogo size={22} />
                  </div>
                </SheetTitle>
                <SheetDescription className="mt-1.5 text-xs">
                  Your knowledge, understood.
                </SheetDescription>
              </div>
              <MobileMenuBody path={path} onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {/* Dark footer — warm charcoal with the brand highlighter accents */}
      <footer className="noema-dark noema-grain noema-topline relative mt-auto bg-background text-foreground">
        <div
          aria-hidden="true"
          className="noema-dots absolute inset-0 opacity-60 [mask-image:radial-gradient(60rem_24rem_at_50%_0%,black,transparent)]"
        />
        <div
          aria-hidden="true"
          className="absolute -top-36 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--brand),transparent)] opacity-[0.07]"
        />
        <div className="relative mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-10">
          <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <NoemaLogo size={28} variant="light" />
              <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                Noema AI turns scattered information into a knowledge layer you can
                query — with grounded answers, remembered decisions and agents
                that act with oversight.
              </p>
              <div className="mt-6 transition-transform duration-300 hover:-translate-y-0.5">
                <ProductHuntBadge width={190} height={41} />
              </div>
            </div>
            {FOOTER_COLUMNS.map((column) => (
              <nav key={column.heading} aria-label={`${column.heading} links`}>
                <p className="noema-label">{column.heading}</p>
                <ul className="mt-4 space-y-3">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        className="noema-link text-sm text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <div className="mt-14 flex flex-col items-center justify-between gap-5 border-t border-border pt-7 sm:flex-row">
            <p className="text-xs text-muted-foreground">
              © {year} Noema AI — Intelligence for everything you know.
            </p>
            <div className="flex items-center gap-5">
              <p className="text-xs text-muted-foreground">
                You remember. <span className="font-semibold text-foreground">Noema AI finds.</span>
              </p>
              <button
                type="button"
                onClick={() =>
                  window.scrollTo({
                    top: 0,
                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                      ? 'auto'
                      : 'smooth',
                  })
                }
                aria-label="Back to top"
                className="noema-press flex size-11 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors duration-300 hover:border-brand-deep/45 hover:text-foreground"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
