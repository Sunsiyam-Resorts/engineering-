import {readingReminderIsCurrent} from "./reading-reminders.js";
import type { Database } from "../database/client.js";
export async function scheduledReminderIsCurrent(db:Database,notification:{
  meterId?:string|null;meterPeriodStart?:Date|null;meterPeriodEnd?:Date|null;meterScheduleVersion?:number|null;
  kind:string;followUpDate:Date|null;recipientId:string;
  workOrder:{status:string;blockedFollowUpAt:Date|null;blockedOwnerId:string|null;assignedToId:string|null;managerId:string|null}|null;
}) {
  if(notification.kind==="MISSING_UTILITY_READING")return readingReminderIsCurrent(db,notification);
  if(notification.kind!=="BLOCKED_FOLLOW_UP") return true;
  const order=notification.workOrder;
  if(!order || order.status!=="WAITING" || !order.blockedFollowUpAt || !notification.followUpDate ||
     order.blockedFollowUpAt.getTime()!==notification.followUpDate.getTime()) return false;
  if([order.blockedOwnerId,order.assignedToId].includes(notification.recipientId)) return true;
  const designated=order.managerId ? await db.user.findFirst({where:{id:order.managerId,active:true,role:{in:["MANAGER","ADMIN"]}},select:{id:true}}) : null;
  if(designated) return designated.id===notification.recipientId;
  return !!await db.user.findFirst({where:{id:notification.recipientId,active:true,role:{in:["MANAGER","ADMIN"]}},select:{id:true}});
}
