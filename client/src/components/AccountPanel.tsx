import React, { useEffect, useState } from 'react';
import type { LoginPreviewResponse, ProfileSyncPayload } from '@tank-war/shared';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import clsx from 'clsx';
import { accountApi } from '../accountApi';
import { safeSessionRemove } from '../storage';
import { BlueprintDialog } from './ui/BlueprintOverlay';
import { HoldConfirmButton } from './ui/HoldConfirmButton';

export type AccountSyncState = 'syncing' | 'synced' | 'guest_pending' | 'offline';

interface AccountPanelProps {
  open: boolean;
  onClose: () => void;
  profile: ProfileSyncPayload | null;
  syncState: AccountSyncState;
  lastSyncedAt: number | null;
  currentDisplayName: string;
  initialResetToken?: string | null;
  onProfileUpdated: (profile: ProfileSyncPayload | null) => void;
}

type PanelMode = 'login' | 'register' | 'forgot' | 'reset' | 'manage';

export const AccountPanel: React.FC<AccountPanelProps> = ({
  open,
  onClose,
  profile,
  syncState,
  lastSyncedAt,
  currentDisplayName,
  initialResetToken = null,
  onProfileUpdated,
}) => {
  const isRegistered = profile?.kind === 'registered';
  const [mode, setMode] = useState<PanelMode>(() =>
    initialResetToken ? 'reset' : isRegistered ? 'manage' : 'register',
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [bindEmailPwd, setBindEmailPwd] = useState('');
  const [changePwdCurrent, setChangePwdCurrent] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken ?? '');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [mergeConfirm, setMergeConfirm] = useState<LoginPreviewResponse | null>(null);
  const [justRegisteredPromptEmail, setJustRegisteredPromptEmail] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialResetToken) {
      setResetToken(initialResetToken);
      setMode('reset');
      setFeedback(null);
    } else if (isRegistered && mode !== 'manage' && mode !== 'reset' && !justRegisteredPromptEmail) {
      setMode('manage');
    }
  }, [open, initialResetToken, isRegistered]);

  const usernameValid = /^[a-zA-Z0-9_]{3,24}$/.test(username);
  const registerPwdValid = password.length >= 8;
  const newPwdValid = newPassword.length >= 8;

  const effectiveMode: PanelMode =
    mode === 'reset'
      ? 'reset'
      : isRegistered && mode !== 'manage' && !justRegisteredPromptEmail
        ? 'manage'
        : mode;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await accountApi.register({
        username,
        password,
        displayName: currentDisplayName,
        rememberMe,
      });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.message || '注册失败' });
      } else {
        onProfileUpdated(res.profile ?? null);
        setPassword('');
        setJustRegisteredPromptEmail(true);
        setMode('manage');
        setFeedback({ kind: 'ok', text: res.message || '注册成功，已保留全部游客进度！' });
      }
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，请稍后重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    setMergeConfirm(null);
    try {
      const res = await accountApi.loginPreview({ username, password, rememberMe });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.message || '登录失败' });
      } else if (res.requiresConfirm) {
        setMergeConfirm(res);
      } else {
        onProfileUpdated(res.profile ?? null);
        setPassword('');
        setMode('manage');
        setFeedback({ kind: 'ok', text: '登录成功，已同步云端收藏与搭配' });
      }
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，请稍后重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmMergeLogin = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await accountApi.loginConfirm({ username, password, rememberMe });
      if (!res.ok) {
        setFeedback({ kind: 'err', text: res.message || '合并登录失败' });
      } else {
        onProfileUpdated(res.profile ?? null);
        setMergeConfirm(null);
        setPassword('');
        setMode('manage');
        const addedP = res.mergedPosters?.length ?? 0;
        const addedB = res.mergedBoards?.length ?? 0;
        const mergeSummary =
          addedP + addedB > 0
            ? `已登录并补齐 ${addedP} 张海报、${addedB} 块棋盘（原账号战绩与搭配未改动）`
            : '已登录并同步原账号云端档案';
        setFeedback({ kind: 'ok', text: mergeSummary });
      }
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，双方数据未变动，请重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async (allDevices: boolean) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = allDevices ? await accountApi.logoutAll() : await accountApi.logout();
      safeSessionRemove('tankwar_session');
      onProfileUpdated(null);
      setMode('login');
      setJustRegisteredPromptEmail(false);
      setFeedback({ kind: 'ok', text: res.message || '已退出登录' });
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，退出失败，请重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await accountApi.changePassword(changePwdCurrent, newPassword);
      setFeedback({ kind: res.ok ? 'ok' : 'err', text: res.message || (res.ok ? '已更新密码' : '更新失败') });
      if (res.ok) {
        setChangePwdCurrent('');
        setNewPassword('');
      }
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，密码更新失败，请稍后重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleBindEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await accountApi.bindEmail(bindEmailPwd, emailInput);
      if (res.profile) onProfileUpdated(res.profile);
      setFeedback({ kind: res.ok ? 'ok' : 'err', text: res.message || '操作完成' });
      if (res.ok) {
        setBindEmailPwd('');
        setEmailInput('');
        setJustRegisteredPromptEmail(false);
      }
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，邮箱绑定请求失败，请稍后重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await accountApi.forgotPassword(forgotIdentifier);
      setFeedback({ kind: res.ok ? 'ok' : 'err', text: res.message || '已提交找回请求' });
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，找回请求发送失败，请稍后重试' });
    } finally {
      setBusy(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await accountApi.resetPassword(resetToken, newPassword);
      setFeedback({ kind: res.ok ? 'ok' : 'err', text: res.message || '操作完成' });
      if (res.ok) {
        setNewPassword('');
        setResetToken('');
        onProfileUpdated(null);
        setMode('login');
      }
    } catch {
      setFeedback({ kind: 'err', text: '网络异常，重置密码失败，请稍后重试' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <BlueprintDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      ariaLabel="轻量账号与云端收藏"
      className="account-modal-card"
    >
      <div className="cosmetic-modal-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 16 }}>轻量账号与云端收藏</strong>
              <span className={clsx('sync-pill', syncState)}>
                {syncState === 'synced' ? (
                  <>
                    <Cloud size={12} /> {isRegistered ? '云端已同步' : '游客已建档'}
                  </>
                ) : syncState === 'guest_pending' ? (
                  <>
                    <Cloud size={12} /> 开局前自动建档
                  </>
                ) : syncState === 'syncing' ? (
                  '同步中…'
                ) : (
                  <>
                    <CloudOff size={12} /> 当前离线（不保存）
                  </>
                )}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {isRegistered
                ? `已登录账号：${profile.username}${lastSyncedAt ? ` · 最近同步 ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}`
                : syncState === 'offline'
                  ? '当前无法连接存档服务，对局仅作临时游玩，战绩与收藏不会被保存'
                  : profile
                    ? '本浏览器游客档案已就绪（胜场与收藏会自动保存；注册正式账号可跨设备保留全部进度）'
                    : '尚未建档，点击开局或修改搭配前会自动为你创建本浏览器游客档案'}
            </div>
          </div>
          <button type="button" className="rules-close-btn" onClick={onClose} aria-label="关闭账号面板">
            <X size={18} />
          </button>
        </div>

        {feedback && (
          <div className={`account-feedback ${feedback.kind}`} role="status">
            {feedback.text}
          </div>
        )}

        {/* Guest Mode Switcher: Register (keep ALL) vs Login (union cosmetics ONLY) */}
        {!isRegistered && effectiveMode !== 'reset' && (
          <div className="rules-tabs" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`rules-tab-btn ${effectiveMode === 'register' ? 'active' : ''}`}
              onClick={() => {
                setMode('register');
                setMergeConfirm(null);
                setFeedback(null);
              }}
            >
              注册新账号 · 保留全部进度
            </button>
            <button
              type="button"
              className={`rules-tab-btn ${effectiveMode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setMergeConfirm(null);
                setFeedback(null);
              }}
            >
              登录已有账号 · 只补齐外观
            </button>
          </div>
        )}

        {/* REGISTER FORM */}
        {!isRegistered && effectiveMode === 'register' && (
          <form className="account-form" onSubmit={handleRegister}>
            <div className="account-hint-box">
              注册新账号会<strong>完整保留</strong>当前游客的全部胜场、成就、未完成进度、海报、棋盘与当前搭配。
              <br />
              游戏里显示你的昵称，登录用户名仅自己可见。
            </div>

            <label className="account-field">
              <span>登录用户名（3~24 位字母/数字/下划线）</span>
              <input
                type="text"
                autoComplete="username"
                required
                minLength={3}
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="例如 commander_01"
              />
              {username.length > 0 && (
                <span className={clsx('account-field-hint', usernameValid ? 'ok' : 'warn')}>
                  {usernameValid
                    ? '✓ 格式符合要求'
                    : username.length < 3
                      ? `还需至少 ${3 - username.length} 个字符`
                      : '仅支持英文字母、数字和下划线 _'}
                </span>
              )}
            </label>

            <label className="account-field">
              <span>密码（至少 8 位，支持密码管理器粘贴）</span>
              <div className="account-pwd-wrap">
                <input
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请设置强口令"
                />
                <button
                  type="button"
                  className="account-eye-btn"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                >
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {password.length > 0 && (
                <span className={clsx('account-field-hint', registerPwdValid ? 'ok' : 'warn')}>
                  {registerPwdValid
                    ? `✓ 密码长度已达标（${password.length} 位）`
                    : `密码还差 ${8 - password.length} 位`}
                </span>
              )}
            </label>

            <label className="account-checkbox">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>在此设备保持登录（公共电脑请取消勾选）</span>
            </label>

            <button type="submit" className="btn btn-primary" disabled={busy}>
              <UserCheck size={16} /> {busy ? '正在注册同步…' : '创建账号并保留当前进度'}
            </button>
          </form>
        )}

        {/* LOGIN FORM + MERGE CONFIRMATION */}
        {!isRegistered && effectiveMode === 'login' && !mergeConfirm && (
          <form className="account-form" onSubmit={handleLoginSubmit}>
            <div className="account-hint-box">
              登录已有账号仅把游客已解锁的海报/棋盘做<strong>并集补齐</strong>，原账号的战绩、成就和当前搭配<strong>保持不变</strong>。
            </div>

            <label className="account-field">
              <span>登录用户名</span>
              <input
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="输入登录用户名"
              />
            </label>

            <label className="account-field">
              <span>密码</span>
              <div className="account-pwd-wrap">
                <input
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="输入账号密码"
                />
                <button
                  type="button"
                  className="account-eye-btn"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? '隐藏密码' : '显示密码'}
                >
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="account-checkbox">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>在此设备保持登录</span>
              </label>
              <button
                type="button"
                className="account-link-btn"
                onClick={() => {
                  setMode('forgot');
                  setFeedback(null);
                }}
              >
                忘记密码？
              </button>
            </div>

            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? '正在验证…' : '登录并同步云档'}
            </button>
          </form>
        )}

        {/* SECTION 7.3 MERGE CONFIRMATION DIALOG */}
        {!isRegistered && effectiveMode === 'login' && mergeConfirm && (
          <div className="account-merge-confirm">
            <h4>确认登录「{mergeConfirm.targetUsername}」</h4>
            <p>
              {mergeConfirm.newPostersToMerge.length + mergeConfirm.newBoardsToMerge.length > 0
                ? `将为 ${mergeConfirm.targetUsername} 新增 ${mergeConfirm.newPostersToMerge.length} 张海报、${mergeConfirm.newBoardsToMerge.length} 块棋盘。原账号的战绩和当前搭配保持不变。`
                : `当前游客暂无新外观需要补齐，登录后将直接加载 ${mergeConfirm.targetUsername} 的云端档案。`}
            </p>
            {(mergeConfirm.guestUnmergedProgress.winsTotal > 0 ||
              mergeConfirm.guestUnmergedProgress.awardsCount > 0 ||
              mergeConfirm.guestUnmergedProgress.featsCount > 0) && (
              <div className="account-warn-box">
                注意：游客胜场（{mergeConfirm.guestUnmergedProgress.winsTotal} 冠）与成就进度不会转入老账号；如想完整保留当前游客全部进度，请返回并选择「注册新账号」。
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => setMergeConfirm(null)}
              >
                返回游客
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={handleConfirmMergeLogin}
              >
                {busy ? '正在合并…' : '确认并登录'}
              </button>
            </div>
          </div>
        )}

        {/* FORGOT PASSWORD */}
        {!isRegistered && effectiveMode === 'forgot' && (
          <form className="account-form" onSubmit={handleForgot}>
            <div className="account-hint-box">
              仅已绑定并完成验证的找回邮箱可接收 15 分钟单次重置链接。未绑定邮箱时无法通过邮件找回（昵称、房间码、收藏兑换码均不能作为归属证明）。
            </div>
            <label className="account-field">
              <span>登录用户名或已验证邮箱</span>
              <input
                type="text"
                required
                value={forgotIdentifier}
                onChange={(e) => setForgotIdentifier(e.target.value)}
                placeholder="输入用户名或绑定邮箱"
              />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setMode('login')}>
                返回登录
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: 1 }}>
                {busy ? '发送中…' : '发送重置邮件'}
              </button>
            </div>
          </form>
        )}

        {/* RESET PASSWORD TOKEN FORM */}
        {effectiveMode === 'reset' && (
          <form className="account-form" onSubmit={handleResetConfirm}>
            <div className="account-hint-box">请设置新密码（重置成功后所有旧设备登录将自动失效）。</div>
            <label className="account-field">
              <span>新密码（至少 8 位）</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="输入新的强密码"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <KeyRound size={15} /> {busy ? '提交中…' : '确认重置密码'}
            </button>
          </form>
        )}

        {/* SIGNED-IN ACCOUNT MANAGEMENT */}
        {isRegistered && effectiveMode === 'manage' && (
          <div className="account-manage-stack">
            {justRegisteredPromptEmail && (
              <div className="account-hint-box" style={{ borderColor: '#10b981' }}>
                <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                账号已建好！可顺手绑定一个找回邮箱（可选），方便日后忘记密码时找回。
              </div>
            )}

            <div className="account-info-card">
              <div>
                <strong>登录用户名：</strong>
                <span className="mono-num">{profile.username}</span>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 6 }}>（仅自己可见）</span>
              </div>
              <div>
                <strong>找回邮箱：</strong>
                {profile.email ? (
                  <span>
                    {profile.email} {profile.emailVerified ? '（已验证）' : '（待验证）'}
                  </span>
                ) : (
                  <span style={{ color: '#b45309' }}>未绑定（忘记密码后无法通过邮件找回）</span>
                )}
              </div>
              {profile.pendingEmail && (
                <div style={{ fontSize: 11.5, color: '#0284c7' }}>
                  待验证新邮箱：{profile.pendingEmail}（验证完成前原邮箱仍有效）
                </div>
              )}
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                云端进度：累计夺冠 {profile.stats.winsTotal} 场 · 已收集海报 {profile.ownedPosters.length} 张 · 棋盘{' '}
                {profile.ownedBoards.length} 块
              </div>
            </div>

            {/* Bind / Replace Email */}
            <form className="account-subform" onSubmit={handleBindEmail}>
              <div className="account-subform-title">
                <Mail size={14} /> {profile.email ? '更换找回邮箱' : '绑定找回邮箱（可选）'}
              </div>
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="输入新邮箱地址"
              />
              <input
                type="password"
                required
                value={bindEmailPwd}
                onChange={(e) => setBindEmailPwd(e.target.value)}
                placeholder="请输入当前密码确认本人操作"
              />
              <button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>
                发送验证链接
              </button>
            </form>

            {/* Change Password */}
            <form className="account-subform" onSubmit={handleChangePassword}>
              <div className="account-subform-title">
                <ShieldCheck size={14} /> 修改登录密码
              </div>
              <input
                type="password"
                required
                value={changePwdCurrent}
                onChange={(e) => setChangePwdCurrent(e.target.value)}
                placeholder="当前密码"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="新密码（至少 8 位）"
              />
              {newPassword.length > 0 && (
                <span className={clsx('account-field-hint', newPwdValid ? 'ok' : 'warn')}>
                  {newPwdValid ? '✓ 新密码长度已达标' : `还差 ${8 - newPassword.length} 位`}
                </span>
              )}
              <button type="submit" className="btn btn-secondary btn-sm" disabled={busy}>
                更新密码
              </button>
            </form>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={() => handleLogout(false)}
              >
                <LogOut size={14} /> 退出本机
              </button>
              <HoldConfirmButton
                className="btn btn-danger btn-sm"
                disabled={busy}
                label="长按退出所有设备"
                holdingLabel="正在全端登出…"
                hint="请长按 1 秒以踢出全部设备登录"
                onConfirm={() => void handleLogout(true)}
              />
            </div>
          </div>
        )}
    </BlueprintDialog>
  );
};
