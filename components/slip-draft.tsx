'use client';

// The settings a slip's page has not saved yet. The settings panel
// registers how to save them; a key elsewhere on the page that works from
// the saved settings (Generate) saves them first, so it acts on what the
// fields show.

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
} from 'react';

type SaveDraft = () => Promise<boolean>;

const SlipDraft = createContext<{
  register: (save: SaveDraft) => void;
  saveDraft: SaveDraft;
}>({ register: () => {}, saveDraft: async () => true });

export function SlipDraftProvider({ children }: { children: ReactNode }) {
  const save = useRef<SaveDraft | null>(null);
  const value = useMemo(
    () => ({
      register: (fn: SaveDraft) => {
        save.current = fn;
      },
      // true when there was nothing to save or the save worked
      saveDraft: async () => (save.current ? save.current() : true),
    }),
    [],
  );
  return <SlipDraft.Provider value={value}>{children}</SlipDraft.Provider>;
}

export const useSlipDraft = () => useContext(SlipDraft);
