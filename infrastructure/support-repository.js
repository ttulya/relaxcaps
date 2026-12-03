'use strict';
const {query:defaultQuery,param}=require('./sql-client');
class MemorySupportRepository {
  constructor(){this.threads=new Map();this.messages=new Map();this.nextMessage=1;}
  async initialize(){}
  async create(thread,body){this.threads.set(thread.id,structuredClone(thread));this.messages.set(thread.id,[]);await this.append(thread.id,'guest',body,thread.createdAt);}
  async get(id){return structuredClone(this.threads.get(id)||null);}
  async find(userId,guestHash,now){return structuredClone([...this.threads.values()].filter(t=>userId?t.userId===userId:!t.userId&&t.guestHash===guestHash&&t.guestExpires>now).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]||null);}
  async list(){return Promise.all([...this.threads.values()].map(async t=>{const m=this.messages.get(t.id)||[];return {...structuredClone(t),lastMessage:m.at(-1)?.body||'',lastSender:m.at(-1)?.senderRole||'guest',unread:m.filter(x=>x.senderRole==='guest'&&x.createdAt>(t.adminReadAt||'')).length};}));}
  async history(id){return structuredClone(this.messages.get(id)||[]);}
  async append(id,senderRole,body,createdAt){const m={id:this.nextMessage++,senderRole,body,createdAt};this.messages.get(id).push(m);this.threads.get(id).updatedAt=createdAt;return structuredClone(m);}
  async status(id,status,now){Object.assign(this.threads.get(id),{status,updatedAt:now});}
  async markRead(id,role,now){this.threads.get(id)[role==='admin'?'adminReadAt':'guestReadAt']=now;}
}
const fields=`Id AS id,UserId AS userId,GuestHash AS guestHash,CONVERT(varchar(33),GuestExpires,126)+'Z' AS guestExpires,
 Name AS name,ClaimedLogin AS login,Contact AS contact,Subject AS subject,Status AS status,
 CONVERT(varchar(33),CreatedAt,126)+'Z' AS createdAt,CONVERT(varchar(33),UpdatedAt,126)+'Z' AS updatedAt,
 CONVERT(varchar(33),AdminReadAt,126)+'Z' AS adminReadAt,CONVERT(varchar(33),GuestReadAt,126)+'Z' AS guestReadAt`;
