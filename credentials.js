const {randomBytes,pbkdf2,timingSafeEqual}=require('crypto');
const {promisify}=require('util');
const derive=promisify(pbkdf2);
function validatePassword(password) {
  if(typeof password!=='string'||password.length<8||password.length>128||!/\p{L}/u.test(password)||!/[0-9]/.test(password))
    return 'Пароль: 8–128 символов, минимум одна буква и одна цифра.';
  return null;
}
async function hashPassword(password) {
  const salt=randomBytes(32).toString('base64');
  const iterations=210000;
  const hash=(await derive(password,Buffer.from(salt,'base64'),iterations,64,'sha512')).toString('base64');
  return {hash,salt,iterations};
}
async function verifyPassword(password,user) {
  if(typeof password!=='string'||!password.length||password.length>128) return false;
  const hash=await derive(password,user?Buffer.from(user.salt,'base64'):Buffer.alloc(32),user?.iterations||210000,64,'sha512');
  const expected=user?Buffer.from(user.hash,'base64'):Buffer.alloc(64);
  return Boolean(user?.iterations)&&expected.length===hash.length&&timingSafeEqual(expected,hash);
}
module.exports={validatePassword,hashPassword,verifyPassword};
