export type AssetCondition =
  | "UNKNOWN"
  | "IN_SERVICE"
  | "RESTRICTED"
  | "OUT_OF_SERVICE";
export const conditionLabels: Record<AssetCondition, string> = {
  UNKNOWN: "Not assessed",
  IN_SERVICE: "In service",
  RESTRICTED: "Restricted use",
  OUT_OF_SERVICE: "Out of service",
};
export type Asset = {
  condition: AssetCondition;
  id: string;
  assetTag: string;
  name: string;
  location: string;
  department: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  active: boolean;
  updatedAt: string;
  _count?: { workOrders: number; plans: number };
};
export type AssetsData = {
  assets: Asset[];
  total: number;
  page: number;
  limit: number;
};
