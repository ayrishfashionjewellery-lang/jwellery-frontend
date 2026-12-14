import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Eye,
  History,
  LockKeyhole,
  Mail,
  Minus,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';

import Badge from '../../components/ui/Badge.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import NoticeBanner from '../../components/ui/NoticeBanner.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateBlocks.jsx';
import { adminPageTitle } from '../../config/brand.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useAsyncResource } from '../../hooks/useAsyncResource.js';
import { useBusinessAdapter } from '../../hooks/useBusinessAdapter.js';
import {
  getProposedRoleLabel,
  initialsForName,
  PERMISSION_CAPABILITIES,
  PROPOSED_ROLE_MATRIX,
  PROPOSED_ROLES,
} from '../../services/adapters/adm03Roles.js';
import ui from '../../styles/adminUi.module.css';

import styles from './AccessStudio.module.css';

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

function formatDateTime(value) {
  const ts = Date.parse(value ?? '');
  return Number.isFinite(ts) ? dateFmt.format(new Date(ts)) : 'Unavailable';
}

const STATUS_BADGE = {
  active: { label: 'Active', tone: 'success' },
  inactive: { label: 'Inactive', tone: 'neutral' },
  invited: { label: 'Invited', tone: 'info' },
};

const INVITE_BADGE = {
  accepted: { label: 'Accepted', tone: 'success' },
  pending: { label: 'Pending', tone: 'info' },
  expired: { label: 'Expired', tone: 'warning' },
  revoked: { label: 'Revoked', tone: 'neutral' },
};

