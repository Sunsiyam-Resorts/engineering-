import {Router} from "express";
import type {AuthService} from "../auth/auth.service.js";
import {EngineeringService} from "../engineering/engineering.service.js";
import {canCoordinate} from "../authorization/permissions.js";
import {requireCoordinator} from "../middleware/security.js";
import {AuthError} from "../auth/errors.js";
import {readSchedulerSettings,schedulerSettingsBody} from "./settings.js";
export function schedulerSettingsRoutes(auth:AuthService) {
  const router=Router(), service=new EngineeringService(auth);
  router.get("/",async(_req,res)=>res.json(await readSchedulerSettings(auth.db,auth.config)));
  router.put("/",requireCoordinator,async(req,res)=>{
    const body=schedulerSettingsBody.parse(req.body);
    await auth.db.$transaction(async tx=>{
      const actor=await service.writeSession(tx,req.authSession!);
      if(!canCoordinate(actor.user.role)) throw new AuthError(403,"coordination_required");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('operations-settings',0))::text`;
      const existing=await tx.operationsSettings.findUnique({where:{id:"operations"}});
      if((existing?.updatedAt.toISOString() ?? null)!==body.expectedUpdatedAt) throw new AuthError(409,"record_changed");
      const {expectedUpdatedAt:_,...data}=body;
      await tx.operationsSettings.upsert({where:{id:"operations"},create:{id:"operations",...data},update:data});
      await service.log(tx,actor,"scheduler_settings_updated","operations_settings","operations",req.ip ?? "unknown",`${data.blockedReminderTime}; every ${data.blockedReminderEveryDays} day(s); ${auth.config.OPERATIONS_TIME_ZONE}`);
    });
    res.json(await readSchedulerSettings(auth.db,auth.config));
  });
  return router;
}
