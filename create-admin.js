const readline=require('readline');
const {initialize,createAccount}=require('./server');
function ask(label,hidden=false){
 return new Promise(resolve=>{
  const rl=readline.createInterface({input:process.stdin,output:process.stdout});
  if(hidden&&process.stdin.isTTY) {
   const write=rl._writeToOutput.bind(rl);
   rl._writeToOutput=text=>{if(!rl.hidden) write(text);};
   rl.question(label,value=>{rl.close();process.stdout.write('\n');resolve(value);});
   rl.hidden=true;
  } else rl.question(label,value=>{rl.close();resolve(value);});
 });
}
(async()=>{
 try {
  console.log('Создание отдельного администратора в SQL Server. Существующие аккаунты не изменяются.');
  const login=(await ask('Логин администратора (латиница, от 3 символов): ')).trim();
  const phone=(await ask('Телефон (10–15 цифр): ')).trim();
  const password=await ask('Пароль (от 8 символов, буква и цифра; ввод скрыт): ',true);
  const repeat=await ask('Повторите пароль: ',true);
  if(password!==repeat) throw new Error('Пароли не совпадают.');
  await initialize();
  await createAccount({firstName:'Администратор',lastName:'RelaxCaps',phone,login,password},true);
  console.log('Администратор создан. Войдите на http://localhost:3000/profile.html');
 } catch(error){console.error(error.message);process.exitCode=1;}
})();
