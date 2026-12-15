import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eraser, Search, Sparkles, X } from 'lucide-react';
import { anchoredPosition } from '../lib/anchored-position';
import {
  ACT_CATEGORIES,
  ANATOMY_MODS,
  CLOTHING_GROUPS,
  MODDING_TABS,
  REMOVAL_MODS,
  SKIN_TONES,
  insertModPrompt,
  resolveModPromptText,
  resolveSkinPromptText,
  type ModdingTabId,
  type PromptInsertMode,
} from '../lib/modding-prompts';
import './ModdingStudioPopup.css';

export interface ModPresetEntry {
  name: string;
  prompt: string;
}

interface ModdingStudioPopupProps {
  anchor: HTMLButtonElement;
  prompt: string;
  presets?: ModPresetEntry[];
  onPromptChange: (value: string) => void;
  onClose: () => void;
  onToast: (message: string, detail?: string) => void;
}

const DEFAULT_PRESETS: ModPresetEntry[] = [
  {
    name: 'Nude',
    prompt: 'Make her completely nude, removing all clothes while preserving her exact face, body proportions, pose, camera angle, background, lighting, and art style.',
  },
  {
    name: 'Non-Genital Nude',
    prompt: 'Remove her clothing while keeping her face, body proportions, pose, camera angle, background, lighting, and art style identical, leaving lower genitals naturally obscured or non-explicit.',
  },
];

