export function createAnswerQueue(send,onError=()=>{}) {
 const dirty=new Map(); let current=null;
 return {
  set(id,value){dirty.set(id,value);},
  get size(){return dirty.size;},
  flush(){
   if(current)return current;
   current=(async()=>{try{while(dirty.size){const [id,value]=dirty.entries().next().value;await send(id,value);if(dirty.get(id)===value)dirty.delete(id);}return true;}catch(error){onError(error);return false;}})().finally(()=>{current=null;});
   return current;
  }
 };
}
