import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleClassroom} from './classroom.mjs';
class LocalD1{
 constructor(){this.db=new DatabaseSync(':memory:');this.db.exec(readFileSync(new URL('./classroom-schema.sql',import.meta.url),'utf8'))}
 prepare(q){return {bind:(...p)=>({first:async()=>this.db.prepare(q).get(...p)??null,all:async()=>({results:this.db.prepare(q).all(...p)}),run:async()=>({meta:{changes:Number(this.db.prepare(q).run(...p).changes)}})})}}
 async batch(stmts){this.db.exec('BEGIN');try{let out=[];for(const s of stmts)out.push(await s.run());this.db.exec('COMMIT');return out}catch(e){this.db.exec('ROLLBACK');throw e}}
}
const db=new LocalD1(),admin='a'.repeat(64),env={CLASSROOM_ENABLED:'true',CLASSROOM_DB:db,CLASSROOM_ADMIN_TOKEN:admin};
const call=async(path,method='GET',payload,token,environment=env)=>{
 const res=await handleClassroom(new Request('https://fictional.example/api/classroom/v1/'+path,{method,headers:{...(payload?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(payload?{body:JSON.stringify(payload)}:{})}),environment);
 return {status:res.status,...await res.json()}
};
assert.equal((await call('notice','GET',null,null,{})).status,503);
assert.equal((await call('admin/classes','POST',{title:'کلاس نمونه'},'x'.repeat(64))).status,401);
const a=await call('admin/classes','POST',{title:'کلاس نمونه الف'},admin),b=await call('admin/classes','POST',{title:'کلاس نمونه ب'},admin);
assert.equal(a.status,201);assert.equal(b.status,201);assert.notEqual(a.classId,b.classId);
assert.equal((await call('teacher/'+b.classId+'/report','GET',null,a.teacherToken)).status,401);
const invite=await call('teacher/'+a.classId+'/invites','POST',{},a.teacherToken);
assert.equal(invite.status,201);
const join={fullName:'دانش آموز ساختگی',inviteCode:invite.inviteCode,noticeVersion:'classroom-academic-v1',guardianApproved:true};
assert.equal((await call('enroll','POST',{...join,guardianApproved:false})).status,400);
const enrolled=await call('enroll','POST',join);assert.equal(enrolled.status,201);
assert.equal((await call('enroll','POST',join)).status,403);
assert.equal((await call('teacher/'+a.classId+'/report','GET',null,enrolled.studentToken)).status,401);
const event={eventId:crypto.randomUUID(),takenAt:Date.now(),results:[{book:'math',scope:'m2-3',total:4,correct:2,blank:1},{book:'science',scope:'s9',total:3,correct:3,blank:0}]};
assert.equal((await call('student/attempts','POST',event)).status,401);
assert.equal((await call('student/attempts','POST',{...event,results:[{book:'math',scope:'m2-3',total:1,correct:4,blank:0}]},enrolled.studentToken)).status,400);
assert.equal((await call('student/attempts','POST',{...event,results:[{book:'gifts',scope:'su1',total:1,correct:1,blank:0}]},enrolled.studentToken)).status,400);
assert.equal((await call('student/attempts','POST',{...event,answers:['private text']},enrolled.studentToken)).status,400);
let res=await call('student/attempts','POST',event,enrolled.studentToken);assert.equal(res.status,201);assert.equal(res.points,5);assert.equal(res.total,7);
res=await call('student/attempts','POST',event,enrolled.studentToken);assert.equal(res.status,200);assert(res.duplicate);
assert.equal((await call('student/attempts','POST',{...event,results:[{book:'math',scope:'m2-3',total:4,correct:3,blank:0}]},enrolled.studentToken)).status,409);
let report=await call('teacher/'+a.classId+'/report','GET',null,a.teacherToken);assert.equal(report.students.length,1);assert.equal(report.attempts[0].attempts,1);assert.equal(report.attempts[0].correct,5);assert.equal(report.scopes.length,2);
assert.equal((await call('teacher/'+b.classId+'/report','GET',null,b.teacherToken)).students.length,0);
const hashes=db.db.prepare('SELECT teacher_hash FROM classroom_classes').all();assert(!hashes.some(x=>x.teacher_hash===a.teacherToken));
assert.notEqual(db.db.prepare('SELECT token_hash FROM classroom_students').get().token_hash,enrolled.studentToken);
assert.equal((await call('teacher/'+b.classId+'/students/'+enrolled.studentId,'DELETE',null,b.teacherToken)).status,200); // no information leak, no deletion
assert.equal((await call('teacher/'+a.classId+'/report','GET',null,a.teacherToken)).students.length,1);
assert.equal((await call('teacher/'+a.classId+'/close','POST',{},a.teacherToken)).status,200);
assert.equal((await call('student/attempts','POST',{...event,eventId:crypto.randomUUID()},enrolled.studentToken)).status,409);
assert.equal((await call('student/profile','DELETE',null,enrolled.studentToken)).status,200);
assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM classroom_attempts').get().n,0);
assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM classroom_scope_results').get().n,0);
assert.equal((await call('teacher/'+a.classId+'/report','GET',null,a.teacherToken)).students.length,0);
console.log('PASS synthetic classroom: disabled by default, role/class isolation, opt-in and one-time invite, minimum data, validation, duplicate safety, report, close, delete cascade. No live Worker or real student data.');