export function ModdingStudioPopup({
  anchor,
  prompt,
  presets,
  onPromptChange,
  onClose,
  onToast,
}: ModdingStudioPopupProps) {
  const root = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const [position, setPosition] = useState(() => anchoredPosition(anchor, 470, 580));
  const [tab, setTab] = useState<ModdingTabId>('removal');
  const [mode, setMode] = useState<PromptInsertMode>('join');
  const [clothingGroup, setClothingGroup] = useState<string>('tshirt');
  const [query, setQuery] = useState('');
  const [lastAction, setLastAction] = useState<string>('Click any mod to insert into prompt');

  const availablePresets = useMemo(
    () => (presets && presets.length ? presets : DEFAULT_PRESETS),
    [presets],
  );

  useLayoutEffect(() => {
    const place = () => setPosition(anchoredPosition(anchor, 470, 580));
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) {
        closeRef.current();
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
        anchor.focus();
      }
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor]);

  function applyText(text: string, label: string) {
    const res = insertModPrompt(prompt, text, mode);
    if (res.status === 'duplicate') {
      setLastAction(`Already in prompt: ${label}`);
      onToast('Already in prompt', label);
      return;
    }
    onPromptChange(res.next);
    setLastAction(res.status === 'replaced' ? `Replaced with: ${label}` : `Added: ${label}`);
  }

  function applyMod(key: string, label: string) {
    const text = resolveModPromptText(key, mode);
    if (!text) return;
    applyText(text, label);
  }

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const items: { id: string; group: string; label: string; emoji?: string; text: string }[] = [];
    for (const m of REMOVAL_MODS) {
      if (m.label.toLowerCase().includes(q) || m.key.toLowerCase().includes(q)) {
        items.push({ id: m.key, group: 'Removal', label: m.label, emoji: m.emoji, text: resolveModPromptText(m.key, mode) });
      }
    }
    for (const m of ANATOMY_MODS) {
      if (m.label.toLowerCase().includes(q) || m.key.toLowerCase().includes(q)) {
        items.push({ id: m.key, group: 'Anatomy', label: m.label, emoji: m.emoji, text: resolveModPromptText(m.key, mode) });
      }
    }
    for (const t of SKIN_TONES) {
      if (t.label.toLowerCase().includes(q) || t.joinText.toLowerCase().includes(q)) {
        items.push({ id: `skin-${t.id}`, group: 'Skin Tone', label: t.label, text: resolveSkinPromptText(t, mode) });
      }
    }
    for (const cat of ACT_CATEGORIES) {
      for (const m of cat.items) {
        if (m.label.toLowerCase().includes(q) || cat.title.toLowerCase().includes(q)) {
          items.push({ id: m.key, group: `Acts · ${cat.title}`, label: m.label, text: resolveModPromptText(m.key, mode) });
        }
      }
    }
    for (const [gk, g] of Object.entries(CLOTHING_GROUPS)) {
      for (const m of g.items) {
        if (m.label.toLowerCase().includes(q) || g.label.toLowerCase().includes(q)) {
          items.push({ id: `${gk}-${m.key}`, group: g.label, label: m.label, text: resolveModPromptText(m.key, mode) });
        }
      }
    }
    return items;
  }, [query, mode]);

  const activeClothing = CLOTHING_GROUPS[clothingGroup] ?? Object.values(CLOTHING_GROUPS)[0];

  return createPortal(
    <div
      ref={root}
      className="ark-mod-studio"
      role="dialog"
      aria-label="Character Modding Studio"
      style={position}
    >
      <header className="ark-mod-head">
        <div className="ark-mod-title">
          <Sparkles size={16} />
          <span>Character Modding Studio</span>
        </div>
        <div className="ark-mod-head-actions">
          {prompt.trim() && (
            <button
              type="button"
              className="ark-mod-icon-btn"
              title="Clear current prompt"
              onClick={() => {
                onPromptChange('');
                setLastAction('Cleared prompt');
              }}
            >
              <Eraser size={13} />
              <span>Clear</span>
            </button>
          )}
          <button
            type="button"
            className="ark-mod-icon-btn"
            aria-label="Close Character Modding Studio"
            onClick={() => {
              onClose();
              anchor.focus();
            }}
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="ark-mod-toolbar">
        <div className="ark-mod-mode-row">
          <div className="ark-mod-mode-pills" role="group" aria-label="Prompt insert mode">
            <button
              type="button"
              className={mode === 'join' ? 'active' : ''}
              onClick={() => setMode('join')}
              title="Append short combinable phrases with commas"
            >
              Join · Append
            </button>
            <button
              type="button"
              className={mode === 'sole' ? 'active' : ''}
              onClick={() => setMode('sole')}
              title="Replace entire prompt with standalone instruction + pose lock"
            >
              Sole · Replace
            </button>
          </div>
          <span className="ark-mod-mode-hint">
            {mode === 'join' ? 'Appends & combines' : 'Replaces full prompt'}
          </span>
        </div>

        <label className="ark-mod-search">
          <Search size={14} />
          <input
            ref={searchRef}
            placeholder="Filter all mods, acts, clothing…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="ark-mod-icon-btn"
              aria-label="Clear filter"
              onClick={() => setQuery('')}
              style={{ height: 20, padding: '0 4px' }}
            >
              <X size={12} />
            </button>
          )}
        </label>
      </div>

      {!searchResults && (
        <nav className="ark-mod-tabs" aria-label="Modding categories">
          {MODDING_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`ark-mod-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      )}

      <div className="ark-mod-body">
        {searchResults ? (
          searchResults.length ? (
            <div className="ark-mod-grid">
              {searchResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ark-mod-tag"
                  title={`${item.group}: ${item.text}`}
                  onClick={() => applyText(item.text, item.label)}
                >
                  {item.emoji && <span className="ark-mod-tag-emoji">{item.emoji}</span>}
                  <span className="ark-mod-tag-label">{item.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
              No mods matching &ldquo;{query}&rdquo;.
            </p>
          )
        ) : (
          <>
            {tab === 'removal' && (
              <div className="ark-mod-grid">
                {REMOVAL_MODS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className="ark-mod-tag"
                    title={m.title}
                    onClick={() => applyMod(m.key, m.label)}
                  >
                    {m.emoji && <span className="ark-mod-tag-emoji">{m.emoji}</span>}
                    <span className="ark-mod-tag-label">{m.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'details' && (
              <div className="ark-mod-grid">
                {ANATOMY_MODS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    className="ark-mod-tag"
                    title={m.title}
                    onClick={() => applyMod(m.key, m.label)}
                  >
                    {m.emoji && <span className="ark-mod-tag-emoji">{m.emoji}</span>}
                    <span className="ark-mod-tag-label">{m.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'skin' && (
              <div className="ark-mod-skin-grid">
                {SKIN_TONES.map((tone) => (
                  <button
                    key={tone.id}
                    type="button"
                    className="ark-mod-skin-btn"
                    title={resolveSkinPromptText(tone, mode)}
                    onClick={() => applyText(resolveSkinPromptText(tone, mode), tone.label)}
                  >
                    <span className="ark-mod-skin-dot" style={{ background: tone.swatch }} />
                    <span>{tone.label}</span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'acts' &&
              ACT_CATEGORIES.map((cat) => (
                <section key={cat.id}>
                  <h4 className="ark-mod-section-title">{cat.title}</h4>
                  <div className="ark-mod-grid">
                    {cat.items.map((m) => (
                      <button
                        key={m.key}
                        type="button"
                        className="ark-mod-tag"
                        title={resolveModPromptText(m.key, mode)}
                        onClick={() => applyMod(m.key, m.label)}
                      >
                        <span className="ark-mod-tag-label">{m.label}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}

            {tab === 'clothing' && (
              <>
                <div className="ark-mod-clothing-groups">
                  {Object.entries(CLOTHING_GROUPS).map(([gk, group]) => (
                    <button
                      key={gk}
                      type="button"
                      className={`ark-mod-group-pill ${clothingGroup === gk ? 'active' : ''}`}
                      onClick={() => setClothingGroup(gk)}
                    >
                      {group.label}
                    </button>
                  ))}
                </div>
                {activeClothing && (
                  <div className="ark-mod-grid">
                    {activeClothing.items.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className="ark-mod-tag"
                        title={resolveModPromptText(item.key, mode)}
                        onClick={() => applyMod(item.key, item.label)}
                      >
                        <span className="ark-mod-tag-label">{item.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'presets' && (
              <div className="ark-mod-presets-list">
                {availablePresets.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    className="ark-mod-preset-card"
                    onClick={() => applyText(p.prompt, p.name)}
                  >
                    <strong>{p.name}</strong>
                    <span>{p.prompt}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <footer className="ark-mod-foot">
        <span className="ark-mod-status">{lastAction}</span>
        <span>{prompt.length} chars</span>
      </footer>
    </div>,
    document.body,
  );
}
