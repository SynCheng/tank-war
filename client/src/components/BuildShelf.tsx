import { useContext, useState } from 'react';
import { Bookmark, ChevronDown, Shield, Zap, Layers } from 'lucide-react';
import {
  ATTR_KEYS, ATTRIBUTES_META, BADGES, STRATEGY_META, computeBuildPointCost, computeInterestPoints,
  type Attributes, type BrainStrategy,
} from '@tank-war/shared';
import { buildIssue, readBuilds, OPENINGS, type SavedBuild } from '../game/builds';
import { safeLocalGet, safeLocalSet } from '../storage';

import { ProfileScope } from '../profileScope';

interface Props {
  attrs: Attributes;
  floor: Attributes;
  budget: number;
  strategy: BrainStrategy;
  disabled: boolean;
  opening: boolean;
  onApply: (attrs: Attributes, strategy: BrainStrategy) => void;
}

export function BuildShelf(props: Props) {
  const key = 'tankwar_builds_v1_' + useContext(ProfileScope);
  return <ProfileBuildShelf key={key} storageKey={key} {...props} />;
}

function ProfileBuildShelf({ attrs, budget, floor, strategy, disabled, opening, onApply, storageKey: key }:
  Props & { storageKey: string }) {
  const [saved, setSaved] = useState(() => readBuilds(key));
  const [show, setShow] = useState(() => safeLocalGet('tankwar_hide_openings') !== '1');
  const [library, setLibrary] = useState(false);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const chosen = picked === null ? null : library ? saved[picked] : OPENINGS[picked];
  const savedStrategy = library && picked !== null ? saved[picked]?.strategy : undefined;
  const cost = chosen ? computeBuildPointCost(chosen.attrs) : 0;
  const issue = chosen && buildIssue(chosen.attrs, budget, floor);
  const update = (next: SavedBuild[]) => {
    safeLocalSet(key, JSON.stringify(next));
    setSaved(next);
    setPicked(null);
  };
  return <section className="build-shelf">
    <div className="shelf-head">
      {opening && <button type="button" aria-expanded={show && !library} onClick={() => {
        const next = library || !show;
        setLibrary(false);
        setPicked(null);
        setShow(next);
        safeLocalSet('tankwar_hide_openings', next ? '0' : '1');
      }}>快捷起手 · 12 点 <ChevronDown size={13} /></button>}
      <button type="button" aria-expanded={library} onClick={() => {
        setLibrary(!library);
        setPicked(null);
      }}><Bookmark size={13} /> 我的构筑 ({saved.length})</button>
    </div>
    {library && <form className="shelf-save" onSubmit={e => {
      e.preventDefault();
      if (disabled || !name.trim() || saved.length >= 12 || saved.some(v => v.name === name.trim())) return;
      update([{ name: name.trim(), attrs, strategy }, ...saved]);
      setName('');
    }}>
      <input aria-label="构筑名称" placeholder="本机保存属性与策略" value={name} maxLength={16} onChange={e => setName(e.target.value)} />
      <button className="btn btn-secondary btn-sm" disabled={disabled || !name.trim() || saved.length >= 12 || saved.some(v => v.name === name.trim())}>
        {saved.length >= 12 ? '已满' : saved.some(v => v.name === name.trim()) ? '已重名' : '保存当前'}
      </button>
    </form>}
    {opening && show && !library && !chosen && <small>选一套预览加点，再点应用。坦克会自动移动和开火。</small>}
    {(library || (opening && show)) && <div className="shelf-options">
      {(library ? saved : OPENINGS).map((item, i) => {
        const Icon = [Shield, Zap, Layers][i];
        return <button key={item.name} type="button" aria-pressed={picked === i}
          onClick={() => setPicked(picked === i ? null : i)}>
          {!library && <Icon size={13} />} {item.name}
        </button>;
      })}
    </div>}
    {chosen && <div className="shelf-preview">
      {!library && <strong>{OPENINGS[picked!].tip}</strong>}
      <div>{ATTR_KEYS.filter(k => chosen.attrs[k] || attrs[k]).map(k =>
        ATTRIBUTES_META[k].name + (attrs[k] !== chosen.attrs[k] ? attrs[k] + '→' : '') + chosen.attrs[k]).join(' · ')}</div>
      <div>{BADGES.filter(b => chosen.attrs[b.attr] >= b.threshold).map(b => b.name).join(' / ')}</div>
      {savedStrategy && <div>{(Object.keys(STRATEGY_META) as (keyof BrainStrategy)[]).map(k => {
        const opts = STRATEGY_META[k].options;
        const label = (value: string) => opts.find(o => o.value === value)?.label;
        return (strategy[k] !== savedStrategy[k] ? label(strategy[k]) + '→' : '') + label(savedStrategy[k]);
      }).join(' · ')}</div>}
      <strong>{issue || ('花费 ' + cost + ' · 余 ' + (budget-cost) + ' 点 · 利息 +' + computeInterestPoints(budget-cost))}</strong>
      <div className="shelf-save">
        <button type="button" className="btn btn-primary btn-sm" disabled={disabled || !!issue}
          onClick={() => {
            onApply({ ...chosen.attrs }, savedStrategy ? { ...savedStrategy } : strategy);
            setPicked(null);
          }}>{library ? '应用属性与策略' : '应用加点 · 保留策略'}</button>
        {library && <button type="button" className="btn btn-secondary btn-sm" onClick={() => update(saved.filter((_, i) => i !== picked))}>移除</button>}
      </div>
    </div>}
  </section>;
}
