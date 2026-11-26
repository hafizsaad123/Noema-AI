// Team — team workspace management. Explainer + creation for personal
// workspaces; members, invitations, roles and danger zone for team workspaces.
'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  Check,
  Clock,
  Copy,
  Info,
  KeyRound,
  LogOut,
  Mail,
  MailCheck,
  Plus,
  Shield,
  UserRound,
  Users,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { Reveal, Stagger, StaggerItem, EASE } from '@/components/noema/shared/motion'
import { PageHeader, StatTile } from '@/components/noema/shared/page'
import { ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/** v4 field treatment — white card input with the v5 gold field glow. */
const FIELD_CLASS =
  'noema-field h-10 rounded-xl border-input bg-card px-3.5 shadow-sm focus-visible:outline-none'

interface TeamMember {
  id: string
  userId: string
  name: string | null
  email: string
  role: 'owner' | 'admin' | 'member'
  avatarColor: string
  isYou: boolean
  joinedAt: string
}

interface TeamInvitation {
  id: string
  email: string
  role: 'member' | 'admin'
  token: string
  expiresAt: string
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

function buildInviteLink(path: string): string {
  const origin = window.location.origin
  if (path.startsWith('#')) return `${origin}/${path}`
  return `${origin}#${path.startsWith('/') ? path : `/${path}`}`
}

export function TeamView() {
  const router = useRouter()
  const { session, refresh, switchWorkspace } = useSessionStore()
  const [createOpen, setCreateOpen] = useState(false)

  const activeWorkspace = session?.workspaces.find((w) => w.id === session.activeWorkspaceId)
  const isTeam = activeWorkspace?.type === 'team'
  const myRole = activeWorkspace?.role ?? 'member'

  const teamQuery = useQuery({
    queryKey: ['noema-team', session?.activeWorkspaceId],
    queryFn: () => api<{ members: TeamMember[]; invitations: TeamInvitation[] }>('/api/team'),
    enabled: isTeam,
  })

  const createWorkspaceMutation = useMutation({
    mutationFn: (name: string) => api<{ id: string }>('/api/workspaces', jsonBody({ name, type: 'team' })),
    onSuccess: async (res) => {
      await switchWorkspace(res.id)
      toast.success('Team workspace created')
      setCreateOpen(false)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the workspace.')
    },
  })

  if (!session) {
    return <LoadingRows rows={3} />
  }

  if (!isTeam) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace"
          title="Team"
          description="You are working in your personal workspace."
        />

        <Reveal className="noema-panel noema-topline p-6 sm:p-8">
          <div className="max-w-xl space-y-5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-brand-deep/25 bg-brand-soft/70 text-brand-text">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h2 className="text-lg font-semibold tracking-[-0.015em] text-foreground">
                Team workspaces
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Create a team workspace to work on shared knowledge with others.
              </p>
            </div>
            <ul className="space-y-2.5 text-sm text-muted-foreground">
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                Shared knowledge with explicit visibility for every item
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                Member roles — owner, admin and member
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                Activity attribution, so you can see who did what
              </li>
            </ul>
            <Button onClick={() => setCreateOpen(true)} className="noema-press noema-ripple">
              <Plus className="h-4 w-4" aria-hidden="true" /> Create team workspace
            </Button>
          </div>
        </Reveal>

        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="rounded-2xl bg-card sm:max-w-md">
            {createOpen && (
              <CreateWorkspaceForm
                submitting={createWorkspaceMutation.isPending}
                onCancel={() => setCreateOpen(false)}
                onSubmit={(name) => createWorkspaceMutation.mutate(name)}
              />
            )}
          </DialogContent>
        </Dialog>
      </div>
    )
  }

  return (
    <TeamWorkspaceView
      members={teamQuery.data?.members ?? []}
      invitations={teamQuery.data?.invitations ?? []}
      loading={teamQuery.isLoading}
      error={teamQuery.isError}
      onRetry={() => void teamQuery.refetch()}
      myRole={myRole}
      workspaceName={activeWorkspace?.name ?? 'Team workspace'}
      onLeft={async () => {
        await refresh()
        router.go('/app')
        toast('You left the workspace')
      }}
    />
  )
}

