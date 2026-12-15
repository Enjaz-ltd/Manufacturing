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
