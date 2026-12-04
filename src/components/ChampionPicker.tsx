'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { OrbProfile, Role } from '@/engine/types';
import { CloseIcon, SearchIcon } from '@/components/icons';

export interface ChampionPickerOption {
  championId: number;
  key: string;
  name: string;
  iconUrl: string;
  orbProfile: OrbProfile;
  roles: Role[];
  attackRange?: number;
  roleWeights?: Partial<Record<Role, number>>;
}

interface ChampionPickerProps {
  champions: readonly ChampionPickerOption[];
  disabledChampionIds: ReadonlySet<number>;
  targetLabel: string;
  preferredRole?: Role;
  onSelect: (champion: ChampionPickerOption) => void;
  onClose: () => void;
}

function normalizeSearchToken(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const ROLE_FILTER_LABELS: ReadonlyArray<{ role: Role | 'ALL'; label: string }> = [
  { role: 'ALL', label: 'Todos' },
  { role: 'TOP', label: 'Top' },
  { role: 'JUNGLE', label: 'Jungla' },
  { role: 'MID', label: 'Mid' },
  { role: 'ADC', label: 'ADC' },
  { role: 'SUPPORT', label: 'Support' },
];

export function ChampionPicker({
  champions,
  disabledChampionIds,
  targetLabel,
  preferredRole,
  onSelect,
  onClose,
}: ChampionPickerProps) {
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [targetLabel]);

  const filteredChampions = useMemo(() => {
    const cleanQuery = normalizeSearchToken(query);
    return champions
      .filter((champ) => {
        if (roleFilter !== 'ALL' && !champ.roles.includes(roleFilter)) {
          return false;
        }
        if (!cleanQuery) return true;
        const normalizedName = normalizeSearchToken(champ.name);
        const normalizedKey = normalizeSearchToken(champ.key);
        return (
          normalizedName.includes(cleanQuery) ||
          normalizedKey.includes(cleanQuery)
        );
      })
      .sort((a, b) => {
        // When query is empty and slot has a preferredRole, surface role-matching champions first
        if (!cleanQuery && preferredRole) {
          const aMatches = a.roles.includes(preferredRole) ? 1 : 0;
          const bMatches = b.roles.includes(preferredRole) ? 1 : 0;
          if (aMatches !== bMatches) return bMatches - aMatches;
        }
        if (cleanQuery) {
          const aStarts = normalizeSearchToken(a.name).startsWith(cleanQuery) ? 1 : 0;
          const bStarts = normalizeSearchToken(b.name).startsWith(cleanQuery) ? 1 : 0;
          if (aStarts !== bStarts) return bStarts - aStarts;
        }
        return a.name.localeCompare(b.name);
      });
  }, [champions, query, roleFilter, preferredRole]);

  const selectableList = useMemo(
    () =>
      filteredChampions.filter((c) => !disabledChampionIds.has(c.championId)),
    [filteredChampions, disabledChampionIds]
  );

  const safeHighlight =
    selectableList.length > 0
      ? Math.min(highlightedIndex, selectableList.length - 1)
      : 0;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (selectableList.length === 0) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % selectableList.length);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setHighlightedIndex(
        (prev) => (prev - 1 + selectableList.length) % selectableList.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = selectableList[safeHighlight];
      if (target) {
        onSelect(target);
      }
    }
  }

  return (
    <div
      role="region"
      aria-label={`Selector de campeón para ${targetLabel}`}
      className="mt-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
        <label
          htmlFor="champion-search-input"
          className="text-xs font-semibold text-[var(--text-primary)]"
        >
          Seleccionando {targetLabel} — escribí y presioná Enter
        </label>

        <div className="flex flex-wrap items-center gap-1">
          {ROLE_FILTER_LABELS.map((item) => {
            const active = roleFilter === item.role;
            return (
              <button
                key={item.role}
                type="button"
                onClick={() => {
                  setRoleFilter(item.role);
                  setHighlightedIndex(0);
                  inputRef.current?.focus();
                }}
                className={`rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                  active
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50'
                    : 'border border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          <button
            type="button"
            aria-label="Cerrar buscador de campeones"
            onClick={onClose}
            className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-subtle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          ref={inputRef}
          id="champion-search-input"
          name="championSearch"
          type="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlightedIndex(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Buscar campeón (ej. jinx, lee, lulu, wukong)…"
          aria-controls="champion-picker-listbox"
          aria-activedescendant={
            selectableList[safeHighlight]
              ? `champ-opt-${selectableList[safeHighlight]!.championId}`
              : undefined
          }
          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:border-sky-400 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-sky-400/40"
        />
      </div>

      <div
        id="champion-picker-listbox"
        role="listbox"
        aria-label="Campeones disponibles"
        style={{ contentVisibility: 'auto' }}
        className="mt-2.5 grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8"
      >
        {filteredChampions.length === 0 ? (
          <p className="col-span-full py-6 text-center text-xs text-[var(--text-muted)]">
            No se encontraron campeones para “{query}”. Probá con otro nombre o limpiá el filtro de rol.
          </p>
        ) : (
          filteredChampions.slice(0, 64).map((champ) => {
            const isDisabled = disabledChampionIds.has(champ.championId);
            const activeTarget = selectableList[safeHighlight];
            const isHighlighted =
              !isDisabled && activeTarget?.championId === champ.championId;

            return (
              <button
                key={champ.championId}
                id={`champ-opt-${champ.championId}`}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                disabled={isDisabled}
                onClick={() => onSelect(champ)}
                className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                  isDisabled
                    ? 'cursor-not-allowed border-transparent bg-[var(--bg-canvas)]/50 opacity-35'
                    : isHighlighted
                      ? 'border-sky-400 bg-sky-500/20 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-interactive)] hover:text-[var(--text-primary)]'
                }`}
              >
                <img
                  src={champ.iconUrl}
                  alt=""
                  width={28}
                  height={28}
                  loading="lazy"
                  className="h-7 w-7 shrink-0 rounded-md object-cover"
                />
                <span className="min-w-0 flex-1 truncate font-medium" translate="no">
                  {champ.name}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
