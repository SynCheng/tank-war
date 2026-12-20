import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type {
  Attributes,
  BrainStrategy,
  CommanderOrderId,
  GamePace,
  LobbyStep,
  ProfileSyncPayload,
  RoomConfig,
  RoomPresetId,
  RoomStatePayload,
  TacticalModuleId,
} from '@tank-war/shared';
import { DEFAULT_BOARD_ID, DEFAULT_POSTER_ID } from '@tank-war/shared';
import { AlertCircle, Sparkles, Wifi } from 'lucide-react';
import { accountApi } from './accountApi';
import { type ConnectionStatus, getTankClient } from './socket';
import { sfx } from './sfx';
import {
  safeLocalGet,
  safeLocalSet,
  safeSessionGet,
  safeSessionRemove,
  safeSessionSet,
} from './storage';
import type { AccountSyncState } from './components/AccountPanel';
import type { OpponentWatchNote } from './components/PrepView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeView } from './components/HomeView';
import { RulesButton, RulesContext } from './components/RulesButton';

const loadLobbyView = () =>
  import('./components/LobbyView').then((m) => ({ default: m.LobbyView }));
const loadLaunchSequenceOverlay = () =>
  import('./components/LaunchSequenceOverlay').then((m) => ({ default: m.LaunchSequenceOverlay }));
const loadUnifiedMatchStage = () =>
  import('./components/UnifiedMatchStage').then((m) => ({ default: m.UnifiedMatchStage }));
const loadMatchEndView = () =>
  import('./components/MatchEndView').then((m) => ({ default: m.MatchEndView }));
const loadRulesModal = () =>
  import('./components/RulesModal').then((m) => ({ default: m.RulesModal }));
const loadAccountPanel = () =>
  import('./components/AccountPanel').then((m) => ({ default: m.AccountPanel }));
const loadCollectionModal = () =>
  import('./components/CollectionModal').then((m) => ({ default: m.CollectionModal }));

const LobbyView = lazy(loadLobbyView);
const LaunchSequenceOverlay = lazy(loadLaunchSequenceOverlay);
const UnifiedMatchStage = lazy(loadUnifiedMatchStage);
const MatchEndView = lazy(loadMatchEndView);
const RulesModal = lazy(loadRulesModal);
const AccountPanel = lazy(loadAccountPanel);
const CollectionModal = lazy(loadCollectionModal);

const StageLoadingFallback: React.FC = () => (
  <div className="stage-lazy-fallback" role="status" aria-live="polite">
    正在加载战术视图…
  </div>
);

