import '../assets/structure-model.js';
const {change,courseList}=globalThis.LTLSKTStructure;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const path='data/taxonomy.json',jsPath='assets/taxonomy.js';
export async function structureRequest(g,h,actor,route,data){
 if(actor.role!=='admin')fail(403,'Chỉ quản trị viên được chỉnh cấu trúc.');
 const source=await g.file(path,h);let groups=JSON.parse(source.text);
 if(route==='/cms/structure-read')return {head:h,groups};
 if(!Array.isArray(data.ops)||!data.ops.length||data.ops.length>200)fail(400,'Không có thay đổi hợp lệ.');
 try{for(const op of data.ops)groups=change(groups,op)}catch(e){fail(400,e.message)}
 const template=(await g.file(jsPath,h)).text;
 const marker=/const groups=\[.*?\], courses=\[.*?\], works=new Map\(/;
 if(!marker.test(template))fail(503,'Không nhận diện được tệp cấu trúc.');
 const javascript=template.replace(marker,()=> 'const groups='+JSON.stringify(groups)+', courses='+JSON.stringify(courseList(groups))+', works=new Map(');
 const entry=(path,content)=>({path,mode:'100644',type:'blob',content});
 const head=await g.commit(h,[entry(path,JSON.stringify(groups,null,2)+'\n'),entry(jsPath,javascript)],'HUCE CMS: cập nhật cấu trúc website');
 return {head,groups};
}
