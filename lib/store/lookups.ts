"use client";

import { useMemo } from "react";
import { MOCK_USERS } from "./session";
import { useReference } from "./data";

/** Id → display-name maps over reference data, for list and detail screens. */
export function useLookups() {
  const ref = useReference();
  return useMemo(() => {
    const by = <T extends { id: string }>(list: T[] | undefined) => new Map((list ?? []).map((x) => [x.id, x]));
    return {
      zones: by(ref?.zones),
      costCenters: by(ref?.costCenters),
      employees: by(ref?.employees),
      fixedAssets: by(ref?.fixedAssets),
      items: by(ref?.items),
      warehouses: by(ref?.warehouses),
      uoms: by(ref?.uoms),
      qualityForms: by(ref?.qualityForms),
      accounts: new Map((ref?.accounts ?? []).map((a) => [a.number, a])),
      users: new Map(Object.values(MOCK_USERS).map((u) => [u.id, u])),
      organizationName: ref?.organization.name ?? "",
    };
  }, [ref]);
}
