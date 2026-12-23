import React from 'react';
import {
  getBattleEventSchedule,
  type GameMode,
  type RoomPhase,
} from '@tank-war/shared';
import clsx from 'clsx';
import { GoldenDiamondIcon } from './BlueprintIcons';
import { RulesButton } from './RulesButton';

interface StageTimelineBarProps {
  round: number;
  phase: RoomPhase;
  mode: GameMode;
  aliveUnits: number;
  elapsedSec?: number;
  poisonActive?: boolean;
  isGuaranteedFinalDuel?: boolean;
}

export const StageTimelineBar: React.FC<StageTimelineBarProps> = React.memo(
  ({
    round,
    phase,
    mode,
    aliveUnits,
    elapsedSec = 0,
    poisonActive = false,
    isGuaranteedFinalDuel = false,
  }) => {
    const schedule = getBattleEventSchedule(round, mode, Math.max(2, aliveUnits), isGuaranteedFinalDuel);

    const steps: Array<{ key: string; label: string; active: boolean; done: boolean }> = [
      {
        key: 'prep',
        label: '整备构筑',
        active: phase === 'prep',
        done: phase === 'battle' || phase === 'round_end' || phase === 'match_end',
      },
      {
        key: 'battle',
        label: '实况演算',
        active: phase === 'battle' && !poisonActive,
        done: (phase === 'battle' && poisonActive) || phase === 'round_end' || phase === 'match_end',
      },
      {
        key: 'poison',
        label: `缩圈 ${schedule.poisonStartSec}s`,
        active: phase === 'battle' && poisonActive,
        done: phase === 'round_end' || phase === 'match_end',
      },
      {
        key: 'summary',
        label: '回合结算',
        active: phase === 'round_end',
        done: phase === 'match_end',
      },
    ];

    return (
      <div className="stage-timeline-bar" aria-label="本回合阶段进度">
        <div className="stage-timeline-steps">
          {steps.map((st, idx) => (
            <React.Fragment key={st.key}>
              <span
                aria-current={st.active ? 'step' : undefined}
                className={clsx('stage-tl-node', st.active ? 'active' : st.done && 'done')}
              >
                <i className="stage-tl-dot" />
                {st.label}
              </span>
              {idx < steps.length - 1 && (
                <span className={clsx('stage-tl-line', { done: st.done })} aria-hidden="true" />
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="stage-timeline-events mono-num">
          <span
            className={`stage-ev-pill ${phase === 'battle' && elapsedSec >= schedule.firstNormalSec ? 'reached' : ''}`}
          >
            普通点 {schedule.firstNormalSec}s
          </span>
          <span
            className={`stage-ev-pill golden ${phase === 'battle' && elapsedSec >= schedule.goldenSec ? 'reached' : ''}`}
          >
            <GoldenDiamondIcon size={11} /> 黄金点 {schedule.goldenSec}s
          </span>
          {!schedule.suppressChest && (
            <span
              className={`stage-ev-pill ${phase === 'battle' && elapsedSec >= schedule.chestMinSec ? 'reached' : ''}`}
            >
              洗点箱 {schedule.chestMinSec}s
            </span>
          )}
          <RulesButton />
        </div>
      </div>
    );
  },
);
