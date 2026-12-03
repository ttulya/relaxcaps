'use strict';
const assert=require('node:assert/strict');
const {query}=require('../infrastructure/sql-client');
(async()=>{
 const rows=await query(`SET NOCOUNT ON; SET XACT_ABORT ON;
 CREATE TABLE #Lab8TransactionProbe (Id int NOT NULL PRIMARY KEY,Value nvarchar(40) NOT NULL);
 INSERT INTO #Lab8TransactionProbe VALUES(1,N'created');
 DECLARE @created nvarchar(40)=(SELECT Value FROM #Lab8TransactionProbe WHERE Id=1);
 UPDATE #Lab8TransactionProbe SET Value=N'updated' WHERE Id=1;
 DECLARE @updated nvarchar(40)=(SELECT Value FROM #Lab8TransactionProbe WHERE Id=1);
 DECLARE @rolledBack bit=0,@errorNumber int=NULL;
 BEGIN TRY
  BEGIN TRANSACTION;
  UPDATE #Lab8TransactionProbe SET Value=N'should roll back' WHERE Id=1;
  INSERT INTO #Lab8TransactionProbe(Id,Value) VALUES(2,NULL);
  COMMIT;
 END TRY
 BEGIN CATCH
  SET @errorNumber=ERROR_NUMBER();
  IF XACT_STATE()<>0 ROLLBACK;
  SET @rolledBack=1;
 END CATCH;
 DECLARE @after nvarchar(40)=(SELECT Value FROM #Lab8TransactionProbe WHERE Id=1);
 DECLARE @count int=(SELECT COUNT(*) FROM #Lab8TransactionProbe);
 DELETE FROM #Lab8TransactionProbe WHERE Id=1;
 SELECT @created AS created,@updated AS updated,@rolledBack AS rolledBack,@errorNumber AS errorNumber,
 @after AS afterRollback,@count AS rowsAfterRollback,(SELECT COUNT(*) FROM #Lab8TransactionProbe) AS rowsAfterDelete;
 DROP TABLE #Lab8TransactionProbe;`);
 const r=rows[0];assert.equal(r.created,'created');assert.equal(r.updated,'updated');assert.equal(Boolean(r.rolledBack),true);assert.equal(r.errorNumber,515);assert.equal(r.afterRollback,'updated');assert.equal(r.rowsAfterRollback,1);assert.equal(r.rowsAfterDelete,0);
 console.log(JSON.stringify({ok:true,database:'SQL Server / RelaxCapsConnectedDB',isolation:'connection-local temporary table',...r},null,2));
})().catch(error=>{console.error('SQL transaction verification failed:',error.message);process.exitCode=1;});
