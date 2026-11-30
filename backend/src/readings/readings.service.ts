import type {AuthService} from "../auth/auth.service.js";
import type {AuthSession} from "../sessions/session.service.js";
import {Prisma} from "../generated/prisma/client.js";
import {EngineeringService} from "../engineering/engineering.service.js";
import {canCoordinate} from "../authorization/permissions.js";
import {AuthError} from "../auth/errors.js";
import type {MeterCreate,MeterUpdate,MeterReminders,ReadingCreate,ReadingUpdate} from "./readings.schemas.js";
const person={id:true,username:true,fullName:true} as const;
const snapshot=(r:{value:Prisma.Decimal;observedAt:Date;note:string})=>({value:r.value.toString(),observedAt:r.observedAt.toISOString(),note:r.note});
export class ReadingsService {
  private engineering:EngineeringService;
  constructor(private auth:AuthService){this.engineering=new EngineeringService(auth);}
  private coordinator(actor:AuthSession){if(!canCoordinate(actor.user.role)) throw new AuthError(403,"coordination_required");}
  async createMeter(actor:AuthSession,body:MeterCreate,ip:string){
    return this.auth.db.$transaction(async tx=>{
      const fresh=await this.engineering.writeSession(tx,actor);this.coordinator(fresh);
      await this.engineering.validAsset(tx,body.assetId);
      const meter=await tx.utilityMeter.create({data:body});
      await this.engineering.log(tx,fresh,"utility_meter_registered","asset",body.assetId,ip,`${meter.code}: ${meter.name} (${meter.unit})`);
      return meter;
    });
  }
  async updateMeter(actor:AuthSession,id:string,body:MeterUpdate,ip:string){
    return this.auth.db.$transaction(async tx=>{
      const fresh=await this.engineering.writeSession(tx,actor);this.coordinator(fresh);
      await tx.$queryRaw`SELECT id FROM "UtilityMeter" WHERE id=${id}::uuid FOR UPDATE`;
      const existing=await tx.utilityMeter.findUnique({where:{id}});
      if(!existing) throw new AuthError(404,"utility_meter_not_found");
      if(existing.updatedAt.toISOString()!==body.expectedUpdatedAt) throw new AuthError(409,"record_changed");
      const meter=await tx.utilityMeter.update({where:{id},data:{name:body.name,active:body.active}});
      await this.engineering.log(tx,fresh,"utility_meter_updated","asset",meter.assetId,ip,`${meter.code}: ${body.name}; active:${body.active}`);
      return meter;
    });
  }
  async configureReminders(actor:AuthSession,id:string,body:MeterReminders,ip:string){
    return this.auth.db.$transaction(async tx=>{
      const fresh=await this.engineering.writeSession(tx,actor);this.coordinator(fresh);
      await tx.$queryRaw`SELECT id FROM "UtilityMeter" WHERE id=${id}::uuid FOR UPDATE`;
      const meter=await tx.utilityMeter.findUnique({where:{id}});
      if(!meter) throw new AuthError(404,"utility_meter_not_found");
      if(meter.updatedAt.toISOString()!==body.expectedUpdatedAt) throw new AuthError(409,"record_changed");
      if(body.responsibleTechnicianId && !await tx.user.findFirst({where:{id:body.responsibleTechnicianId,active:true,role:"TECHNICIAN"}})) throw new AuthError(400,"technician_not_found");
      const {expectedUpdatedAt,...settings}=body;
      const saved=await tx.utilityMeter.update({where:{id},data:{...settings,reminderFirstDueAt:settings.reminderFirstDueAt ? new Date(settings.reminderFirstDueAt):null,reminderVersion:{increment:1}}});
      await this.engineering.log(tx,fresh,"utility_reminders_configured","asset",meter.assetId,ip,`${meter.code}: enabled:${body.reminderEnabled}; interval:${body.readingEveryHours}h; repeat:${body.reminderEveryMinutes}m; technician:${body.responsibleTechnicianId}; first check:${body.reminderFirstDueAt}`);
      return saved;
    });
  }
  private async validate(tx:Prisma.TransactionClient,meter:{id:string;kind:string},body:ReadingCreate,excluding?:string){
    const observedAt=new Date(body.observedAt);
    if(observedAt.getTime()>Date.now()+300000) throw new AuthError(400,"reading_in_future");
    const value=new Prisma.Decimal(body.value);
    if(meter.kind==="WATER"){
      const where={meterId:meter.id,...(excluding?{id:{not:excluding}}:{})};
      const [before,after]=await Promise.all([
        tx.utilityReading.findFirst({where:{...where,observedAt:{lt:observedAt}},orderBy:{observedAt:"desc"}}),
        tx.utilityReading.findFirst({where:{...where,observedAt:{gt:observedAt}},orderBy:{observedAt:"asc"}}),
      ]);
      if((before && value.lessThan(before.value)) || (after && value.greaterThan(after.value)))
        throw new AuthError(409,"water_reading_out_of_order");
    }
    const minute=Number(new Intl.DateTimeFormat("en-GB",{timeZone:this.auth.config.OPERATIONS_TIME_ZONE,minute:"2-digit"}).formatToParts(observedAt).find(p=>p.type==="minute")!.value);
    const slotAt=meter.kind==="GENERATOR" ? new Date(observedAt.getTime()-minute*60000-observedAt.getUTCSeconds()*1000-observedAt.getUTCMilliseconds()) : observedAt;
    if(await tx.utilityReading.findFirst({where:{meterId:meter.id,slotAt,...(excluding?{id:{not:excluding}}:{})}}))
      throw new AuthError(409,"reading_already_recorded");
    return {value,observedAt,slotAt,note:body.note};
  }
  async createReading(actor:AuthSession,meterId:string,body:ReadingCreate,ip:string){
    return this.auth.db.$transaction(async tx=>{
      const fresh=await this.engineering.writeSession(tx,actor);
      await tx.$queryRaw`SELECT id FROM "UtilityMeter" WHERE id=${meterId}::uuid FOR UPDATE`;
      const meter=await tx.utilityMeter.findUnique({where:{id:meterId}});
      if(!meter) throw new AuthError(404,"utility_meter_not_found");
      if(!meter.active) throw new AuthError(409,"utility_meter_inactive");
      await this.engineering.validAsset(tx,meter.assetId);
      const data=await this.validate(tx,meter,body);
      const reading=await tx.utilityReading.create({data:{...data,meterId,recordedById:fresh.userId},include:{recordedBy:{select:person}}});
      await this.engineering.log(tx,fresh,"utility_reading_recorded","asset",meter.assetId,ip,`${meter.code}: ${reading.value.toString()} ${meter.unit} at ${reading.observedAt.toISOString()}`);
      return reading;
    });
  }
  async updateReading(actor:AuthSession,meterId:string,id:string,body:ReadingUpdate,ip:string){
    return this.auth.db.$transaction(async tx=>{
      const fresh=await this.engineering.writeSession(tx,actor);this.coordinator(fresh);
      await tx.$queryRaw`SELECT id FROM "UtilityMeter" WHERE id=${meterId}::uuid FOR UPDATE`;
      const meter=await tx.utilityMeter.findUnique({where:{id:meterId}});
      const existing=await tx.utilityReading.findFirst({where:{id,meterId}});
      if(!meter || !existing) throw new AuthError(404,"utility_reading_not_found");
      if(existing.updatedAt.toISOString()!==body.expectedUpdatedAt) throw new AuthError(409,"record_changed");
      const data=await this.validate(tx,meter,body,id);
      const reading=await tx.utilityReading.update({where:{id},data,include:{recordedBy:{select:person}}});
      await tx.utilityReadingChange.create({data:{readingId:id,actorId:fresh.userId,before:snapshot(existing),after:snapshot(reading),reason:body.reason}});
      await this.engineering.log(tx,fresh,"utility_reading_corrected","asset",meter.assetId,ip,`${meter.code}: ${existing.value.toString()} -> ${reading.value.toString()} ${meter.unit}; ${body.reason}`);
      return reading;
    });
  }
  async listReadings(meterId:string,query:{page:number;from?:string;to?:string}){
    return this.auth.db.$transaction(async tx=>{
      const meter=await tx.utilityMeter.findUnique({where:{id:meterId},include:{responsibleTechnician:{select:person},asset:{select:{id:true,assetTag:true,name:true,active:true}}}});
      if(!meter) throw new AuthError(404,"utility_meter_not_found");
      const where={meterId,observedAt:{...(query.from?{gte:new Date(query.from)}:{}),...(query.to?{lt:new Date(query.to)}:{})}};
      const [rows,total,first,last,aggregate]=await Promise.all([
        tx.utilityReading.findMany({where,include:{recordedBy:{select:person},_count:{select:{changes:true}}},orderBy:{observedAt:"desc"},skip:(query.page-1)*20,take:20}),
        tx.utilityReading.count({where}),
        tx.utilityReading.findFirst({where,orderBy:{observedAt:"asc"}}),
        tx.utilityReading.findFirst({where,orderBy:{observedAt:"desc"}}),
        tx.utilityReading.aggregate({where,_avg:{value:true},_min:{value:true},_max:{value:true}}),
      ]);
      const readings=await Promise.all(rows.map(async row=>{
        const previous=meter.kind==="WATER" ? await tx.utilityReading.findFirst({where:{meterId,observedAt:{lt:row.observedAt}},orderBy:{observedAt:"desc"},select:{value:true,observedAt:true}}) : null;
        return {...row,increase:previous ? row.value.minus(previous.value).toString() : null,previousObservedAt:previous?.observedAt ?? null};
      }));
      return {meter,readings,total,page:query.page,limit:20,timeZone:this.auth.config.OPERATIONS_TIME_ZONE,
        summary:{firstValue:first?.value ?? null,lastValue:last?.value ?? null,
          increase:meter.kind==="WATER" && first && last && first.id!==last.id ? last.value.minus(first.value).toString() : null,
          average:meter.kind==="GENERATOR" ? aggregate._avg.value : null,min:aggregate._min.value,max:aggregate._max.value}};
    },{isolationLevel:"RepeatableRead"});
  }
}
