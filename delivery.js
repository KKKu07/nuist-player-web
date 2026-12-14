(()=>{
const request=window.fetch.bind(window);
async function get([key,length]){
 for(let i=0;i<3;i++){
  try{
   const res=await request('assets/'+key+'.bin',{signal:AbortSignal.timeout(100000)});
   if(res.ok){
    const a=new Uint8Array(await res.arrayBuffer());
    if(a.length===length)return a;
   }
  }catch{}
  await new Promise(resolve=>setTimeout(resolve,500*(i+1)));
 }
 throw Error("校园资源加载失败，请刷新重试");
}
window.fetch=async (input,init)=>{
 const url=new URL(input instanceof Request?input.url:String(input),location.href);
 const file=url.pathname.split('/').pop();
 if(url.origin!==location.origin||!Object.hasOwn(packages,file))return request(input,init);
 const [size,type,parts]=packages[file];
 let pos=0;
 const queue=[];
 const fill=()=>{while(pos<parts.length&&queue.length<3)queue.push(get(parts[pos++]).catch(error=>error))};
 const stream=new ReadableStream({async pull(controller){
  fill();const chunk=await queue.shift();
  if(chunk instanceof Error)throw chunk;
  controller.enqueue(chunk);fill();if(!queue.length)controller.close();
 }});
 const result=new Response(stream.pipeThrough(new DecompressionStream("gzip")),{headers:{"Content-Type":type,"Content-Length":String(size)}});
 Object.defineProperty(result,"url",{value:url.href});return result;
};
})();
