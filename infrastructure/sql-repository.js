'use strict';
const {query:defaultQuery, param} = require('./sql-client');

const columns = `Id AS id, UserId AS userId, Name AS name, Phone AS phone,
 CONVERT(varchar(10),BookingDate,23) AS date, CONVERT(varchar(5),BookingTime,108) AS time,
 Duration AS duration, Status AS status, CapsuleId AS capsuleId, AmountKzt AS amount,
 UsdCents AS usdCents, ExchangeRate AS rate, 'KZT' AS currency,
 PaymentStatus AS paymentStatus, CONVERT(varchar(33),CreatedAt,126) AS createdAt`;
const paymentColumns = `Id AS id, BookingId AS bookingId, UserId AS userId, AmountKzt AS amount,
 Method AS method, Status AS status, Reference AS reference, IdempotencyKey AS idempotencyKey,
 CONVERT(varchar(33),CreatedAt,126)+'Z' AS createdAt, CONVERT(varchar(33),RefundedAt,126)+'Z' AS refundedAt,
 'KZT' AS currency, CAST(1 AS bit) AS demo`;
class SqlRepository {
  constructor({query = defaultQuery} = {}) { this.query = query; }
  async initialize() {
    await this.query(`IF COL_LENGTH('dbo.Bookings','CapsuleId') IS NULL ALTER TABLE dbo.Bookings ADD CapsuleId varchar(10) NULL;
      IF COL_LENGTH('dbo.Bookings','AmountKzt') IS NULL ALTER TABLE dbo.Bookings ADD AmountKzt int NULL;
      IF COL_LENGTH('dbo.Bookings','UsdCents') IS NULL ALTER TABLE dbo.Bookings ADD UsdCents int NULL;
      IF COL_LENGTH('dbo.Bookings','ExchangeRate') IS NULL ALTER TABLE dbo.Bookings ADD ExchangeRate decimal(12,4) NULL;
      IF COL_LENGTH('dbo.Bookings','PaymentStatus') IS NULL ALTER TABLE dbo.Bookings ADD PaymentStatus varchar(20) NOT NULL CONSTRAINT DF_Bookings_PaymentStatus DEFAULT 'unpaid';
      IF OBJECT_ID('dbo.RelaxCapsPayments','U') IS NULL CREATE TABLE dbo.RelaxCapsPayments (
        Id varchar(34) NOT NULL PRIMARY KEY, BookingId varchar(34) NOT NULL,
        UserId int NOT NULL, AmountKzt int NOT NULL CHECK (AmountKzt>0),
        Method varchar(20) NOT NULL, Status varchar(20) NOT NULL,
        Reference varchar(100) NOT NULL, IdempotencyKey varchar(100) NOT NULL UNIQUE,
        CreatedAt datetime2 NOT NULL, RefundedAt datetime2 NULL,
        CONSTRAINT FK_RelaxCapsPayments_Bookings FOREIGN KEY (BookingId) REFERENCES dbo.Bookings(Id)
      );`);
  }
  async listBookings() { return this.query(`SELECT ${columns} FROM dbo.Bookings ORDER BY BookingDate DESC,BookingTime DESC`); }
  async getBooking(id) { return (await this.query(`SELECT ${columns} FROM dbo.Bookings WHERE Id=@id`, [param('@id','VarChar',id)]))[0] || null; }
  bookingParameters(booking) {
    return [param('@id','VarChar',booking.id), param('@user','Int',booking.userId),
      param('@name','NVarChar',booking.name), param('@phone','NVarChar',booking.phone),
      param('@date','VarChar',booking.date), param('@time','VarChar',booking.time),
      param('@duration','Int',booking.duration), param('@status','VarChar',booking.status),
      param('@capsule','VarChar',booking.capsuleId), param('@amount','Int',booking.amount),
      param('@usd','Int',booking.usdCents), param('@rate','Decimal',booking.rate), param('@paymentStatus','VarChar',booking.paymentStatus)];
  }
  bookingStatement() {
    return `IF EXISTS (SELECT 1 FROM dbo.Bookings WITH (UPDLOCK,HOLDLOCK) WHERE Id=@id)
      UPDATE dbo.Bookings SET Name=@name,Phone=@phone,BookingDate=CONVERT(date,@date),BookingTime=CONVERT(time,@time),
      Duration=@duration,Status=@status,CapsuleId=@capsule,AmountKzt=@amount,UsdCents=@usd,ExchangeRate=@rate,PaymentStatus=@paymentStatus WHERE Id=@id;
      ELSE INSERT INTO dbo.Bookings (Id,UserId,Name,Phone,BookingDate,BookingTime,Duration,Status,CapsuleId,AmountKzt,UsdCents,ExchangeRate,PaymentStatus,CreatedAt)
      VALUES (@id,@user,@name,@phone,CONVERT(date,@date),CONVERT(time,@time),@duration,@status,@capsule,@amount,@usd,@rate,@paymentStatus,SYSUTCDATETIME());`;
  }
  async saveBooking(booking) {
    await this.query(`SET XACT_ABORT ON; BEGIN TRANSACTION; ${this.bookingStatement()} COMMIT;`, this.bookingParameters(booking));
  }
  async deleteBooking(id) { await this.query('DELETE FROM dbo.Bookings WHERE Id=@id', [param('@id','VarChar',id)]); }
  async listPayments() { return this.query(`SELECT ${paymentColumns} FROM dbo.RelaxCapsPayments ORDER BY CreatedAt,Id`); }
  async getPaymentByKey(key) {
    return (await this.query(`SELECT ${paymentColumns} FROM dbo.RelaxCapsPayments WHERE IdempotencyKey=@key`, [param('@key','VarChar',key)]))[0] || null;
  }
  async saveSettlement(booking, payment) {
    await this.query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
      ${this.bookingStatement()}
      IF EXISTS (SELECT 1 FROM dbo.RelaxCapsPayments WITH (UPDLOCK,HOLDLOCK) WHERE Id=@pid)
        UPDATE dbo.RelaxCapsPayments SET Status=@pstatus,RefundedAt=CONVERT(datetime2,@refunded,127) WHERE Id=@pid;
      ELSE INSERT INTO dbo.RelaxCapsPayments (Id,BookingId,UserId,AmountKzt,Method,Status,Reference,IdempotencyKey,CreatedAt,RefundedAt)
        VALUES (@pid,@id,@payer,@paidAmount,@method,@pstatus,@reference,@key,CONVERT(datetime2,@created,127),CONVERT(datetime2,@refunded,127));
      COMMIT;`, [...this.bookingParameters(booking), param('@pid','VarChar',payment.id),
      param('@payer','Int',payment.userId), param('@paidAmount','Int',payment.amount),
      param('@method','VarChar',payment.method), param('@pstatus','VarChar',payment.status),
      param('@reference','VarChar',payment.reference), param('@key','VarChar',payment.idempotencyKey),
      param('@created','VarChar',payment.createdAt), param('@refunded','VarChar',payment.refundedAt)]);
  }
}
module.exports = {SqlRepository};