function CreateWorkspaceForm({
  onSubmit,
  onCancel,
  submitting,
}: {
  onSubmit: (name: string) => void
  onCancel: () => void
  submitting: boolean
}) {
  const [name, setName] = useState('')
  return (
    <>
      <DialogHeader>
        <DialogTitle>Create team workspace</DialogTitle>
        <DialogDescription>
          You&apos;ll be the owner. You can invite people right after creating it.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || submitting) return
          onSubmit(name.trim())
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="workspace-name" className="text-sm font-medium">
            Workspace name
          </Label>
          <Input
            id="workspace-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Research team"
            required
            autoFocus
            className={FIELD_CLASS}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!name.trim() || submitting}>
            Create workspace
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

function TeamWorkspaceView({
  members,
  invitations,
  loading,
  error,
  onRetry,
  myRole,
  workspaceName,
  onLeft,
}: {
  members: TeamMember[]
  invitations: TeamInvitation[]
  loading: boolean
  error: boolean
  onRetry: () => void
  myRole: 'owner' | 'admin' | 'member'
  workspaceName: string
  onLeft: () => void | Promise<void>
}) {
  const queryClient = useQueryClient()
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member')
  const [generatedLink, setGeneratedLink] = useState<string | null>(null)
  const [inviteEmailedTo, setInviteEmailedTo] = useState<string | null>(null)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [busyMember, setBusyMember] = useState<string | null>(null)

  const canManage = myRole === 'owner' || myRole === 'admin'

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['noema-team'] })
  }

  const inviteMutation = useMutation({
    mutationFn: () =>
      api<{ id: string; emailConfigured: boolean; emailSent: boolean; invitePath: string }>('/api/team', jsonBody({ email: inviteEmail.trim(), role: inviteRole })),
    onSuccess: (res) => {
      setGeneratedLink(buildInviteLink(res.invitePath))
      setInviteEmailedTo(res.emailSent ? inviteEmail.trim() : null)
      setInviteEmail('')
      invalidate()
      if (res.emailSent) {
        toast.success(`Invitation emailed to ${inviteEmail.trim()}`)
      }
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the invitation.')
    },
  })

  const copyLink = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      toast('Invite link copied')
    } catch {
      toast.error('Could not copy the link.')
    }
  }

  const [resendingId, setResendingId] = useState<string | null>(null)
  const resendInvite = async (inv: TeamInvitation) => {
    setResendingId(inv.id)
    try {
      const res = await api<{ emailSent: boolean }>('/api/team', {
        ...jsonBody({ invitationId: inv.id }),
        method: 'PUT',
      })
      if (res.emailSent) {
        toast.success(`Invitation re-sent to ${inv.email}`)
      } else {
        toast.error('The email could not be sent — share the link instead.')
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not re-send the invitation.')
    } finally {
      setResendingId(null)
    }
  }

  const changeRole = async (member: TeamMember, role: 'member' | 'admin') => {
    if (role === member.role) return
    setBusyMember(member.id)
    try {
      await api('/api/team/role', jsonBody({ memberId: member.id, action: 'role', role }))
      toast.success(`Role changed to ${role === 'admin' ? 'admin' : 'member'}`)
      invalidate()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not change the role.')
    } finally {
      setBusyMember(null)
    }
  }

  const removeMember = async (member: TeamMember) => {
    setBusyMember(member.id)
    try {
      await api('/api/team/role', jsonBody({ memberId: member.id, action: 'remove' }))
      toast.success(`${member.name ?? member.email} removed from the workspace`)
      invalidate()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not remove this member.')
    } finally {
      setBusyMember(null)
    }
  }

  const leaveWorkspace = async () => {
    setLeaving(true)
    try {
      await api('/api/team/leave', jsonBody({}))
      await onLeft()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not leave the workspace.')
    } finally {
      setLeaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Team"
        description={`Members and invitations for “${workspaceName}”.`}
        actions={
          canManage ? (
            <button
              type="button"
              className="btn-3d-ink noema-press noema-ripple h-10 px-4 text-sm"
              onClick={() => {
                // Focus jumps to the invite form (focus scrolls it into view).
                document.getElementById('invite-email')?.focus()
              }}
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              Invite member
            </button>
          ) : undefined
        }
      />

      {/* Compact stat strip */}
      {!loading && !error && (
        <Stagger className="grid grid-cols-2 gap-3 sm:gap-4" gap={0.06}>
          <StaggerItem className="h-full">
            <StatTile
              className="h-full"
              label="Members"
              icon={<Users className="h-4 w-4" aria-hidden="true" />}
              value={members.length}
              hint={
                members.length === 1
                  ? 'Just you so far — invite collaborators'
                  : 'People with workspace access'
              }
            />
          </StaggerItem>
          <StaggerItem className="h-full">
            <StatTile
              className="h-full"
              label="Pending invitations"
              icon={<Mail className="h-4 w-4" aria-hidden="true" />}
              value={invitations.length}
              hint={
                invitations.length > 0
                  ? 'Waiting to be accepted'
                  : 'No open invitations'
              }
            />
          </StaggerItem>
        </Stagger>
      )}

      {/* Members */}
      <Reveal delay={0.05} className="noema-panel">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-foreground">Members</h2>
          <span className="noema-count text-xs text-muted-foreground">
            {members.length} {members.length === 1 ? 'person' : 'people'}
          </span>
        </div>
        <div className="p-5 sm:p-6">
          {loading ? (
            <LoadingRows rows={3} />
          ) : error ? (
            <ErrorNote message="Could not load members." onRetry={onRetry} />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left">
                      <th scope="col" className="noema-label pb-2.5 pr-4 text-left">Member</th>
                      <th scope="col" className="noema-label pb-2.5 pr-4 text-left">Email</th>
                      <th scope="col" className="noema-label pb-2.5 pr-4 text-left">Joined</th>
                      <th scope="col" className="noema-label pb-2.5 pr-4 text-left">Role</th>
                      <th scope="col" className="noema-label pb-2.5 text-right">
                        {canManage ? 'Actions' : ''}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m, i) => (
                      <MemberRow
                        key={m.id}
                        member={m}
                        index={i}
                        canManage={canManage}
                        busy={busyMember === m.id}
                        onRoleChange={(role) => void changeRole(m, role)}
                        onRemove={() => void removeMember(m)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile stacked cards */}
              <Stagger as="ul" className="space-y-3 md:hidden" gap={0.05}>
                {members.map((m) => (
                  <StaggerItem as="li" key={m.id} className="noema-inset p-4">
                    <div className="flex items-center gap-3">
                      <MemberAvatar member={m} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {m.name ?? m.email}{' '}
                          {m.isYou && <span className="text-muted-foreground">(You)</span>}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                      </div>
                      <RoleBadge role={m.role} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="noema-count text-xs text-muted-foreground">
                        Joined {timeAgo(m.joinedAt)}
                      </span>
                      {canManage && m.role !== 'owner' && !m.isYou && (
                        <div className="flex items-center gap-2">
                          <Select
                            value={m.role}
                            onValueChange={(v) => void changeRole(m, v as 'member' | 'admin')}
                            disabled={busyMember === m.id}
                          >
                            <SelectTrigger
                              size="sm"
                              className="w-[110px] rounded-xl bg-card"
                              aria-label={`Role for ${m.name ?? m.email}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="member">Member</SelectItem>
                              <SelectItem value="admin">Admin</SelectItem>
                            </SelectContent>
                          </Select>
                          <RemoveMemberButton
                            member={m}
                            busy={busyMember === m.id}
                            onRemove={() => void removeMember(m)}
                          />
                        </div>
                      )}
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </>
          )}
        </div>
      </Reveal>

      {/* Invite */}
      {canManage && (
        <Reveal delay={0.08} className="noema-panel p-5 sm:p-6">
          <h2 className="text-base font-semibold text-foreground">Invite people</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Generate a secure invitation link to share directly.
          </p>
          <form
            className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start"
            onSubmit={(e) => {
              e.preventDefault()
              if (!inviteEmail.trim() || inviteMutation.isPending) return
              inviteMutation.mutate()
            }}
          >
            <div className="flex-1 space-y-1">
              <Label htmlFor="invite-email" className="sr-only">
                Email address
              </Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@company.com"
                required
                className={FIELD_CLASS}
              />
            </div>
            <div className="flex gap-2">
              <div>
                <Label htmlFor="invite-role" className="sr-only">
                  Role
                </Label>
                <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as 'member' | 'admin')}>
                  <SelectTrigger
                    id="invite-role"
                    className="h-10 w-[120px] rounded-xl bg-card shadow-sm"
                    aria-label="Invitation role"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">Member</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="submit"
                disabled={!inviteEmail.trim() || inviteMutation.isPending}
                className="noema-press noema-ripple"
              >
                <Mail className="h-4 w-4" aria-hidden="true" /> Generate invitation
              </Button>
            </div>
          </form>

          {generatedLink && (
            <div className="noema-inset noema-pop mt-4 space-y-2 p-4">
              <Label htmlFor="invite-link" className="noema-label">
                Invitation link
              </Label>
              <div className="flex gap-2">
                <Input
                  id="invite-link"
                  readOnly
                  value={generatedLink}
                  className="noema-count rounded-lg border-0 bg-card text-xs shadow-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="shrink-0"
                  aria-label="Copy invitation link"
                  onClick={() => void copyLink(generatedLink)}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              {inviteEmailedTo ? (
                <p className="flex items-start gap-2 text-xs leading-relaxed text-[#0E7A4B]">
                  <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Invitation emailed to {inviteEmailedTo} — ask them to check their inbox (and spam,
                  just in case). The link below is a backup that expires in 7 days.
                </p>
              ) : (
                <p className="flex items-start gap-2 text-xs leading-relaxed text-warning">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  The invitation email couldn&apos;t be sent right now — share this secure link
                  directly. It expires in 7 days and reveals nothing until accepted.
                </p>
              )}
            </div>
          )}
        </Reveal>
      )}

      {/* Pending invitations */}
      {canManage && invitations.length > 0 && (
        <Reveal delay={0.1} className="noema-panel p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-foreground">Pending invitations</h2>
            <span className="noema-count text-xs text-muted-foreground">
              {invitations.length} waiting
            </span>
          </div>
          <ul className="mt-2 max-h-96 overflow-y-auto noema-scroll">
            {invitations.map((inv) => {
              const link = buildInviteLink(`#/invite/${inv.token}`)
              return (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/70 py-3 text-sm transition-colors last:border-0 hover:bg-accent/40"
                >
                  <Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{inv.email}</span>
                  <span className="noema-chip capitalize" data-tone={inv.role === 'admin' ? 'warning' : undefined}>
                    {inv.role}
                  </span>
                  <span className="noema-chip" title={`Invitation expires ${timeAgo(inv.expiresAt)}`}>
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    <span className="noema-count normal-case">Expires {timeAgo(inv.expiresAt)}</span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    disabled={resendingId === inv.id}
                    onClick={() => void resendInvite(inv)}
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    {resendingId === inv.id ? 'Sending…' : 'Resend email'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => void copyLink(link)}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Copy link
                  </Button>
                </li>
              )
            })}
          </ul>
        </Reveal>
      )}

      {/* Roles reference */}
      <Reveal delay={0.12} className="noema-panel p-5 sm:p-6">
        <h2 className="text-base font-semibold text-foreground">Roles</h2>
        <dl className="mt-3 space-y-3 text-sm">
          <div className="flex items-start gap-3">
            <dt className="flex w-24 shrink-0 items-center gap-1.5 font-medium text-foreground">
              <KeyRound className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" /> Owner
            </dt>
            <dd className="text-muted-foreground">Full control, including billing and deletion.</dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="flex w-24 shrink-0 items-center gap-1.5 font-medium text-foreground">
              <Shield className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> Admin
            </dt>
            <dd className="text-muted-foreground">Manage members and workspace settings.</dd>
          </div>
          <div className="flex items-start gap-3">
            <dt className="flex w-24 shrink-0 items-center gap-1.5 font-medium text-foreground">
              <UserRound className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" /> Member
            </dt>
            <dd className="text-muted-foreground">Create and manage their own content.</dd>
          </div>
        </dl>
      </Reveal>

      {/* Danger zone */}
      <Reveal
        delay={0.14}
        className="rounded-2xl border border-destructive/25 bg-card p-5 noema-shadow-soft sm:px-6"
      >
        <h2 className="text-base font-semibold text-destructive">Danger zone</h2>
        {myRole === 'owner' ? (
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Owners cannot leave their workspace. Transfer ownership or delete the workspace first.
          </p>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">Leave workspace</p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                You will switch back to your personal workspace.
              </p>
            </div>
            <Button
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setLeaveOpen(true)}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" /> Leave workspace
            </Button>
          </div>
        )}
      </Reveal>

      {/* Leave confirmation */}
      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent className="rounded-2xl bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this workspace?</AlertDialogTitle>
            <AlertDialogDescription>
              You will lose access to “{workspaceName}” and switch back to your personal workspace.
              Someone with an admin role can invite you back later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={leaving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={leaving}
              onClick={(e) => {
                e.preventDefault()
                void leaveWorkspace()
              }}
            >
              {leaving ? 'Leaving…' : 'Leave workspace'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function MemberAvatar({ member }: { member: TeamMember }) {
  const initial = (member.name ?? member.email).charAt(0).toUpperCase()
  return (
    <span
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white shadow-sm"
      style={{ backgroundColor: member.avatarColor }}
      aria-hidden="true"
    >
      {initial}
    </span>
  )
}

function RoleBadge({ role }: { role: TeamMember['role'] }) {
  const label = role.charAt(0).toUpperCase() + role.slice(1)
  return (
    <span
      className="noema-chip"
      data-tone={role === 'owner' ? 'brand' : role === 'admin' ? 'warning' : undefined}
    >
      {label}
    </span>
  )
}

function MemberRow({
  member,
  canManage,
  busy,
  index,
  onRoleChange,
  onRemove,
}: {
  member: TeamMember
  canManage: boolean
  busy: boolean
  index: number
  onRoleChange: (role: 'member' | 'admin') => void
  onRemove: () => void
}) {
  const reduced = useReducedMotion()
  const manageable = canManage && member.role !== 'owner' && !member.isYou

  return (
    <motion.tr
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index, 6) * 0.05, ease: EASE }}
      className="border-b border-border/70 transition-colors last:border-0 hover:bg-accent/40"
    >
      <td className="py-3 pr-4">
        <div className="flex items-center gap-3">
          <MemberAvatar member={member} />
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">
              {member.name ?? member.email}
              {member.isYou && <span className="ml-1 text-muted-foreground">(You)</span>}
            </p>
          </div>
        </div>
      </td>
      <td className="py-3 pr-4 text-muted-foreground">{member.email}</td>
      <td className="noema-count py-3 pr-4 text-muted-foreground">{timeAgo(member.joinedAt)}</td>
      <td className="py-3 pr-4">
        {member.role === 'owner' ? <RoleBadge role="owner" /> : manageable ? (
          <Select
            value={member.role}
            onValueChange={(v) => onRoleChange(v as 'member' | 'admin')}
            disabled={busy}
          >
            <SelectTrigger
              size="sm"
              className="w-[110px] rounded-xl bg-card"
              aria-label={`Role for ${member.name ?? member.email}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="member">Member</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <RoleBadge role={member.role} />
        )}
      </td>
      <td className="py-3 text-right">
        {manageable && (
          <RemoveMemberButton member={member} busy={busy} onRemove={onRemove} />
        )}
      </td>
    </motion.tr>
  )
}

function RemoveMemberButton({
  member,
  busy,
  onRemove,
}: {
  member: TeamMember
  busy: boolean
  onRemove: () => void
}) {
  const [confirmRemove, setConfirmRemove] = useState(false)
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
        disabled={busy}
        onClick={() => setConfirmRemove(true)}
      >
        Remove
      </Button>
      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent className="rounded-2xl bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this member?</AlertDialogTitle>
            <AlertDialogDescription>
              {member.name ?? member.email} will lose access to the workspace immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                onRemove()
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