export default function App() {
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [connStatus, setConnStatus] = useState<ConnectionStatus>('idle');
  const [pendingAction, setPendingAction] = useState<'create' | 'quick' | 'join' | null>(null);
  const [watchNotes, setWatchNotes] = useState<OpponentWatchNote[]>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [profile, setProfile] = useState<ProfileSyncPayload | null>(null);
  const [syncState, setSyncState] = useState<AccountSyncState>('syncing');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [equippedPosterId, setEquippedPosterId] = useState<string>(
    () => safeLocalGet('tankwar_poster') || DEFAULT_POSTER_ID,
  );
  const [equippedBoardId, setEquippedBoardId] = useState<string>(
    () => safeLocalGet('tankwar_board') || DEFAULT_BOARD_ID,
  );
  const [unlockNotice, setUnlockNotice] = useState<string | null>(null);
  const [initialResetToken, setInitialResetToken] = useState<string | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const unlockTimerRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevOwnedCountRef = useRef<number | null>(null);
  const profileRef = useRef<ProfileSyncPayload | null>(null);
  const rewardSyncTimersRef = useRef<number[]>([]);

  const applySyncedProfile = (next: ProfileSyncPayload | null) => {
    profileRef.current = next;
    setProfile(next);
    setSyncState(next ? 'synced' : 'guest_pending');
    setLastSyncedAt(Date.now());
    if (next) {
      const totalOwned = next.ownedPosters.length + next.ownedBoards.length;
      if (prevOwnedCountRef.current !== null && totalOwned > prevOwnedCountRef.current) {
        const delta = totalOwned - prevOwnedCountRef.current;
        setUnlockNotice(`新收藏 +${delta} 件已解锁`);
        if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = window.setTimeout(() => setUnlockNotice(null), 5000);
      }
      prevOwnedCountRef.current = totalOwned;
      setEquippedPosterId(next.equippedPosterId);
      setEquippedBoardId(next.equippedBoardId);
      safeLocalSet('tankwar_poster', next.equippedPosterId);
      safeLocalSet('tankwar_board', next.equippedBoardId);
      if (next.kind === 'registered' && next.displayName) {
        safeLocalSet('tankwar_name', next.displayName);
      }
    } else {
      prevOwnedCountRef.current = null;
      setEquippedPosterId(DEFAULT_POSTER_ID);
      setEquippedBoardId(DEFAULT_BOARD_ID);
      safeLocalSet('tankwar_poster', DEFAULT_POSTER_ID);
      safeLocalSet('tankwar_board', DEFAULT_BOARD_ID);
    }
  };

  /**
   * S2: Idempotently ensures a durable server-side guest profile + HttpOnly cookie exists
   * BEFORE opening any room WebSocket so the player's first victory is never dropped!
   */
  const ensureGuestReady = async (displayName?: string): Promise<boolean> => {
    if (profileRef.current) return true;
    try {
      setSyncState('syncing');
      const res = await accountApi.ensureGuest(displayName);
      if (res.ok && res.profile) {
        applySyncedProfile(res.profile);
        return true;
      }
      setSyncState('offline');
      showError('当前存档服务暂不可用，本局以临时模式游玩（不保存进度）');
      return false;
    } catch {
      setSyncState('offline');
      showError('当前无法连接存档服务，本局以临时模式游玩（不保存进度）');
      return false;
    }
  };

  // Gently prefetch Lobby & Match Stage chunks after Home first paint for instant launch
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prefetch = () => {
      void loadLobbyView();
      void loadUnifiedMatchStage();
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetch, { timeout: 2200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(prefetch, 1200);
    return () => window.clearTimeout(id);
  }, []);

  // Load cloud profile & handle optional ?verify_email= / ?reset_token= links on boot
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const verifyTok = params.get('verify_email');
    const resetTok = params.get('reset_token');

    if (resetTok) {
      setInitialResetToken(resetTok);
      setAccountOpen(true);
      params.delete('reset_token');
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', cleanUrl);
    }

    const boot = async () => {
      if (verifyTok) {
        try {
          const vRes = await accountApi.verifyEmail(verifyTok);
          if (active && vRes.message) {
            showError(vRes.message);
          }
        } catch {
          // ignore
        }
        params.delete('verify_email');
        const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
        window.history.replaceState({}, '', cleanUrl);
      }
      try {
        setSyncState('syncing');
        const me = await accountApi.getMe();
        if (!active) return;
        if (me.ok) {
          if (me.profile) {
            applySyncedProfile(me.profile);
          } else {
            profileRef.current = null;
            setSyncState('guest_pending');
            setLastSyncedAt(me.syncedAt);
          }
        } else {
          setSyncState('offline');
        }
      } catch {
        if (active) setSyncState('offline');
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, []);

  // Re-sync cloud profile after match finishes (persists across quick rematch until version advances)
  useEffect(() => {
    if (room?.phase !== 'match_end') return;
    const baseVersion = profileRef.current?.profileVersion ?? 0;
    for (const id of rewardSyncTimersRef.current) window.clearTimeout(id);
    rewardSyncTimersRef.current = [];
    let settled = false;
    const delays = [250, 900, 2200];
    for (const delay of delays) {
      const id = window.setTimeout(() => {
        if (settled) return;
        void accountApi
          .getMe()
          .then((me) => {
            if (me.ok && me.profile) {
              applySyncedProfile(me.profile);
              if (me.profile.profileVersion > baseVersion) {
                settled = true;
              }
            }
          })
          .catch(() => {});
      }, delay);
      rewardSyncTimersRef.current.push(id);
    }
  }, [room?.phase, room?.matchId]);

  useEffect(() => {
    return () => {
      for (const id of rewardSyncTimersRef.current) window.clearTimeout(id);
      rewardSyncTimersRef.current = [];
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    };
  }, []);

  // A new timed stage must never start behind the rulebook or collection modal.
  useEffect(() => {
    setRulesOpen(false);
    setCollectionOpen(false);
  }, [room?.phase]);

  const initialRoomCode = (() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase();
  })();

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setErrorSeq((n) => n + 1);
    if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    errorTimerRef.current = window.setTimeout(() => setErrorMsg(null), 3500);
  };

  useEffect(() => {
    const client = getTankClient();

    client.setListeners({
      onRoomState(payload) {
        const prevPhase = prevPhaseRef.current;
        prevPhaseRef.current = payload.phase;
        setPendingAction(null);

        // Clear in-match observation notes when returning to lobby or finishing match
        if (payload.phase === 'lobby' || payload.phase === 'match_end') {
          setWatchNotes([]);
        }

        // Play round/match result jingle on phase transition (skip round_end jingle if final champion already decided)
        if (prevPhase !== payload.phase) {
          if (payload.phase === 'round_end' && payload.lastRoundSummary && !payload.champion) {
            const self = payload.players.find((p) => p.id === payload.selfId);
            const selfKey =
              payload.config.mode === 'team' && self?.teamId !== null && self?.teamId !== undefined
                ? `team_${self.teamId}`
                : payload.selfId;
            const myEntry = payload.lastRoundSummary.placements.find((pl) => pl.id === selfKey);
            if (myEntry) {
              if (myEntry.rank === 1) {
                sfx.playRoundResult(true);
              } else if (myEntry.streakKind === 'win') {
                sfx.playUiTick(true);
              } else {
                sfx.playRoundResult(false);
              }
            }
          } else if (payload.phase === 'match_end' && payload.champion) {
            const self = payload.players.find((p) => p.id === payload.selfId);
            const selfKey =
              payload.config.mode === 'team' && self?.teamId !== null && self?.teamId !== undefined
                ? `team_${self.teamId}`
                : payload.selfId;
            sfx.playRoundResult(payload.champion.id === selfKey);
          }
        }

        setRoom(payload);
        // Save session for seamless page refresh reconnect (private token stays in sessionStorage only)
        if (payload.selfPrivate?.reconnectToken) {
          safeSessionSet(
            'tankwar_session',
            JSON.stringify({
              roomCode: payload.roomCode,
              playerId: payload.selfId,
              reconnectToken: payload.selfPrivate.reconnectToken,
            }),
          );
        }
        // Keep URL updated with room code
        const url = new URL(window.location.href);
        if (url.searchParams.get('room') !== payload.roomCode) {
          url.searchParams.set('room', payload.roomCode);
          window.history.replaceState({}, '', url.toString());
        }
      },
      onError(message) {
        setPendingAction(null);
        showError(message);
      },
      onStatusChange(status) {
        setConnStatus(status);
        if (status === 'idle' || status === 'connected' || status === 'disconnected') {
          setPendingAction(null);
        }
      },
      onSessionExpired() {
        safeSessionRemove('tankwar_session');
        setPendingAction(null);
        setRoom(null);
      },
    });

    // Attempt reconnect if matching authenticated session exists
    const saved = safeSessionGet('tankwar_session');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as {
          roomCode?: string;
          playerId?: string;
          reconnectToken?: string;
        };
        const urlRoom = new URLSearchParams(window.location.search).get('room')?.toUpperCase();
        if (
          parsed.roomCode &&
          parsed.playerId &&
          parsed.reconnectToken &&
          (!urlRoom || urlRoom === parsed.roomCode)
        ) {
          client.joinRoom(
            parsed.roomCode,
            safeLocalGet('tankwar_name') || '指挥官',
            parsed.playerId,
            parsed.reconnectToken,
          );
        } else if (!parsed.reconnectToken) {
          safeSessionRemove('tankwar_session');
        }
      } catch {
        safeSessionRemove('tankwar_session');
      }
    }

    return () => {
      client.setListeners({});
    };
  }, []);

  // Global M shortcut to toggle sound across all phases (Home, Lobby, Prep, Battle, Round End, Match End)
  useEffect(() => {
    if (rulesOpen || accountOpen || collectionOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        sfx.toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rulesOpen, accountOpen, collectionOpen]);

  const client = getTankClient();

  const getEquippedCosmetics = () => ({
    posterId: equippedPosterId || DEFAULT_POSTER_ID,
    boardId: equippedBoardId || DEFAULT_BOARD_ID,
  });

  const handleCreateRoom = (name: string) => {
    if (pendingAction) return;
    setPendingAction('create');
    void ensureGuestReady(name).then(() => {
      void client.createRoom(name, getEquippedCosmetics());
    });
  };

  const handleQuickSolo = (
    name: string,
    botCount: number,
    mode: 'ffa' | 'team',
    pace: GamePace = 'classic',
    preset?: RoomPresetId,
  ) => {
    if (pendingAction) return;
    setPendingAction('quick');
    void ensureGuestReady(name).then(() => {
      void client.quickSolo(name, botCount, mode, pace, preset, getEquippedCosmetics());
    });
  };

  const handleJoinRoom = (roomCode: string, name: string) => {
    if (pendingAction) return;
    setPendingAction('join');
    void ensureGuestReady(name).then(() => {
      client.joinRoom(roomCode, name, undefined, undefined, getEquippedCosmetics());
    });
  };

  const handleLeave = () => {
    client.leave();
    safeSessionRemove('tankwar_session');
    setPendingAction(null);
    setRoom(null);
    setWatchNotes([]);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const currentDisplayName = safeLocalGet('tankwar_name') || '指挥官';

  return (
    <RulesContext.Provider value={setRulesOpen}>
      {connStatus === 'reconnecting' && room && (
        <div
          className="toast-error"
          style={{ background: '#b45309', top: errorMsg ? 62 : 16 }}
        >
          <Wifi size={16} /> 网络波动，正在自动重连房间...
        </div>
      )}

      {connStatus === 'disconnected' && room && (
        <div
          className="toast-error"
          style={{
            background: '#991b1b',
            top: errorMsg ? 62 : 16,
            gap: 10,
            pointerEvents: 'auto',
          }}
        >
          <Wifi size={16} />
          <span>与房间连接已断开</span>
          <button
            className="btn btn-sm"
            style={{ background: '#ffffff', color: '#991b1b', padding: '4px 10px' }}
            onClick={() => client.retryReconnect()}
          >
            立即重连
          </button>
          <button
            className="btn btn-sm"
            style={{
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              padding: '4px 10px',
            }}
            onClick={handleLeave}
          >
            返回首页
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="toast-error" role="alert">
          <AlertCircle size={16} /> {errorMsg}
        </div>
      )}

      {unlockNotice && (
        <div className="toast-unlock" role="status">
          <Sparkles size={15} />
          <span>{unlockNotice}</span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.2)', color: '#fff', padding: '2px 8px' }}
            onClick={() => {
              setUnlockNotice(null);
              setCollectionOpen(true);
            }}
          >
            查看收藏
          </button>
        </div>
      )}

      {!room && (
        <HomeView
          initialRoomCode={initialRoomCode}
          profile={profile}
          syncState={syncState}
          equippedPosterId={equippedPosterId}
          pendingAction={pendingAction}
          modalOpen={rulesOpen || accountOpen || collectionOpen}
          onOpenAccount={() => setAccountOpen(true)}
          onOpenCollection={() => setCollectionOpen(true)}
          onCreateRoom={handleCreateRoom}
          onQuickSolo={handleQuickSolo}
          onJoinRoom={handleJoinRoom}
        />
      )}

      <Suspense fallback={<StageLoadingFallback />}>
        {room?.phase === 'lobby' && (
          <LobbyView
            room={room}
            ownedPosters={profile?.ownedPosters ?? [DEFAULT_POSTER_ID]}
            ownedBoards={profile?.ownedBoards ?? [DEFAULT_BOARD_ID]}
            progressStats={profile?.stats}
            onUpdateConfig={(partial: Partial<RoomConfig>) =>
              client.send({ type: 'room:updateConfig', partial })
            }
            onSetLobbyStep={(step: LobbyStep) =>
              client.send({ type: 'room:setLobbyStep', step })
            }
            onSetRosterReady={(ready: boolean) =>
              client.send({ type: 'room:setRosterReady', ready })
            }
            onBalanceTeams={() => client.send({ type: 'room:balanceTeams' })}
            onSetCosmetics={(posterId?: string, boardId?: string) => {
              const prevPoster = equippedPosterId;
              const prevBoard = equippedBoardId;
              const nextPoster = posterId ?? prevPoster;
              const nextBoard = boardId ?? prevBoard;
              void accountApi
                .equipCosmetics({
                  posterId: nextPoster,
                  boardId: nextBoard,
                  expectedVersion: profileRef.current?.profileVersion,
                })
                .then((res) => {
                  if (res.ok && res.profile) {
                    applySyncedProfile(res.profile);
                    client.send({
                      type: 'room:setCosmetics',
                      posterId: res.profile.equippedPosterId,
                      boardId: res.profile.equippedBoardId,
                    });
                  } else {
                    if (res.profile) {
                      applySyncedProfile(res.profile);
                      client.send({
                        type: 'room:setCosmetics',
                        posterId: res.profile.equippedPosterId,
                        boardId: res.profile.equippedBoardId,
                      });
                    }
                    showError(res.message || '外观保存失败，已同步最新搭配');
                  }
                })
                .catch(() => {
                  showError('网络异常，外观未能保存到云端');
                });
            }}
            onAddBot={() => client.send({ type: 'room:addBot' })}
            onRemoveBot={(botId: string) => client.send({ type: 'room:removeBot', botId })}
            onSetTeam={(targetId: string, teamId: number) =>
              client.send({ type: 'room:setTeam', targetId, teamId })
            }
            onStartMatch={() => client.send({ type: 'room:start' })}
            onLeave={handleLeave}
            onOpenCollection={() => setCollectionOpen(true)}
          />
        )}

        {room?.phase === 'launching' && <LaunchSequenceOverlay room={room} />}

        {room && (room.phase === 'prep' || room.phase === 'battle' || room.phase === 'round_end') && (
          <ErrorBoundary scope="match-stage" onResetHome={handleLeave}>
            <UnifiedMatchStage
              room={room}
              connStatus={connStatus}
              errorSeq={errorSeq}
              modalBlocked={rulesOpen || collectionOpen}
              watchNotes={watchNotes}
              equippedBoardId={equippedBoardId}
              onRemoveWatchNote={(targetId: string) =>
                setWatchNotes((prev) => prev.filter((n) => n.targetId !== targetId))
              }
              onToggleWatchNote={(note) =>
                setWatchNotes((prev) => {
                  if (prev.some((n) => n.targetId === note.targetId)) {
                    return prev.filter((n) => n.targetId !== note.targetId);
                  }
                  return [note, ...prev].slice(0, 2);
                })
              }
              onUpdateBuild={(attributes: Attributes, strategy: BrainStrategy, round: number, opId: string) =>
                client.send({ type: 'prep:updateBuild', attributes, strategy, round, opId })
              }
              onUseRespec={(round: number, opId: string) =>
                client.send({ type: 'prep:useRespec', round, opId })
              }
              onCommitRespec={(attributes: Attributes, strategy: BrainStrategy, round: number, opId: string) =>
                client.send({ type: 'prep:commitRespec', attributes, strategy, round, opId })
              }
              onSetReady={(ready: boolean, round: number, buildVersion: number) =>
                client.send({ type: 'prep:setReady', ready, round, buildVersion })
              }
              onSelectModule={(moduleId: TacticalModuleId | null, round: number) =>
                client.send({ type: 'prep:selectModule', moduleId, round })
              }
              onSetCommanderOrder={(orderId: CommanderOrderId, autoTrigger: boolean, round: number) =>
                client.send({ type: 'prep:setCommanderOrder', orderId, autoTrigger, round })
              }
              onDraftStrategy={(strategy: BrainStrategy) =>
                client.send({ type: 'battle:draftStrategy', strategy })
              }
              onTriggerCommanderOrder={() => client.send({ type: 'battle:triggerOrder' })}
              onHonk={(doubleTap?: boolean) => client.send({ type: 'battle:honk', doubleTap })}
              onSkipSummary={() => client.send({ type: 'round:skipSummary', round: room.round })}
              onFastForwardBots={() => client.send({ type: 'room:fastForwardBots' })}
            />
          </ErrorBoundary>
        )}

        {room?.phase === 'match_end' && (
          <MatchEndView
            room={room}
            onVoteRematch={(ready: boolean) => client.send({ type: 'room:voteRematch', ready })}
            onReturnLobby={() => client.send({ type: 'room:returnLobby' })}
            onResetSeries={() => client.send({ type: 'room:resetSeries' })}
            onLeave={handleLeave}
          />
        )}
      </Suspense>

      {!room && <RulesButton home />}

      {rulesOpen && (
        <Suspense fallback={null}>
          <RulesModal
            open={rulesOpen}
            onOpenChange={setRulesOpen}
            phase={room?.phase}
            phaseEndsAt={room?.phaseEndsAt}
            config={room?.config}
            nextArena={room?.nextArena}
            round={room?.round}
          />
        </Suspense>
      )}

      {accountOpen && !room && (
        <Suspense fallback={null}>
          <AccountPanel
            open={accountOpen && !room}
            onClose={() => {
              setAccountOpen(false);
              setInitialResetToken(null);
            }}
            profile={profile}
            syncState={syncState}
            lastSyncedAt={lastSyncedAt}
            currentDisplayName={currentDisplayName}
            initialResetToken={initialResetToken}
            onProfileUpdated={applySyncedProfile}
          />
        </Suspense>
      )}

      {collectionOpen && (
        <Suspense fallback={null}>
          <CollectionModal
            open={collectionOpen}
            onClose={() => setCollectionOpen(false)}
            profile={profile}
            equippedPosterId={equippedPosterId}
            equippedBoardId={equippedBoardId}
            currentDisplayName={currentDisplayName}
            onProfileUpdated={applySyncedProfile}
            onEquippedChanged={(posterId, boardId) => {
              setEquippedPosterId(posterId);
              setEquippedBoardId(boardId);
              safeLocalSet('tankwar_poster', posterId);
              safeLocalSet('tankwar_board', boardId);
              if (room?.phase === 'lobby' || room?.phase === 'match_end') {
                client.send({ type: 'room:setCosmetics', posterId, boardId });
              }
            }}
          />
        </Suspense>
      )}
    </RulesContext.Provider>
  );
}
