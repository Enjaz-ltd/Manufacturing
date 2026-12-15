"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { labels, type RoleId } from "@/lib/i18n/labels";
import { roleHas, type Permission, type PermissionOverrides } from "@/lib/permissions";

export interface MockUser {
  id: string;
  name: string;
  username: string;
  role: RoleId;
}

/** One demo user per role (system users — distinct from HR employees). */
export const MOCK_USERS: Record<RoleId, MockUser> = {
  super_admin: { id: "u-admin", name: "Super Admin", username: "superadmin", role: "super_admin" },
  production_engineer: { id: "u-eng", name: "م. كرار الجبوري", username: "karrar.j", role: "production_engineer" },
  accountant: { id: "u-acc", name: "زينب الربيعي", username: "zainab.r", role: "accountant" },
  production_planner: { id: "u-plan", name: "مصطفى العبيدي", username: "mustafa.o", role: "production_planner" },
  work_center_supervisor: { id: "u-sup", name: "حيدر الساعدي", username: "haider.s", role: "work_center_supervisor" },
  materials_storekeeper: { id: "u-mstore", name: "عمار الدليمي", username: "ammar.d", role: "materials_storekeeper" },
  production_storekeeper: { id: "u-pstore", name: "رسل الخفاجي", username: "rusul.k", role: "production_storekeeper" },
};

export const ROLE_IDS = Object.keys(labels.roles) as RoleId[];

interface SessionState {
  user: MockUser;
  overrides: PermissionOverrides;
  signIn: (role: RoleId) => void;
  setRole: (role: RoleId) => void;
  setOverride: (role: RoleId, perm: Permission, value: boolean) => void;
  resetOverrides: () => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      user: MOCK_USERS.super_admin,
      overrides: {},
      signIn: (role) => set({ user: MOCK_USERS[role] }),
      setRole: (role) => set({ user: MOCK_USERS[role] }),
      setOverride: (role, perm, value) =>
        set((s) => ({ overrides: { ...s.overrides, [role]: { ...s.overrides[role], [perm]: value } } })),
      resetOverrides: () => set({ overrides: {} }),
    }),
    { name: "mfg-mock-session", skipHydration: true },
  ),
);

/** Does the current user have `perm`? */
export function useCan(perm: Permission): boolean {
  const role = useSession((s) => s.user.role);
  const overrides = useSession((s) => s.overrides);
  return roleHas(role, perm, overrides);
}

/** Non-hook check for store actions. */
export function can(perm: Permission): boolean {
  const { user, overrides } = useSession.getState();
  return roleHas(user.role, perm, overrides);
}
