// NOEMA — Agentic AI Knowledge Workspace.
// Single-page application: marketing site, authentication, and the full
// authenticated workspace live behind the "/" route with hash-based views.
'use client'

import { useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { RouterProvider, useRouter } from './router'
import { useSessionStore } from './session-store'
import { Toaster } from '@/components/ui/sonner'

// Marketing views
import { MarketingLayout } from '@/components/noema/marketing/layout'
import { HomePage } from '@/components/noema/marketing/home'
import { ProductPage } from '@/components/noema/marketing/product'
import { UseCasesPage } from '@/components/noema/marketing/use-cases'
import { HowItWorksPage } from '@/components/noema/marketing/how-it-works'
import { SecurityPage } from '@/components/noema/marketing/security'
import { PricingPage } from '@/components/noema/marketing/pricing'
import { AboutPage } from '@/components/noema/marketing/about'
import { ContactPage } from '@/components/noema/marketing/contact'
import { PrivacyPage } from '@/components/noema/marketing/privacy'
import { TermsPage } from '@/components/noema/marketing/terms'

// Auth views
import { SignInView } from '@/components/noema/auth/sign-in'
import { SignUpView } from '@/components/noema/auth/sign-up'
import { AcceptInviteView } from '@/components/noema/auth/accept-invite'
import { ForgotPasswordView } from '@/components/noema/auth/forgot-password'
import { ResetPasswordView } from '@/components/noema/auth/reset-password'

// App views
import { AppShell } from '@/components/noema/app/shell'
import { CommandPalette } from '@/components/noema/app/command-palette'
import { Dashboard } from '@/components/noema/app/dashboard'
import { TasksView } from '@/components/noema/app/tasks'
import { GraphView } from '@/components/noema/app/graph'
import { AskView } from '@/components/noema/app/ask'
import { InboxView } from '@/components/noema/app/inbox'
import { KnowledgeView } from '@/components/noema/app/knowledge'
import { KnowledgeNew } from '@/components/noema/app/knowledge-new'
import { KnowledgeDetail } from '@/components/noema/app/knowledge-detail'
import { SearchView } from '@/components/noema/app/search'
import { ProjectsView } from '@/components/noema/app/projects'
import { ProjectDetail } from '@/components/noema/app/project-detail'
import { AgentsView } from '@/components/noema/app/agents'
import { AgentDetail } from '@/components/noema/app/agent-detail'
import { SkillsView } from '@/components/noema/app/skills'
import { DocumentsView } from '@/components/noema/app/documents'
import { DocumentDetail } from '@/components/noema/app/document-detail'
import { ChatsView } from '@/components/noema/app/chats'
import { WhiteboardsView } from '@/components/noema/app/whiteboards'
import { WhiteboardDetail } from '@/components/noema/app/whiteboard-detail'
import { FormsView } from '@/components/noema/app/forms'
import { FormDetailView } from '@/components/noema/app/form-detail'
import { FormSubmitView } from '@/components/noema/app/form-submit'
import { ArtifactsView } from '@/components/noema/app/artifacts'
import { ArtifactDetailView } from '@/components/noema/app/artifact-detail'
import { ActivityView } from '@/components/noema/app/activity'
import { IntegrationsView } from '@/components/noema/app/integrations'
import { TeamView } from '@/components/noema/app/team'
import { SettingsView } from '@/components/noema/app/settings'
import { TrashView } from '@/components/noema/app/trash'
import { OnboardingView } from '@/components/noema/app/onboarding'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 15_000 },
  },
})

const MARKETING_ROUTES = new Set([
  '/',
  '/product',
  '/use-cases',
  '/how-it-works',
  '/security',
  '/pricing',
  '/about',
  '/contact',
  '/privacy',
  '/terms',
])

function MarketingRoute({ path }: { path: string }) {
  switch (path) {
    case '/product':
      return <ProductPage />
    case '/use-cases':
      return <UseCasesPage />
    case '/how-it-works':
      return <HowItWorksPage />
    case '/security':
      return <SecurityPage />
    case '/pricing':
      return <PricingPage />
    case '/about':
      return <AboutPage />
    case '/contact':
      return <ContactPage />
    case '/privacy':
      return <PrivacyPage />
    case '/terms':
      return <TermsPage />
    default:
      return <HomePage />
  }
}

