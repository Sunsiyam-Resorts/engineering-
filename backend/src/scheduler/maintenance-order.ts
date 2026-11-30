import type { Prisma } from "../generated/prisma/client.js";
type Plan = Prisma.MaintenancePlanGetPayload<{include:{items:true}}>;
export function maintenanceOrderData(plan:Plan, createdById:string, assignedToId:string|null):Prisma.WorkOrderUncheckedCreateInput {
  return {
    title:plan.title, asset:plan.asset, assetId:plan.assetId, managerId:plan.managerId,
    approvalRequired:true, description:plan.description, priority:"NORMAL",
    dueAt:plan.nextDueAt, planId:plan.id, assignedToId, createdById,
    items:{create:plan.items.map(({label,required,position,readingUnit,section})=>({label,required,position,readingUnit,section}))},
  };
}
