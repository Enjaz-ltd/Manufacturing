import type { Attachment } from "./common";

/** Manufacturing module entities. Slices are added module by module. */

export type WorkCenterType = "line" | "machine" | "manual";

export interface WorkCenter {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  type: WorkCenterType;
  zoneId: string | null;
  responsibleUserId: string | null;
  isActive: boolean;
  notes: string;
  costCenterId: string;
  defaultWorkers: number;
  setupMinutes: number;
  cleanupMinutes: number;
  laborRatePerHour: number;
  machineRatePerHour: number;
  equipment: { assetId: string }[];
  /** Empty = everyone allowed */
  allowedEmployees: { employeeId: string }[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export interface Operation {
  id: string;
  code: string;
  name: string;
  organizationId: string;
  /** Suggested when the template is added to a BOM */
  defaultWorkCenterId: string | null;
  /** Per BOM base quantity */
  runMinutes: number;
  /** null = take from the work center; 0 = automatic or waiting */
  workers: number | null;
  /** Not costed (cooling, drying) */
  waitMinutes: number;
  usesMachine: boolean;
  machineMinutes: number;
  /** Rich text shown to the worker on the work order */
  instructions: string;
  attachments: Attachment[];
  qualityFormId: string | null;
  isActive: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}
