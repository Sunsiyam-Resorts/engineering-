import {Router} from "express";
import {z} from "zod";
import type {AuthService} from "../auth/auth.service.js";
import {requireCoordinator} from "../middleware/security.js";
import {AuthError} from "../auth/errors.js";
import {ReadingsService} from "./readings.service.js";
import {meterCreate,meterUpdate,meterReminders,meterQuery,readingCreate,readingUpdate,readingQuery} from "./readings.schemas.js";
export function readingsRoutes(auth:AuthService){
  const router=Router(),service=new ReadingsService(auth),id=z.uuid();
  const ip=(req:{ip?:string})=>req.ip ?? "unknown";
  router.get("/meters",async(req,res)=>{
    const q=meterQuery.parse(req.query);
    const where={...(q.kind?{kind:q.kind}:{}),...(q.assetId?{assetId:q.assetId}:{}),...(q.active?{active:q.active==="true"}:{}),
      ...(q.search?{OR:["name","code"].map(field=>({[field]:{contains:q.search,mode:"insensitive" as const}}))}:{})};
    const [meters,total]=await auth.db.$transaction([
      auth.db.utilityMeter.findMany({where,include:{asset:{select:{id:true,assetTag:true,name:true,active:true}},readings:{orderBy:{observedAt:"desc"},take:1},_count:{select:{readings:true}}},orderBy:{code:"asc"},skip:(q.page-1)*20,take:20}),
      auth.db.utilityMeter.count({where}),
    ]);
    res.json({meters,total,page:q.page,limit:20,timeZone:auth.config.OPERATIONS_TIME_ZONE});
  });
  router.post("/meters",requireCoordinator,async(req,res)=>res.status(201).json(await service.createMeter(req.authSession!,meterCreate.parse(req.body),ip(req))));
  router.patch("/meters/:id",requireCoordinator,async(req,res)=>res.json(await service.updateMeter(req.authSession!,id.parse(req.params.id),meterUpdate.parse(req.body),ip(req))));
  router.put("/meters/:id/reminders",requireCoordinator,async(req,res)=>res.json(await service.configureReminders(req.authSession!,id.parse(req.params.id),meterReminders.parse(req.body),ip(req))));
  router.get("/meters/:id/readings",async(req,res)=>res.json(await service.listReadings(id.parse(req.params.id),readingQuery.parse(req.query))));
  router.post("/meters/:id/readings",async(req,res)=>res.status(201).json(await service.createReading(req.authSession!,id.parse(req.params.id),readingCreate.parse(req.body),ip(req))));
  router.patch("/meters/:id/readings/:readingId",requireCoordinator,async(req,res)=>res.json(await service.updateReading(req.authSession!,id.parse(req.params.id),id.parse(req.params.readingId),readingUpdate.parse(req.body),ip(req))));
  router.get("/meters/:id/readings/:readingId/history",async(req,res)=>{
    const meterId=id.parse(req.params.id),readingId=id.parse(req.params.readingId);
    const q=z.object({page:z.coerce.number().int().min(1).max(100000).default(1)}).strict().parse(req.query);
    if(!await auth.db.utilityReading.findFirst({where:{id:readingId,meterId}})) throw new AuthError(404,"utility_reading_not_found");
    const [changes,total]=await auth.db.$transaction([
      auth.db.utilityReadingChange.findMany({where:{readingId},include:{actor:{select:{id:true,username:true,fullName:true}}},orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(q.page-1)*20,take:20}),
      auth.db.utilityReadingChange.count({where:{readingId}}),
    ]);res.json({changes,total,page:q.page,limit:20,timeZone:auth.config.OPERATIONS_TIME_ZONE});
  });
  return router;
}