export default function AccessPage() {
  const business = useBusinessAdapter();
  const { administrator } = useAuth();
  const [staffPage, setStaffPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const directorySupported = business.capabilities?.staffDirectory !== false;
  const mutationsSupported = Boolean(business.capabilities?.staffMutations);

  const [tab, setTab] = useState('directory');
  const [notice, setNotice] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    fullName: '',
    identifier: '',
    role: 'catalogue_manager',
  });
  const [roleTarget, setRoleTarget] = useState(null);
  const [nextRole, setNextRole] = useState('store_manager');
  const [confirmAction, setConfirmAction] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = adminPageTitle('Staff & Access');
  }, []);

  const loadAccess = useCallback(
    async (signal) => {
      if (!directorySupported) {
        return { unavailable: true, staff: [], invitations: [], audit: [] };
      }
      return business.listAccessData({
        signal,
        operatorId: administrator?.id,
        staffPage,
        auditPage,
      });
    },
    [business, directorySupported, administrator?.id, staffPage, auditPage],
  );

  const { data, loading, error, reload } = useAsyncResource(loadAccess);
  const unavailable = !directorySupported || Boolean(data?.unavailable);
  const staff = unavailable ? [] : data?.staff || [];
  const invitations = unavailable ? [] : data?.invitations || [];
  const audit = unavailable ? [] : data?.audit || [];
  const roles = business.isIntegrated
    ? (data?.roles ?? []).map((id) => ({
        id,
        label: getProposedRoleLabel(id),
      }))
    : PROPOSED_ROLES;
  const roleLabel = (id) =>
    id === 'legacy_admin' ? 'Legacy administrator' : getProposedRoleLabel(id);
  const pageMeta = tab === 'directory' ? data?.staffMeta : tab === 'audit' ? data?.auditMeta : null;
  const movePage = tab === 'directory' ? setStaffPage : setAuditPage;

  const handleInviteSubmit = async (event) => {
    event.preventDefault();
    if (!mutationsSupported || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await business.inviteStaff(inviteForm);
      setInviteOpen(false);
      setInviteForm({ fullName: '', identifier: '', role: 'catalogue_manager' });
      setNotice({ tone: 'success', text: 'Staff invitation created.' });
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to send staff invitation.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRoleSave = async (event) => {
    event.preventDefault();
    if (!mutationsSupported || !roleTarget || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await business.updateStaffMember(roleTarget.id, { role: nextRole });
      setRoleTarget(null);
      setNotice({ tone: 'success', text: `Role updated for ${roleTarget.fullName}.` });
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to update staff role.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!mutationsSupported || !confirmAction || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      if (confirmAction.type === 'toggle_status') {
        await business.updateStaffMember(confirmAction.member.id, {
          status: confirmAction.nextStatus,
        });
        setNotice({
          tone: 'success',
          text: `${confirmAction.member.fullName} marked ${confirmAction.nextStatus}.`,
        });
      } else if (confirmAction.type === 'resend_invite') {
        await business.resendStaffInvitation(confirmAction.invite.id);
        setNotice({
          tone: 'success',
          text: `Invitation resent to ${confirmAction.invite.fullName}.`,
        });
      } else if (confirmAction.type === 'revoke_invite') {
        await business.revokeStaffInvitation(confirmAction.invite.id);
        setNotice({
          tone: 'success',
          text: `Invitation revoked for ${confirmAction.invite.fullName}.`,
        });
      }
      setConfirmAction(null);
      reload();
    } catch (err) {
      setConfirmAction(null);
      setNotice({ tone: 'error', text: err?.message || 'Access change could not be completed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.studioRoot}>
      <header className={styles.pageHead}>
        <div className={styles.titleGroup}>
          <span className={styles.eyebrow}>Store · Staff & Access</span>
          <h1 className={styles.pageTitle}>Staff & Access</h1>
          <p className={styles.pageDesc}>
            Review proposed staff roles, permission boundaries, pending invitations, and access
            audit history.
          </p>
        </div>
        <div className={styles.headActions}>
          <button
            type="button"
            className={ui.btn}
            disabled={unavailable}
            onClick={() => setInviteOpen(true)}
          >
            <UserPlus size={15} aria-hidden="true" />
            <span>Invite staff</span>
          </button>
        </div>
      </header>

      <NoticeBanner tone="warning" title="Proposed RBAC Model — Backend Enforcement Pending">
        Administrator authentication remains unchanged and server-authoritative. Staff creation,
        invitations, role assignments, and account activation remain unavailable until backend
        authorization and lifecycle contracts are implemented.
      </NoticeBanner>

      {notice ? (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      ) : null}

      <div className={styles.tabs} role="tablist" aria-label="Staff and access sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'directory'}
          className={`${styles.tabBtn} ${tab === 'directory' ? styles.tabBtnActive : ''}`}
          onClick={() => setTab('directory')}
        >
          <Users size={15} aria-hidden="true" />
          <span>Staff Directory ({staff.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'roles'}
          className={`${styles.tabBtn} ${tab === 'roles' ? styles.tabBtnActive : ''}`}
          onClick={() => setTab('roles')}
        >
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Roles & Permission Matrix</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'invitations'}
          className={`${styles.tabBtn} ${tab === 'invitations' ? styles.tabBtnActive : ''}`}
          onClick={() => setTab('invitations')}
        >
          <Mail size={15} aria-hidden="true" />
          <span>Invitations ({invitations.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'audit'}
          className={`${styles.tabBtn} ${tab === 'audit' ? styles.tabBtnActive : ''}`}
          onClick={() => setTab('audit')}
        >
          <History size={15} aria-hidden="true" />
          <span>Access History</span>
        </button>
      </div>

      {tab === 'directory' ? (
        <section className={styles.panel} aria-label="Staff directory">
          <div className={styles.panelHead}>
            <h2>Staff Accounts</h2>
            {!mutationsSupported ? <Badge tone="neutral">Mutations unavailable</Badge> : null}
          </div>
          {loading ? (
            <LoadingState label="Loading staff directory…" rows={4} />
          ) : unavailable ? (
            <EmptyState
              icon={Users}
              title="Staff directory unavailable"
              description="Staff account lifecycle APIs are not connected yet. Review the proposed Roles & Permission Matrix tab."
            />
          ) : error ? (
            <ErrorState title="Could not load staff directory" message={error} onRetry={reload} />
          ) : (
            <>
              <div
                className={`${styles.tableWrap} ${styles.staffTableWrap}`}
                tabIndex={0}
                role="region"
                aria-label="Staff accounts table"
              >
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Staff member</th>
                      <th scope="col">Assigned role</th>
                      <th scope="col">Account status</th>
                      <th scope="col">Invitation</th>
                      <th scope="col">Last activity</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff.map((member) => {
                      const stBadge = STATUS_BADGE[member.status] || {
                        label: member.status,
                        tone: 'neutral',
                      };
                      const invBadge = INVITE_BADGE[member.invitationStatus] || {
                        label: member.invitationStatus || 'Unavailable',
                        tone: 'neutral',
                      };
                      return (
                        <tr key={member.id}>
                          <td>
                            <div className={styles.staffCell}>
                              <span className={styles.avatar} aria-hidden="true">
                                {initialsForName(member.fullName)}
                              </span>
                              <div>
                                <strong>{member.fullName}</strong>
                                {member.isCurrentOperator ? (
                                  <span className={styles.subMeta}> · Current session</span>
                                ) : null}
                                <div className={styles.subMeta}>{member.identifier}</div>
                              </div>
                            </div>
                          </td>
                          <td>{roleLabel(member.role)}</td>
                          <td>
                            <Badge tone={stBadge.tone}>{stBadge.label}</Badge>
                          </td>
                          <td>
                            <Badge tone={invBadge.tone}>{invBadge.label}</Badge>
                          </td>
                          <td className={styles.tabular}>
                            {member.lastActivityAt
                              ? formatDateTime(member.lastActivityAt)
                              : 'Unavailable'}
                          </td>
                          <td>
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                                onClick={() => {
                                  setRoleTarget(member);
                                  setNextRole(member.role);
                                }}
                              >
                                Change role
                              </button>
                              <button
                                type="button"
                                className={`${ui.btnSecondary} ${ui.btnSm}`}
                                disabled={!mutationsSupported || busy}
                                onClick={() =>
                                  setConfirmAction({
                                    type: 'toggle_status',
                                    member,
                                    nextStatus: member.status === 'active' ? 'inactive' : 'active',
                                    title:
                                      member.status === 'active'
                                        ? `Deactivate ${member.fullName}?`
                                        : `Activate ${member.fullName}?`,
                                    message:
                                      member.status === 'active'
                                        ? 'Deactivating revokes active admin sessions. The last active Store Owner cannot be deactivated.'
                                        : 'Restores administrator sign-in access for this account.',
                                    confirmLabel:
                                      member.status === 'active' ? 'Deactivate' : 'Activate',
                                    tone: member.status === 'active' ? 'danger' : 'primary',
                                  })
                                }
                              >
                                {member.status === 'active' ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className={styles.mobileCards} aria-label="Staff accounts list">
                {staff.map((member) => {
                  const stBadge = STATUS_BADGE[member.status] || {
                    label: member.status,
                    tone: 'neutral',
                  };
                  return (
                    <li className={styles.mobileCard} key={member.id}>
                      <div className={styles.mobileCardTop}>
                        <div className={styles.staffCell}>
                          <span className={styles.avatar} aria-hidden="true">
                            {initialsForName(member.fullName)}
                          </span>
                          <div>
                            <strong>{member.fullName}</strong>
                            <div className={styles.subMeta}>{member.identifier}</div>
                            <div className={styles.subMeta}>{roleLabel(member.role)}</div>
                          </div>
                        </div>
                        <Badge tone={stBadge.tone}>{stBadge.label}</Badge>
                      </div>
                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          className={`${ui.btnSecondary} ${ui.btnSm}`}
                          onClick={() => {
                            setRoleTarget(member);
                            setNextRole(member.role);
                          }}
                        >
                          Change role
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      ) : null}

      {tab === 'roles' ? (
        <section className={styles.panel} aria-label="Proposed roles and permission matrix">
          <div className={styles.panelHead}>
            <h2>Proposed Roles & Permission Matrix</h2>
            <Badge tone="info">Proposed for owner approval</Badge>
          </div>
          <div className={styles.roleCards}>
            {roles.map((role) => (
              <div className={styles.roleCard} key={role.id}>
                <strong>{role.label}</strong>
                <p>{role.summary}</p>
              </div>
            ))}
          </div>
          <div
            className={styles.tableWrap}
            tabIndex={0}
            role="region"
            aria-label="Permission matrix table"
          >
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Capability</th>
                  {roles.map((role) => (
                    <th scope="col" key={role.id}>
                      {role.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_CAPABILITIES.map((cap) => (
                  <tr key={cap.id}>
                    <td>
                      <strong>{cap.label}</strong>
                    </td>
                    {roles.map((role) => {
                      const permissions = data?.roleMatrix?.[role.id] ?? [];
                      const level = business.isIntegrated
                        ? permissions.includes(cap.id + ':write')
                          ? 'manage'
                          : permissions.includes(cap.id + ':read')
                            ? 'view'
                            : 'none'
                        : PROPOSED_ROLE_MATRIX[role.id]?.[cap.id] || 'none';
                      return (
                        <td key={role.id}>
                          {level === 'manage' ? (
                            <span className={`${styles.matrixPill} ${styles.matrixManage}`}>
                              <Check size={12} aria-hidden="true" />
                              Manage
                            </span>
                          ) : level === 'view' ? (
                            <span className={`${styles.matrixPill} ${styles.matrixView}`}>
                              <Eye size={12} aria-hidden="true" />
                              View
                            </span>
                          ) : (
                            <span className={`${styles.matrixPill} ${styles.matrixNone}`}>
                              <Minus size={12} aria-hidden="true" />
                              No access
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === 'invitations' ? (
        <section className={styles.panel} aria-label="Pending staff invitations">
          <div className={styles.panelHead}>
            <h2>Pending Invitations</h2>
            {!mutationsSupported ? <Badge tone="neutral">Mutations unavailable</Badge> : null}
          </div>
          {loading ? (
            <LoadingState label="Loading invitations…" rows={3} />
          ) : unavailable ? (
            <EmptyState
              icon={Mail}
              title="Invitations unavailable"
              description="Staff invitation APIs require approved backend lifecycle contracts."
            />
          ) : invitations.length === 0 ? (
            <EmptyState
              icon={Mail}
              title={business.isIntegrated ? 'Invitations unavailable' : 'No pending invitations'}
              description={
                business.isIntegrated
                  ? 'Staff invitations require an approved identity policy.'
                  : 'New staff invitations will appear here until accepted or revoked.'
              }
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Invitee</th>
                    <th scope="col">Proposed role</th>
                    <th scope="col">Status</th>
                    <th scope="col">Expires</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((inv) => (
                    <tr key={inv.id}>
                      <td>
                        <strong>{inv.fullName}</strong>
                        <div className={styles.subMeta}>{inv.identifier}</div>
                      </td>
                      <td>{getProposedRoleLabel(inv.role)}</td>
                      <td>
                        <Badge tone="info">Pending</Badge>
                      </td>
                      <td className={styles.tabular}>{formatDateTime(inv.expiresAt)}</td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={!mutationsSupported || busy}
                            onClick={() =>
                              setConfirmAction({
                                type: 'resend_invite',
                                invite: inv,
                                title: `Resend invitation to ${inv.fullName}?`,
                                message:
                                  'Resending revokes the previous setup token and issues a fresh expiring invitation link.',
                                confirmLabel: 'Resend invitation',
                              })
                            }
                          >
                            Resend
                          </button>
                          <button
                            type="button"
                            className={`${ui.btnSecondary} ${ui.btnSm}`}
                            disabled={!mutationsSupported || busy}
                            onClick={() =>
                              setConfirmAction({
                                type: 'revoke_invite',
                                invite: inv,
                                title: `Revoke invitation for ${inv.fullName}?`,
                                message: 'The invitation setup link will immediately stop working.',
                                confirmLabel: 'Revoke invitation',
                                tone: 'danger',
                              })
                            }
                          >
                            Revoke
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {tab === 'audit' ? (
        <section className={styles.panel} aria-label="Access audit history">
          <div className={styles.panelHead}>
            <h2>Access History</h2>
          </div>
          {loading ? (
            <LoadingState label="Loading access history…" rows={4} />
          ) : unavailable ? (
            <EmptyState
              icon={History}
              title="Access history unavailable"
              description="Audit trail endpoints are not connected yet."
            />
          ) : audit.length === 0 ? (
            <EmptyState icon={History} title="No access events recorded" />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Event</th>
                    <th scope="col">Summary</th>
                    <th scope="col">Actor</th>
                    <th scope="col">Target</th>
                    <th scope="col">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <Badge tone="neutral">{ev.action}</Badge>
                      </td>
                      <td>{ev.summary}</td>
                      <td>{ev.actor}</td>
                      <td>{ev.target}</td>
                      <td className={styles.tabular}>{formatDateTime(ev.occurredAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {pageMeta?.totalPages > 1 ? (
        <nav aria-label="Access result pages">
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={pageMeta.page <= 1}
            onClick={() => movePage(pageMeta.page - 1)}
          >
            Previous page
          </button>{' '}
          Page {pageMeta.page} of {pageMeta.totalPages}{' '}
          <button
            type="button"
            className={ui.btnSecondary}
            disabled={!pageMeta.hasNextPage}
            onClick={() => movePage(pageMeta.page + 1)}
          >
            Next page
          </button>
        </nav>
      ) : null}
      <Modal
        open={inviteOpen}
        title="Invite staff member"
        onClose={() => !busy && setInviteOpen(false)}
        footer={
          <>
            <button
              type="button"
              className={ui.btnSecondary}
              onClick={() => setInviteOpen(false)}
              disabled={busy}
            >
              Close
            </button>
            <button
              type="submit"
              form="invite-staff-form"
              className={ui.btn}
              disabled={!mutationsSupported || busy}
            >
              {busy ? 'Sending…' : 'Send invitation'}
            </button>
          </>
        }
      >
        <form id="invite-staff-form" className={styles.modalStack} onSubmit={handleInviteSubmit}>
          {!mutationsSupported ? (
            <NoticeBanner tone="warning">
              <LockKeyhole size={14} aria-hidden="true" /> Staff invitations remain unavailable
              until backend RBAC and identity lifecycle contracts are implemented.
            </NoticeBanner>
          ) : null}
          <div className={styles.field}>
            <label htmlFor="invite-name">Full name</label>
            <input
              id="invite-name"
              className={ui.input}
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm((prev) => ({ ...prev, fullName: e.target.value }))}
              placeholder="Full name"
              required
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="invite-id">Email or username</label>
            <input
              id="invite-id"
              className={ui.input}
              value={inviteForm.identifier}
              onChange={(e) => setInviteForm((prev) => ({ ...prev, identifier: e.target.value }))}
              placeholder="staff@ayra.example"
              required
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="invite-role">Proposed role</label>
            <select
              id="invite-role"
              className={ui.select}
              value={inviteForm.role}
              onChange={(e) => setInviteForm((prev) => ({ ...prev, role: e.target.value }))}
            >
              {PROPOSED_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(roleTarget)}
        title={roleTarget ? `Role assignment — ${roleTarget.fullName}` : 'Assign role'}
        onClose={() => !busy && setRoleTarget(null)}
        footer={
          <>
            <button
              type="button"
              className={ui.btnSecondary}
              onClick={() => setRoleTarget(null)}
              disabled={busy}
            >
              Close
            </button>
            <button
              type="submit"
              form="assign-role-form"
              className={ui.btn}
              disabled={!mutationsSupported || busy}
            >
              {busy ? 'Saving…' : 'Save role'}
            </button>
          </>
        }
      >
        <form id="assign-role-form" className={styles.modalStack} onSubmit={handleRoleSave}>
          {!mutationsSupported ? (
            <NoticeBanner tone="warning">
              <LockKeyhole size={14} aria-hidden="true" /> Role changes remain unavailable until
              backend RBAC contracts are implemented. Last active Store Owner protection is enforced
              server-side.
            </NoticeBanner>
          ) : null}
          <div className={styles.field}>
            <label htmlFor="assign-role-select">Assigned role</label>
            <select
              id="assign-role-select"
              className={ui.select}
              value={nextRole}
              onChange={(e) => setNextRole(e.target.value)}
            >
              {PROPOSED_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Confirm'}
        confirmTone={confirmAction?.tone || 'primary'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
