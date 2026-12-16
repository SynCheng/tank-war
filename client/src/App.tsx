import React, { useEffect, useRef, useState } from 'react';
import type {
  Attributes,
  BrainStrategy,
  CommanderOrderId,
  GamePace,
  RoomConfig,
  RoomPresetId,
  RoomStatePayload,
  TacticalModuleId,
} from '@tank-war/shared';
import { AlertCircle, Wifi } from 'lucide-react';
import { type ConnectionStatus, getTankClient } from './socket';
import { sfx } from './sfx';
import { HomeView } from './components/HomeView';
import { LobbyView } from './components/LobbyView';
import { PrepView, type OpponentWatchNote } from './components/PrepView';
import { BattleView } from './components/BattleView';
import { RoundSummaryView } from './components/RoundSummaryView';
import { MatchEndView } from './components/MatchEndView';
import { RulesButton, RulesContext } from './components/RulesButton';
import { RulesModal } from './components/RulesModal';

export default function App() {
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [connStatus, setConnStatus] = useState<ConnectionStatus>('idle');
  const [watchNotes, setWatchNotes] = useState<OpponentWatchNote[]>([]);
  const [rulesOpen, setRulesOpen] = useState(false);
  const errorTimerRef = useRef<number | null>(null);
  const prevPhaseRef = useRef<string | null>(null);

  // A new timed stage must never start behind the rulebook.
  useEffect(() => setRulesOpen(false), [room?.phase]);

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
          sessionStorage.setItem(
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
        showError(message);
      },
      onStatusChange(status) {
        setConnStatus(status);
      },
      onSessionExpired() {
        sessionStorage.removeItem('tankwar_session');
        setRoom(null);
      },
    });

    // Attempt reconnect if matching authenticated session exists
    const saved = sessionStorage.getItem('tankwar_session');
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
            localStorage.getItem('tankwar_name') || '指挥官',
            parsed.playerId,
            parsed.reconnectToken,
          );
        } else if (!parsed.reconnectToken) {
          sessionStorage.removeItem('tankwar_session');
        }
      } catch {
        sessionStorage.removeItem('tankwar_session');
      }
    }

    return () => {
      client.setListeners({});
    };
  }, []);

  // Global M shortcut to toggle sound outside BattleView (BattleView manages its own M state)
  useEffect(() => {
    if (!room || room.phase === 'battle' || rulesOpen) return;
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
  }, [room, rulesOpen]);

  const client = getTankClient();

  const handleCreateRoom = (name: string) => {
    void client.createRoom(name);
  };

  const handleQuickSolo = (
    name: string,
    botCount: number,
    mode: 'ffa' | 'team',
    pace: GamePace = 'classic',
    preset?: RoomPresetId,
  ) => {
    void client.quickSolo(name, botCount, mode, pace, preset);
  };

  const handleJoinRoom = (roomCode: string, name: string) => {
    client.joinRoom(roomCode, name);
  };

  const handleLeave = () => {
    client.leave();
    sessionStorage.removeItem('tankwar_session');
    setRoom(null);
    setWatchNotes([]);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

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
        <div className="toast-error">
          <AlertCircle size={16} /> {errorMsg}
        </div>
      )}

      {!room && (
        <HomeView
          initialRoomCode={initialRoomCode}
          onCreateRoom={handleCreateRoom}
          onQuickSolo={handleQuickSolo}
          onJoinRoom={handleJoinRoom}
        />
      )}

      {room?.phase === 'lobby' && (
        <LobbyView
          room={room}
          onUpdateConfig={(partial: Partial<RoomConfig>) =>
            client.send({ type: 'room:updateConfig', partial })
          }
          onAddBot={() => client.send({ type: 'room:addBot' })}
          onRemoveBot={(botId: string) => client.send({ type: 'room:removeBot', botId })}
          onSetTeam={(targetId: string, teamId: number) =>
            client.send({ type: 'room:setTeam', targetId, teamId })
          }
          onStartMatch={() => client.send({ type: 'room:start' })}
          onLeave={handleLeave}
        />
      )}

      {room?.phase === 'prep' && room.selfPrivate && (
        <PrepView
          room={room}
          connStatus={connStatus}
          errorSeq={errorSeq}
          modalBlocked={rulesOpen}
          watchNotes={watchNotes}
          onRemoveWatchNote={(targetId: string) =>
            setWatchNotes((prev) => prev.filter((n) => n.targetId !== targetId))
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
          onFastForwardBots={() => client.send({ type: 'room:fastForwardBots' })}
        />
      )}

      {room?.phase === 'battle' && (
        <BattleView
          room={room}
          modalBlocked={rulesOpen}
          watchTargetIds={watchNotes.map((n) => n.targetId)}
          onSelectWatchTarget={(tank) =>
            setWatchNotes((prev) => {
              const targetPlayer = room.players.find((p) => p.id === tank.id);
              const canonicalId =
                room.config.mode === 'team' && targetPlayer?.teamId !== null && targetPlayer?.teamId !== undefined
                  ? `team_${targetPlayer.teamId}`
                  : tank.id;
              const canonicalName =
                room.config.mode === 'team' && targetPlayer?.teamId !== null && targetPlayer?.teamId !== undefined
                  ? (room.teams.find((t) => t.teamId === targetPlayer.teamId)?.name ?? tank.name)
                  : tank.name;
              const exists = prev.some((n) => n.targetId === canonicalId || n.targetId === tank.id);
              if (exists) {
                return prev.filter((n) => n.targetId !== canonicalId && n.targetId !== tank.id);
              }
              const nextNote: OpponentWatchNote = {
                targetId: canonicalId,
                targetName: canonicalName,
                targetColor: tank.color,
                round: room.round,
                summaryText: `R${room.round} 观察：击杀 ${tank.kills} · 打卡 ${tank.captures}`,
              };
              return [nextNote, ...prev].slice(0, 2);
            })
          }
          onDraftStrategy={(strategy: BrainStrategy) =>
            client.send({ type: 'battle:draftStrategy', strategy })
          }
          onTriggerCommanderOrder={() => client.send({ type: 'battle:triggerOrder' })}
          onHonk={(doubleTap?: boolean) => client.send({ type: 'battle:honk', doubleTap })}
          onFastForwardBots={() => client.send({ type: 'room:fastForwardBots' })}
        />
      )}

      {room?.phase === 'round_end' && (
        <RoundSummaryView
          room={room}
          watchNotes={watchNotes}
          onToggleWatchNote={(note) =>
            setWatchNotes((prev) => {
              if (prev.some((n) => n.targetId === note.targetId)) {
                return prev.filter((n) => n.targetId !== note.targetId);
              }
              return [note, ...prev].slice(0, 2);
            })
          }
          onSkipSummary={() => client.send({ type: 'round:skipSummary', round: room.round })}
          onFastForwardBots={() => client.send({ type: 'room:fastForwardBots' })}
        />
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

      {!room && <RulesButton home />}
      <RulesModal
        open={rulesOpen}
        onOpenChange={setRulesOpen}
        phase={room?.phase}
        phaseEndsAt={room?.phaseEndsAt}
      />
    </RulesContext.Provider>
  );
}
