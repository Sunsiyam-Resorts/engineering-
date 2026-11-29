-- A separate migration commits the new enum value before it is used in predicates.
DROP INDEX "WorkOrder_one_active_plan";
CREATE UNIQUE INDEX "WorkOrder_one_active_plan" ON "WorkOrder" ("planId") WHERE "planId" IS NOT NULL AND status IN ('OPEN','IN_PROGRESS','WAITING');
DROP INDEX "WorkOrder_one_active_defect";
CREATE UNIQUE INDEX "WorkOrder_one_active_defect" ON "WorkOrder" ("sourceItemId") WHERE "sourceItemId" IS NOT NULL AND status IN ('OPEN','IN_PROGRESS','WAITING');
