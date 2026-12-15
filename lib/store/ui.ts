"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

interface UiState {
  sidebarCollapsed: boolean;
  openGroups: Record<string, boolean>;
  toggleSidebar: () => void;
  setGroupOpen: (key: string, open: boolean) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      openGroups: { manufacturing: true },
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setGroupOpen: (key, open) => set((s) => ({ openGroups: { ...s.openGroups, [key]: open } })),
    }),
    { name: "mfg-mock-ui", skipHydration: true },
  ),
);
