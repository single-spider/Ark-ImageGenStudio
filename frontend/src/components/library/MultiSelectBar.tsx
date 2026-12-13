import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronUp, FolderPlus, Layers, RotateCcw, Trash2, X } from 'lucide-react';

import { reviews,type Review } from '../../lib/library';
interface MultiSelectBarProps {
  onRate:(value:Review)=>void;
  count: number;
  inBinOrScratchpad?: boolean;
  vaultCategories?: Array<{ id: string; name: string; color: string }>;
  onAddToVault?: (category: string | null) => void;
  onMoveToBin: () => void;
  onMoveToScratchpad: () => void;
  onRestore?: () => void;
  onClear: () => void;
}

export function MultiSelectBar({
  count,onRate,
  inBinOrScratchpad = false,
  vaultCategories = [],
  onAddToVault,
  onMoveToBin,
  onMoveToScratchpad,
  onRestore,
  onClear,
}: MultiSelectBarProps) {
  const [vaultOpen, setVaultOpen] = useState(false);

  if (count <= 0) return null;

  return createPortal(
    <div
      role="region"
      aria-label="Multi-select actions"
      style={{
        position: 'fixed',
        bottom: 22,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
      }}
    >
      {vaultOpen && onAddToVault && vaultCategories.length > 0 && (
        <div
          role="menu"
          aria-label="Add selected images to Reference Vault"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 10px)',
            left: '50%',
            transform: 'translateX(-50%)',
            minWidth: 220,
            padding: 6,
            borderRadius: 12,
            background: 'rgba(14, 17, 22, 0.96)',
            backdropFilter: 'blur(16px)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.72)',
            display: 'grid',
            gap: 2,
          }}
        >
          <div style={{ padding: '4px 8px 6px', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', color: '#9ca3af' }}>
            ADD {count} TO VAULT
          </div>
          {vaultCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setVaultOpen(false);
                onAddToVault(cat.id);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 7,
                border: 0,
                background: 'transparent',
                color: '#f3f4f6',
                fontSize: 12,
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: cat.color, flexShrink: 0 }} />
              <span>{cat.name}</span>
            </button>
          ))}
          <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '3px 0' }} />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setVaultOpen(false);
              onAddToVault(null);
            }}
            style={{
              padding: '6px 10px',
              borderRadius: 7,
              border: 0,
              background: 'transparent',
              color: '#9ca3af',
              fontSize: 11,
              cursor: 'pointer',
              textAlign: 'left',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            Remove from Vault
          </button>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'stretch',
          borderRadius: 14,
          overflow: 'hidden',
          background: 'rgba(14, 16, 15, 0.94)',
          backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 14px',
            borderRight: '1px solid rgba(255,255,255,0.1)',
            fontSize: 12,
            fontWeight: 600,
            color: '#f5f2eb',
          }}
        >
          <span>{count} selected</span>
          <button
            type="button"
            onClick={() => { setVaultOpen(false); onClear(); }}
            title="Exit multi-select (Esc)"
            aria-label="Clear selection"
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 22,
              height: 22,
              borderRadius: 6,
              background: 'rgba(255,255,255,0.08)',
              color: '#d4d4d8',
              border: 0,
              cursor: 'pointer',
            }}
          >
            <X size={13} />
          </button>
        </div>

        {!inBinOrScratchpad&&<select aria-label="Rate selection" value="" style={{background:'#20252b',color:'white',padding:7,borderRadius:7}}
          onChange={e=>onRate(e.target.value as Review)}><option value="" disabled>Rate selection</option>
          {Object.entries(reviews).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>}
        {onAddToVault && vaultCategories.length > 0 && !inBinOrScratchpad && (
          <button
            type="button"
            aria-expanded={vaultOpen}
            onClick={() => setVaultOpen((v) => !v)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '10px 16px',
              background: vaultOpen ? 'rgba(139, 92, 246, 0.36)' : 'rgba(139, 92, 246, 0.22)',
              color: '#ddd6fe',
              border: 0,
              borderRight: '1px solid rgba(255,255,255,0.1)',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <FolderPlus size={15} />
            <span>Add to</span>
            <ChevronUp size={13} style={{ transform: vaultOpen ? 'rotate(180deg)' : undefined, transition: 'transform .14s' }} />
          </button>
        )}

        {inBinOrScratchpad && onRestore ? (
          <button
            type="button"
            onClick={onRestore}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 18px',
              background: 'rgba(16, 185, 129, 0.2)',
              color: '#6ee7b7',
              border: 0,
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <RotateCcw size={15} />
            <span>Restore to Library</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onMoveToBin}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 18px',
                background: 'rgba(220, 38, 38, 0.28)',
                color: '#fca5a5',
                border: 0,
                borderRight: '1px solid rgba(255,255,255,0.1)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Trash2 size={15} />
              <span>Garbage Bin</span>
            </button>

            <button
              type="button"
              onClick={onMoveToScratchpad}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 18px',
                background: 'rgba(37, 99, 235, 0.28)',
                color: '#93c5fd',
                border: 0,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Layers size={15} />
              <span>Scratchpad</span>
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
