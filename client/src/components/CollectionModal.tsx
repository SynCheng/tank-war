import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BOARD_CATALOG,
  DEFAULT_BOARD_ID,
  DEFAULT_POSTER_ID,
  getBoardOrDefault,
  getPosterOrDefault,
  getUnlockProgressText,
  MAZES,
  POSTER_CATALOG,
  type PosterCategory,
  type ProfileSyncPayload,
  type ProgressStatsSnapshot,
} from '@tank-war/shared';
import { Check, Gift, Image as ImageIcon, Layers, Lock, Sparkles, X } from 'lucide-react';
import clsx from 'clsx';
import { accountApi } from '../accountApi';
import {
  computeBoardViewport,
  drawStaticBoardBackdrop,
  getBoardMotionDisabled,
  getForceClassicBoard,
  setBoardMotionDisabled,
  setForceClassicBoard,
} from '../game/arena/boardRenderer';
import { PosterAvatar } from './PosterAvatar';
import { BlueprintDialog } from './ui/BlueprintOverlay';

const DEFAULT_STATS: ProgressStatsSnapshot = {
  winsTotal: 0,
  roundWinsTotal: 0,
  capturesTotal: 0,
  earnedAwards: [],
  earnedFeats: [],
};

interface CollectionModalProps {
  open: boolean;
  onClose: () => void;
  profile: ProfileSyncPayload | null;
  equippedPosterId: string;
  equippedBoardId: string;
  currentDisplayName: string;
  onProfileUpdated: (profile: ProfileSyncPayload) => void;
  onEquippedChanged: (posterId: string, boardId: string) => void;
}

/**
 * Interactive maze clarity preview canvas inside Collection -> Boards tab (Section 6.1):
 * Lets players compare all 8 board backgrounds underneath a real sample maze with walls, tanks & projectiles!
 */
const BoardClarityPreviewCanvas: React.FC<{ boardId: string; classicOnly: boolean }> = ({
  boardId,
  classicOnly,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgTick, setImgTick] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maze = MAZES[0]; // #1 十字回廊
    const layout = computeBoardViewport(maze);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(layout.totalWidth * dpr);
    canvas.height = Math.round(layout.totalHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStaticBoardBackdrop(ctx, maze, layout, boardId, () => setImgTick((n) => n + 1));

    ctx.save();
    ctx.translate(layout.offsetX, layout.offsetY);

    // Draw maze walls
    ctx.strokeStyle = '#3A3D42';
    ctx.lineWidth = 6;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (const w of maze.walls) {
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
    }
    ctx.stroke();

    // Sample checkpoint, tank silhouettes, and ricochet bullet for clarity testing
    ctx.strokeStyle = '#D97706';
    ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(maze.width / 2, maze.height / 2, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const sampleTanks = [
      { x: 160, y: 160, color: '#2563EB', angle: 0.4 },
      { x: maze.width - 160, y: maze.height - 160, color: '#E11D48', angle: -2.6 },
    ];
    for (const tk of sampleTanks) {
      ctx.save();
      ctx.translate(tk.x, tk.y);
      ctx.rotate(tk.angle);
      ctx.fillStyle = tk.color;
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-12, -10, 24, 20, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, -2.5, 16, 5);
      ctx.restore();
    }

    // Sample ricochet tracer
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#D9440D';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(180, 168);
    ctx.lineTo(360, 66);
    ctx.lineTo(480, 240);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#D9440D';
    ctx.beginPath();
    ctx.arc(480, 240, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }, [boardId, classicOnly, imgTick]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        aspectRatio: '16 / 9',
        borderRadius: 10,
        border: '1px solid var(--border-strong)',
        display: 'block',
      }}
    />
  );
};