function NotFound({ home }: { home: string }) {
  return (
    <main className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="noema-label">404</p>
      <h1 className="text-3xl font-semibold tracking-tight">This page doesn&apos;t exist</h1>
      <p className="text-muted-foreground max-w-md">
        The link may be broken, or the page may have moved.
      </p>
      <a href={`#${home}`} className="text-brand-text underline underline-offset-4 font-medium">
        Return home
      </a>
    </main>
  )
}

function AppRoutes() {
  const { path } = useRouter()
  const session = useSessionStore((s) => s.session)
  const loading = useSessionStore((s) => s.loading)

  // Route guard: workspace routes require authentication.
  useEffect(() => {
    if (!loading && !session && path.startsWith('/app')) {
      window.location.hash = '#/sign-in'
    }
  }, [loading, session, path])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-border border-t-primary animate-spin" aria-label="Loading" />
          <p className="noema-label">Loading Noema AI</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <NotFound home="/" />
    )
  }

  const view = path.replace(/^\/app/, '') || '/'

  return (
    <AppShell>
      {view === '/' && <Dashboard />}
      {view === '/tasks' && <TasksView />}
      {view === '/inbox' && <InboxView />}
      {view === '/graph' && <GraphView />}
      {view === '/ask' && <AskView />}
      {view === '/ask/:id' && <AskView />}
      {view.startsWith('/ask/') && <AskView />}
      {view === '/knowledge' && <KnowledgeView />}
      {view === '/knowledge/new' && <KnowledgeNew />}
      {view.startsWith('/knowledge/') && view !== '/knowledge/new' && <KnowledgeDetail />}
      {view === '/search' && <SearchView />}
      {view === '/projects' && <ProjectsView />}
      {view.startsWith('/projects/') && <ProjectDetail />}
      {view === '/agents' && <AgentsView />}
      {view.startsWith('/agents/') && <AgentDetail />}
      {view === '/skills' && <SkillsView />}
      {view === '/documents' && <DocumentsView />}
      {view.startsWith('/documents/') && <DocumentDetail />}
      {view === '/chats' && <ChatsView />}
      {view.startsWith('/chats/') && <ChatsView />}
      {view === '/whiteboards' && <WhiteboardsView />}
      {view.startsWith('/whiteboards/') && view !== '/whiteboards' && <WhiteboardDetail />}
      {view === '/forms' && <FormsView />}
      {view.startsWith('/forms/') && view !== '/forms' && <FormDetailView />}
      {view === '/artifacts' && <ArtifactsView />}
      {view.startsWith('/artifacts/') && view !== '/artifacts' && <ArtifactDetailView />}
      {view === '/activity' && <ActivityView />}
      {view === '/integrations' && <IntegrationsView />}
      {view === '/team' && <TeamView />}
      {view === '/settings' && <SettingsView />}
      {view === '/trash' && <TrashView />}
      {view === '/onboarding' && <OnboardingView />}
      {!view.startsWith('/') && <NotFound home="/app" />}
    </AppShell>
  )
}

function Router() {
  const { path } = useRouter()
  const refresh = useSessionStore((s) => s.refresh)
  const session = useSessionStore((s) => s.session)

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Onboarding nudge for signed-in users who haven't completed setup.
  useEffect(() => {
    if (session && !session.user.onboarded && path === '/app') {
      // Gentle: show a banner inside the workspace home instead of forcing.
    }
  }, [session, path])

  const isMarketing = MARKETING_ROUTES.has(path)

  if (isMarketing) {
    return (
      <MarketingLayout>
        <MarketingRoute path={path} />
      </MarketingLayout>
    )
  }

  if (path === '/sign-in') return <SignInView />
  if (path === '/sign-up') return <SignUpView />
  if (path === '/forgot-password') return <ForgotPasswordView />
  if (path === '/reset-password') return <ResetPasswordView />
  if (path.startsWith('/invite/')) return <AcceptInviteView />
  if (path.startsWith('/f/')) return <FormSubmitView />

  if (path.startsWith('/app'))
    return (
      <>
        <AppRoutes />
        <CommandPalette />
      </>
    )

  return <NotFound home={session ? '/app' : '/'} />
}

export default function Page() {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider>
          <Router />
          <Toaster />
        </RouterProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