class SqlSupportRepository {
  constructor({query=defaultQuery}={}){this.query=query;}
  async initialize(){await this.query(`IF OBJECT_ID('dbo.RelaxCapsSupportThreads','U') IS NULL BEGIN
    CREATE TABLE dbo.RelaxCapsSupportThreads (
      Id varchar(36) NOT NULL PRIMARY KEY,UserId int NULL REFERENCES dbo.Users(Id) ON DELETE SET NULL,
      GuestHash char(64) NOT NULL,GuestExpires datetime2 NOT NULL,Name nvarchar(100) NOT NULL,
      ClaimedLogin nvarchar(100) NOT NULL,Contact nvarchar(180) NOT NULL,Subject nvarchar(100) NOT NULL,
      Status varchar(10) NOT NULL CHECK(Status IN ('open','closed')),CreatedAt datetime2 NOT NULL,
      UpdatedAt datetime2 NOT NULL,AdminReadAt datetime2 NULL,GuestReadAt datetime2 NULL);
    CREATE INDEX IX_RelaxCapsSupport_User ON dbo.RelaxCapsSupportThreads(UserId,UpdatedAt);
    CREATE INDEX IX_RelaxCapsSupport_Guest ON dbo.RelaxCapsSupportThreads(GuestHash);
    END;
    IF OBJECT_ID('dbo.RelaxCapsSupportMessages','U') IS NULL BEGIN
    CREATE TABLE dbo.RelaxCapsSupportMessages (
      Id bigint IDENTITY(1,1) NOT NULL PRIMARY KEY,ThreadId varchar(36) NOT NULL REFERENCES dbo.RelaxCapsSupportThreads(Id) ON DELETE CASCADE,
      SenderRole varchar(10) NOT NULL CHECK(SenderRole IN ('guest','admin')),Body nvarchar(2000) NOT NULL,
      CreatedAt datetime2 NOT NULL);
    CREATE INDEX IX_RelaxCapsSupport_Messages ON dbo.RelaxCapsSupportMessages(ThreadId,Id); END;`);}
  async create(t,body){await this.query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
    INSERT INTO dbo.RelaxCapsSupportThreads(Id,UserId,GuestHash,GuestExpires,Name,ClaimedLogin,Contact,Subject,Status,CreatedAt,UpdatedAt)
    VALUES(@id,@user,@hash,@expires,@name,@login,@contact,@subject,'open',@now,@now);
    INSERT INTO dbo.RelaxCapsSupportMessages(ThreadId,SenderRole,Body,CreatedAt) VALUES(@id,'guest',@body,@now); COMMIT;`,[
    param('@id','VarChar',t.id),param('@user','Int',t.userId),param('@hash','Char',t.guestHash),param('@expires','DateTime2',t.guestExpires),
    param('@name','NVarChar',t.name),param('@login','NVarChar',t.login),param('@contact','NVarChar',t.contact),param('@subject','NVarChar',t.subject),param('@body','NVarChar',body),param('@now','DateTime2',t.createdAt)]);}
  async get(id){return(await this.query(`SELECT ${fields} FROM dbo.RelaxCapsSupportThreads WHERE Id=@id`,[param('@id','VarChar',id)]))[0]||null;}
  async find(userId,guestHash,now){return(await this.query(`SELECT TOP(1) ${fields} FROM dbo.RelaxCapsSupportThreads
    WHERE (@user IS NOT NULL AND UserId=@user) OR (@user IS NULL AND UserId IS NULL AND GuestHash=@hash AND GuestExpires>@now)
    ORDER BY UpdatedAt DESC,Id`,[param('@user','Int',userId),param('@hash','Char',guestHash||''),param('@now','DateTime2',now)]))[0]||null;}
  async history(id){return this.query(`SELECT TOP(200) Id AS id,SenderRole AS senderRole,Body AS body,CONVERT(varchar(33),CreatedAt,126)+'Z' AS createdAt
    FROM dbo.RelaxCapsSupportMessages WHERE ThreadId=@id ORDER BY Id`,[param('@id','VarChar',id)]);}
  async append(id,role,body,now){const rows=await this.query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
    UPDATE dbo.RelaxCapsSupportThreads WITH(UPDLOCK) SET UpdatedAt=@now WHERE Id=@id;
    INSERT INTO dbo.RelaxCapsSupportMessages(ThreadId,SenderRole,Body,CreatedAt)
    OUTPUT inserted.Id AS id,inserted.SenderRole AS senderRole,inserted.Body AS body,CONVERT(varchar(33),inserted.CreatedAt,126)+'Z' AS createdAt
    VALUES(@id,@role,@body,@now); COMMIT;`,[param('@id','VarChar',id),param('@role','VarChar',role),param('@body','NVarChar',body),param('@now','DateTime2',now)]);return rows[0];}
  async list(){return this.query(`SELECT TOP(100) ${fields},
    (SELECT TOP(1) Body FROM dbo.RelaxCapsSupportMessages m WHERE m.ThreadId=t.Id ORDER BY m.Id DESC) AS lastMessage,
    (SELECT TOP(1) SenderRole FROM dbo.RelaxCapsSupportMessages m WHERE m.ThreadId=t.Id ORDER BY m.Id DESC) AS lastSender,
    (SELECT COUNT(*) FROM dbo.RelaxCapsSupportMessages m WHERE m.ThreadId=t.Id AND m.SenderRole='guest' AND (t.AdminReadAt IS NULL OR m.CreatedAt>t.AdminReadAt)) AS unread
    FROM dbo.RelaxCapsSupportThreads t ORDER BY UpdatedAt DESC,Id`);}
  async status(id,status,now){await this.query('UPDATE dbo.RelaxCapsSupportThreads SET Status=@status,UpdatedAt=@now WHERE Id=@id',[param('@id','VarChar',id),param('@status','VarChar',status),param('@now','DateTime2',now)]);}
  async markRead(id,role,now){await this.query(`UPDATE dbo.RelaxCapsSupportThreads SET ${role==='admin'?'AdminReadAt':'GuestReadAt'}=@now WHERE Id=@id`,[param('@id','VarChar',id),param('@now','DateTime2',now)]);}
}
module.exports={MemorySupportRepository,SqlSupportRepository};
