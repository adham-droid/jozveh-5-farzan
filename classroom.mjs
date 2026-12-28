// Disabled by default. This module does not read or write the legacy FARZAN_KV.
const PREFIX='/api/classroom/v1/',NOTICE='classroom-academic-v1';
const MAX_BODY=24576,MAX_STUDENTS=100;
const allowed={
 math:/^m(?:1-[1-4]|2-[1-5]|3-[1-4]|4-[1-4]|5-[1-4]|6-[1-4]|7-[1-3])$/,
 science:/^s(?:[1-9]|1[0-2])$/,
 persian:/^(?:p(?:[1-9]|1[0-7])|j-fa-0)$/,
 writing:/^w(?:[1-9]|1[0-7])$/,
 social:/^soc(?:[1-9]|1[0-9]|20|21)$/
};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const err=(code,msg)=>json({ok:false,error:msg},code);
function randomHex(bytes=32){return [...crypto.getRandomValues(new Uint8Array(bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function hash(v){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const bearer=r=>r.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1]||'';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
function equal(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
const sq=(db,q,...p)=>db.prepare(q).bind(...p);
async function body(r){
 if(!r.headers.get('Content-Type')?.toLowerCase().includes('application/json'))throw Object.assign(Error('JSON required'),{code:415});
 if(Number(r.headers.get('Content-Length')||0)>MAX_BODY)throw Object.assign(Error('Body too large'),{code:413});
 let t=await r.text();if(new TextEncoder().encode(t).length>MAX_BODY)throw Object.assign(Error('Body too large'),{code:413});
 let o;try{o=JSON.parse(t)}catch(_){throw Object.assign(Error('Invalid JSON'),{code:400})}
 if(!o||Array.isArray(o)||typeof o!=='object')throw Object.assign(Error('Object required'),{code:400});return o
}
const keys=(o,arr)=>Object.keys(o).every(x=>arr.includes(x));
function fullName(v){let x=String(v??'').normalize('NFC').trim().replace(/\s+/g,' ');return x.length>=3&&x.length<=80&&x.includes(' ')&&/^[\p{L}\p{M} .‌\-]+$/u.test(x)?x:null}
function classTitle(v){let x=String(v??'').normalize('NFC').trim();return x.length>=2&&x.length<=80&&/^[\p{L}\p{M}\p{N} .‌\-]+$/u.test(x)?x:null}
async function teacher(r,db,id){const t=bearer(r);if(!t||!uuid(id))return null;return sq(db,'SELECT id,title,created_at,closed FROM classroom_classes WHERE id=? AND teacher_hash=?',id,await hash(t)).first()}
async function student(r,db){const t=bearer(r);if(!t)return null;return sq(db,'SELECT s.id,s.class_id,s.enrolled_at,c.closed FROM classroom_students s JOIN classroom_classes c ON c.id=s.class_id WHERE s.token_hash=?',await hash(t)).first()}
function checkResults(v){
 if(!Array.isArray(v)||v.length<1||v.length>126)return null;
 let seen=new Set(),total=0,correct=0,blank=0;const rows=[];
 for(const a of v){
  if(!a||typeof a!=='object'||!keys(a,['book','scope','total','correct','blank'])||!Object.hasOwn(allowed,a.book)||typeof a.scope!=='string'||!allowed[a.book].test(a.scope))return null;
  let k=a.book+':'+a.scope;if(seen.has(k))return null;seen.add(k);
  if(![a.total,a.correct,a.blank].every(Number.isInteger)||a.total<1||a.total>160||a.correct<0||a.blank<0||a.correct+a.blank>a.total)return null;
  total+=a.total;correct+=a.correct;blank+=a.blank;
  rows.push({book:a.book,scope:a.scope,total:a.total,correct:a.correct,blank:a.blank});
 }
 if(total>160)return null;return {total,correct,blank,rows:rows.sort((a,b)=>(a.book+':'+a.scope).localeCompare(b.book+':'+b.scope))}
}
export async function handleClassroom(request,env){
 const url=new URL(request.url);if(!url.pathname.startsWith(PREFIX))return null;
 // No hidden default secret, no reuse of the legacy authentication, and no data while disabled.
 if(env.CLASSROOM_ENABLED!=='true'||!env.CLASSROOM_DB||typeof env.CLASSROOM_ADMIN_TOKEN!=='string'||env.CLASSROOM_ADMIN_TOKEN.length<32)return err(503,'حالت کلاسی فعال نیست.');
 if(url.protocol!=='https:'&&env.CLASSROOM_TEST!=='true')return err(400,'HTTPS لازم است');
 const db=env.CLASSROOM_DB,path=url.pathname.slice(PREFIX.length),now=Date.now();
 // Never take credentials from URLs, and only accept native/same-origin requests; no cross-origin wildcard.
 if(url.search)return err(400,'Query parameters not accepted');
 try{
  if(path==='notice'&&request.method==='GET')return json({ok:true,version:NOTICE,books:Object.keys(allowed),data:'نام، شناسه کلاس و تعداد درست/غلط/بی‌پاسخ به تفکیک درس؛ بدون پاسخ آزاد، عکس، صدا یا اطلاعات مذهبی. فقط معلم همین کلاس. رضایت والد/سرپرست لازم است.'});
  if(path==='admin/classes'&&request.method==='POST'){
   const t=bearer(request);if(!t||!equal(await hash(t),await hash(env.CLASSROOM_ADMIN_TOKEN)))return err(401,'Unauthorized');
   const b=await body(request),title=classTitle(b.title);if(!keys(b,['title'])||!title)return err(400,'عنوان کلاس نامعتبر است.');
   const id=crypto.randomUUID(),token=randomHex(32);
   await sq(db,'INSERT INTO classroom_classes(id,title,teacher_hash,created_at) VALUES(?,?,?,?)',id,title,await hash(token),now).run();
   return json({ok:true,classId:id,title,teacherToken:token},201);
  }
  let match=path.match(/^teacher\/([^/]+)\/(invites|report|close)$/);
  if(match){const [,id,action]=match,c=await teacher(request,db,id);if(!c)return err(401,'Unauthorized');
   if(action==='invites'&&request.method==='POST'){
    if(c.closed)return err(409,'کلاس بسته شده است.');
    const count=await sq(db,'SELECT COUNT(*) AS n FROM classroom_students WHERE class_id=?',id).first();if(count.n>=MAX_STUDENTS)return err(409,'ظرفیت کلاس تکمیل است.');
    const code=randomHex(12);await sq(db,'INSERT INTO classroom_invites(token_hash,class_id,expires_at) VALUES(?,?,?)',await hash(code),id,now+7*86400000).run();
    return json({ok:true,inviteCode:code,expiresAt:now+7*86400000},201);
   }
   if(action==='report'&&request.method==='GET'){
    const students=(await sq(db,'SELECT id,full_name,enrolled_at FROM classroom_students WHERE class_id=? ORDER BY full_name,id',id).all()).results;
    const attempts=(await sq(db,'SELECT a.student_id,COUNT(*) AS attempts,MAX(a.taken_at) AS latest,SUM(a.total) AS total,SUM(a.correct) AS correct,SUM(a.blank) AS blank FROM classroom_attempts a JOIN classroom_students s ON s.id=a.student_id WHERE s.class_id=? GROUP BY a.student_id',id).all()).results;
    const scopes=(await sq(db,'SELECT r.student_id,r.book,r.scope,SUM(r.total) AS total,SUM(r.correct) AS correct,SUM(r.blank) AS blank,COUNT(*) AS attempts FROM classroom_scope_results r JOIN classroom_students s ON s.id=r.student_id WHERE s.class_id=? GROUP BY r.student_id,r.book,r.scope ORDER BY r.book,r.scope',id).all()).results;
    return json({ok:true,classId:id,title:c.title,closed:!!c.closed,students,attempts,scopes});
   }
   if(action==='close'&&request.method==='POST'){await sq(db,'UPDATE classroom_classes SET closed=1 WHERE id=?',id).run();return json({ok:true})}
   return err(405,'Method not allowed');
  }
  match=path.match(/^teacher\/([^/]+)\/students\/([^/]+)$/);
  if(match&&request.method==='DELETE'){const [,id,sid]=match,c=await teacher(request,db,id);if(!c||!uuid(sid))return err(401,'Unauthorized');
   await sq(db,'DELETE FROM classroom_students WHERE id=? AND class_id=?',sid,id).run();return json({ok:true})}
  if(path==='enroll'&&request.method==='POST'){
   const b=await body(request),name=fullName(b.fullName),code=String(b.inviteCode||'').trim().toLowerCase();
   if(!keys(b,['fullName','inviteCode','noticeVersion','guardianApproved'])||!name||!/^[0-9a-f]{24}$/.test(code)||b.noticeVersion!==NOTICE||b.guardianApproved!==true)return err(400,'نام کامل، کد معتبر و تأیید سرپرست لازم است.');
   const ih=await hash(code),sid=crypto.randomUUID(),token=randomHex(32);
   // One-use invite and class capacity checked inside the atomic batch; no possibility of claiming another student's account by name.
   const rows=await db.batch([
    sq(db,'INSERT INTO classroom_students(id,class_id,full_name,token_hash,invite_hash,enrolled_at,notice_version) SELECT ?,i.class_id,?,?,?,?,? FROM classroom_invites i JOIN classroom_classes c ON c.id=i.class_id WHERE i.token_hash=? AND i.used_by IS NULL AND i.expires_at>=? AND c.closed=0 AND (SELECT COUNT(*) FROM classroom_students s WHERE s.class_id=i.class_id)<?',sid,name,await hash(token),ih,now,NOTICE,ih,now,MAX_STUDENTS),
    sq(db,'UPDATE classroom_invites SET used_by=? WHERE token_hash=? AND used_by IS NULL AND EXISTS (SELECT 1 FROM classroom_students WHERE id=?)',sid,ih,sid)
   ]);
   if(!rows[0]?.meta?.changes)return err(403,'کد دعوت نامعتبر، استفاده‌شده، منقضی یا کلاس بسته است.');
   const p=await sq(db,'SELECT s.class_id,c.title FROM classroom_students s JOIN classroom_classes c ON c.id=s.class_id WHERE s.id=?',sid).first();
   return json({ok:true,studentId:sid,classId:p.class_id,classTitle:p.title,studentToken:token,noticeVersion:NOTICE,enrolledAt:now},201);
  }
  if(path==='student/attempts'&&request.method==='POST'){
   const s=await student(request,db);if(!s)return err(401,'Unauthorized');if(s.closed)return err(409,'کلاس بسته شده است.');
   const b=await body(request),r=checkResults(b.results);if(!keys(b,['eventId','takenAt','results'])||!uuid(b.eventId)||!Number.isInteger(b.takenAt)||b.takenAt<s.enrolled_at||b.takenAt>now+5*60000||!r)return err(400,'گزارش نامعتبر است.');
   const ph=await hash(JSON.stringify({takenAt:b.takenAt,rows:r.rows})),id=b.eventId.toLowerCase();
   const stmts=[sq(db,'INSERT OR IGNORE INTO classroom_attempts(student_id,event_id,taken_at,received_at,payload_hash,total,correct,blank) VALUES(?,?,?,?,?,?,?,?)',s.id,id,b.takenAt,now,ph,r.total,r.correct,r.blank)];
   for(const a of r.rows)stmts.push(sq(db,'INSERT OR IGNORE INTO classroom_scope_results(student_id,event_id,book,scope,total,correct,blank) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM classroom_attempts WHERE student_id=? AND event_id=? AND payload_hash=?)',s.id,id,a.book,a.scope,a.total,a.correct,a.blank,s.id,id,ph));
   const out=await db.batch(stmts);
   const prior=await sq(db,'SELECT payload_hash,total,correct,blank FROM classroom_attempts WHERE student_id=? AND event_id=?',s.id,id).first();
   if(!prior||prior.payload_hash!==ph)return err(409,'شناسه گزارش تکراری با محتوای متفاوت.');
   // Points are practice evidence, never verified official school grades.
   return json({ok:true,eventId:id,duplicate:!out[0]?.meta?.changes,total:prior.total,correct:prior.correct,blank:prior.blank,points:prior.correct},out[0]?.meta?.changes?201:200)
  }
  if(path==='student/profile'&&request.method==='DELETE'){const s=await student(request,db);if(!s)return err(401,'Unauthorized');await sq(db,'DELETE FROM classroom_students WHERE id=?',s.id).run();return json({ok:true})}
  return err(404,'Not found');
 }catch(e){if(e.code)return err(e.code,'درخواست نامعتبر یا بیش از اندازه است.');return err(500,'خطای سرویس کلاسی.')}
}