export const CollectionModal: React.FC<CollectionModalProps> = ({
  open,
  onClose,
  profile,
  equippedPosterId,
  equippedBoardId,
  currentDisplayName,
  onProfileUpdated,
  onEquippedChanged,
}) => {
  const [tab, setTab] = useState<'poster' | 'board'>('poster');
  const [posterCat, setPosterCat] = useState<'all' | PosterCategory>('all');
  const [selectedPosterId, setSelectedPosterId] = useState(equippedPosterId || DEFAULT_POSTER_ID);
  const [selectedBoardId, setSelectedBoardId] = useState(equippedBoardId || DEFAULT_BOARD_ID);
  const [redeemInput, setRedeemInput] = useState('');
  const [redeemMsg, setRedeemMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [motionOff, setMotionOff] = useState(() => getBoardMotionDisabled());
  const [classicOnly, setClassicOnly] = useState(() => getForceClassicBoard());

  useEffect(() => {
    if (open) {
      setSelectedPosterId(equippedPosterId || DEFAULT_POSTER_ID);
      setSelectedBoardId(equippedBoardId || DEFAULT_BOARD_ID);
      setRedeemMsg(null);
    }
  }, [open, equippedPosterId, equippedBoardId]);

  const ownedPosters = useMemo(
    () => new Set(profile?.ownedPosters ?? [DEFAULT_POSTER_ID]),
    [profile?.ownedPosters],
  );
  const ownedBoards = useMemo(
    () => new Set(profile?.ownedBoards ?? [DEFAULT_BOARD_ID]),
    [profile?.ownedBoards],
  );
  const stats = profile?.stats ?? DEFAULT_STATS;

  const activePoster = getPosterOrDefault(selectedPosterId);
  const activeBoard = getBoardOrDefault(selectedBoardId);
  const canEquipPoster = ownedPosters.has(activePoster.id);
  const canEquipBoard = ownedBoards.has(activeBoard.id);
  const posterProg = getUnlockProgressText(activePoster.unlock, stats);
  const boardProg = getUnlockProgressText(activeBoard.unlock, stats);

  const visiblePosters =
    posterCat === 'all'
      ? POSTER_CATALOG
      : POSTER_CATALOG.filter((p) => p.category === posterCat);

  const handleSaveLoadout = async () => {
    if (!canEquipPoster || !canEquipBoard) return;
    setSaving(true);
    setRedeemMsg(null);
    try {
      const res = await accountApi.equipCosmetics({
        posterId: activePoster.id,
        boardId: activeBoard.id,
        displayName: currentDisplayName,
        expectedVersion: profile?.profileVersion,
      });
      if (res.profile) {
        onProfileUpdated(res.profile);
      }
      if (res.ok) {
        onEquippedChanged(activePoster.id, activeBoard.id);
        setRedeemMsg({ kind: 'ok', text: '搭配已保存并同步，下局直接生效！' });
      } else if (res.conflict) {
        setRedeemMsg({ kind: 'err', text: res.message || '其他设备已更新搭配，已自动刷新' });
      } else if (res.message?.includes('暂未绑定') || res.message?.includes('服务响应异常')) {
        // Fallback local save ONLY if server DB is offline/unavailable
        onEquippedChanged(activePoster.id, activeBoard.id);
        setRedeemMsg({ kind: 'err', text: res.message || '云端同步暂不可用，已保存在本机' });
      } else {
        setRedeemMsg({ kind: 'err', text: res.message || '外观保存失败，请先确认已解锁' });
      }
    } catch {
      onEquippedChanged(activePoster.id, activeBoard.id);
      setRedeemMsg({ kind: 'err', text: '网络波动，已暂存本机搭配' });
    } finally {
      setSaving(false);
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redeemInput.trim()) return;
    setSaving(true);
    setRedeemMsg(null);
    try {
      const res = await accountApi.redeemCode(redeemInput.trim(), currentDisplayName);
      if (res.profile) {
        onProfileUpdated(res.profile);
      }
      setRedeemMsg({ kind: res.ok ? 'ok' : 'err', text: res.message });
      if (res.ok) {
        setRedeemInput('');
      }
    } catch {
      setRedeemMsg({ kind: 'err', text: '网络异常，请稍后重试' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <BlueprintDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      ariaLabel="收藏馆 · 海报与棋盘背景"
      className="collection-modal-sheet"
    >
      <div className="cosmetic-modal-head">
          <div>
            <strong style={{ fontSize: 18 }}>收藏馆 · 海报与棋盘背景</strong>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              海报全房展示 · 棋盘仅自己视野生效，迷宫碰撞 100% 一致 · 游客同样支持解锁、试搭与兑换
            </div>
          </div>
          <button type="button" className="rules-close-btn" onClick={onClose} aria-label="关闭收藏馆">
            <X size={18} />
          </button>
        </div>

        {/* Shared Tabs + Unified Redeem Code Bar */}
        <div className="collection-top-bar">
          <div className="rules-tabs" style={{ margin: 0 }}>
            <button
              type="button"
              className={`rules-tab-btn ${tab === 'poster' ? 'active' : ''}`}
              onClick={() => setTab('poster')}
            >
              <ImageIcon size={14} /> 海报 ({ownedPosters.size}/{POSTER_CATALOG.length})
            </button>
            <button
              type="button"
              className={`rules-tab-btn ${tab === 'board' ? 'active' : ''}`}
              onClick={() => setTab('board')}
            >
              <Layers size={14} /> 棋盘 ({ownedBoards.size}/{BOARD_CATALOG.length})
            </button>
          </div>

          <form className="redeem-inline-form" onSubmit={handleRedeem}>
            <Gift size={14} color="#d9440d" />
            <input
              type="text"
              value={redeemInput}
              onChange={(e) => setRedeemInput(e.target.value)}
              placeholder="输入统一兑换码（可重复补齐上新）"
              aria-label="收藏兑换码"
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !redeemInput.trim()}>
              兑换
            </button>
          </form>
        </div>

        {redeemMsg && (
          <div className={`account-feedback ${redeemMsg.kind}`} role="status" style={{ marginBottom: 10 }}>
            {redeemMsg.text}
          </div>
        )}

        <div className="collection-main-grid">
          {/* Left: Interactive Preview & Loadout Save */}
          <div className="collection-preview-pane">
            {tab === 'poster' ? (
              <>
                <div className="collection-poster-stage">
                  <img
                    src={activePoster.imageUrl}
                    alt={activePoster.name}
                    decoding="async"
                    style={{ objectPosition: `50% ${activePoster.avatarCropY}%` }}
                  />
                  <div className="collection-avatar-inset">
                    <span style={{ fontSize: 10, color: '#cbd5e1' }}>头像裁切</span>
                    <PosterAvatar
                      posterId={activePoster.id}
                      name={currentDisplayName}
                      color={activePoster.accentColor}
                      size={44}
                    />
                  </div>
                </div>
                <div className="collection-meta-box">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{activePoster.name}</strong>
                    <span className="mutator-tag">{activePoster.categoryLabel}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{activePoster.subtitle}</div>
                  {!canEquipPoster && <progress className="unlock-progress" aria-label={posterProg.text} value={posterProg.current} max={posterProg.target} />}
                  <div className="collection-unlock-line">
                    {canEquipPoster ? (
                      <span style={{ color: '#059669', fontWeight: 800 }}>
                        <Check size={13} /> 已拥有
                        {posterProg.achieved && activePoster.unlock.type !== 'default' ? ' · 实战已达成' : ''}
                      </span>
                    ) : (
                      <span style={{ color: '#b45309', fontWeight: 700 }}>
                        <Lock size={12} /> {posterProg.text}（当前仅试搭预览）
                      </span>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <>
                <BoardClarityPreviewCanvas boardId={activeBoard.id} classicOnly={classicOnly} />
                <div className="collection-meta-box">
                  <strong>{activeBoard.name}</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{activeBoard.subtitle}</div>
                  {!canEquipBoard && <progress className="unlock-progress" aria-label={boardProg.text} value={boardProg.current} max={boardProg.target} />}
                  <div className="collection-unlock-line">
                    {canEquipBoard ? (
                      <span style={{ color: '#059669', fontWeight: 800 }}>
                        <Check size={13} /> 已拥有
                        {boardProg.achieved && activeBoard.unlock.type !== 'default' ? ' · 实战已达成' : ''}
                      </span>
                    ) : (
                      <span style={{ color: '#b45309', fontWeight: 700 }}>
                        <Lock size={12} /> {boardProg.text}（当前仅试搭预览）
                      </span>
                    )}
                  </div>

                  {/* Local visual clarity toggles */}
                  <div className="board-pref-toggles">
                    <label className="account-checkbox">
                      <input
                        type="checkbox"
                        checked={motionOff}
                        onChange={(e) => {
                          setMotionOff(e.target.checked);
                          setBoardMotionDisabled(e.target.checked);
                        }}
                      />
                      <span>关闭棋盘场外动效（本机偏好）</span>
                    </label>
                    <label className="account-checkbox">
                      <input
                        type="checkbox"
                        checked={classicOnly}
                        onChange={(e) => {
                          setClassicOnly(e.target.checked);
                          setForceClassicBoard(e.target.checked);
                        }}
                      />
                      <span>始终恢复经典图纸底色（保留解锁）</span>
                    </label>
                  </div>
                </div>
              </>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || !canEquipPoster || !canEquipBoard}
              onClick={handleSaveLoadout}
              style={{ width: '100%' }}
            >
              <Sparkles size={15} />
              {!canEquipPoster || !canEquipBoard
                ? '试搭含未解锁外观 · 暂不可装备'
                : saving
                  ? '保存中…'
                  : `保存搭配（${activePoster.name} + ${activeBoard.name}）`}
            </button>
          </div>

          {/* Right: Catalog Grid */}
          <div className="collection-grid-pane">
            {tab === 'poster' && (
              <div className="pill-group" style={{ marginBottom: 10 }}>
                {(
                  [
                    ['all', '全部'],
                    ['tank', '原创坦克'],
                    ['ai', 'AI 拟人'],
                    ['anime', '动漫立绘'],
                  ] as const
                ).map(([cat, label]) => (
                  <button
                    key={cat}
                    type="button"
                    className={`pill-btn ${posterCat === cat ? 'active' : ''}`}
                    onClick={() => setPosterCat(cat)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {tab === 'poster' ? (
              <div className="quick-picker-grid posters">
                {visiblePosters.map((p) => {
                  const owned = ownedPosters.has(p.id);
                  const selected = selectedPosterId === p.id;
                  const equipped = equippedPosterId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={clsx('quick-picker-item', { equipped: selected, 'locked-try': !owned })}
                      onClick={() => setSelectedPosterId(p.id)}
                    >
                      <div className="quick-picker-thumb poster">
                        <img
                          src={p.thumbUrl || p.imageUrl}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          style={{ objectPosition: `50% ${p.avatarCropY}%` }}
                        />
                        {!owned && (
                          <span className="quick-lock-badge">
                            <Lock size={12} />
                          </span>
                        )}
                      </div>
                      <div className="quick-picker-name">{p.name}</div>
                      <div className="quick-picker-sub">
                        {equipped ? '当前装备' : owned ? p.categoryLabel : '点击试搭'}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="quick-picker-grid boards">
                {BOARD_CATALOG.map((b) => {
                  const owned = ownedBoards.has(b.id);
                  const selected = selectedBoardId === b.id;
                  const equipped = equippedBoardId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      className={clsx('quick-picker-item', { equipped: selected, 'locked-try': !owned })}
                      onClick={() => setSelectedBoardId(b.id)}
                    >
                      <div className="quick-picker-thumb board">
                        <img
                          src={b.thumbUrl || b.imageUrl}
                          alt={b.name}
                          loading="lazy"
                          decoding="async"
                        />
                        {!owned && (
                          <span className="quick-lock-badge">
                            <Lock size={12} />
                          </span>
                        )}
                      </div>
                      <div className="quick-picker-name">{b.name}</div>
                      <div className="quick-picker-sub">
                        {equipped ? '当前装备' : owned ? '点击预览' : '点击试搭'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
    </BlueprintDialog>
  );
};
