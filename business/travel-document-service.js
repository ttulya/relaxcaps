'use strict';
const {fail}=require('./errors');
const {Booking}=require('./models');
class TravelDocumentService {
 constructor({bookings,payments,clock}){Object.assign(this,{bookings,payments,clock});}
 requireAdmin(actor){if(!actor?.isAdmin)fail('ADMIN_REQUIRED','Доступ только для администратора.',actor?403:401);}
 async prepare(actor,bookingId,input={}){
  this.requireAdmin(actor);
  const booking=await this.bookings.get(actor,bookingId);
  if(booking.status==='cancelled')fail('DOCUMENT_CANCELLED','По отменённой брони справка не оформляется. Можно скачать квитанцию о возврате.',409);
  for(const [key,max] of [['employer',180],['tripReference',180]]){
   if(input[key]!==undefined && (typeof input[key]!=='string'||input[key].trim().length>max||/[\x00-\x1f\x7f]/.test(input[key])))fail('DOCUMENT_VALIDATION','Название организации и основание командировки: до 180 символов без переносов строк.');
  }
  let payment=null;
  try{({payment}=await this.payments.receipt(actor,bookingId));}catch(error){if(error.code!=='RECEIPT_NOT_FOUND')throw error;}
  return {booking,payment,employer:input.employer?.trim()||'',tripReference:input.tripReference?.trim()||'',issuer:actor.login||[actor.firstName,actor.lastName].filter(Boolean).join(' ')||String(actor.id),completed:booking.status==='done'&&Booking.end(booking)<=this.clock.now().getTime(),demo:true};
 }
}
module.exports={TravelDocumentService};
