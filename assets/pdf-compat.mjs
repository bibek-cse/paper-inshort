// PDF.js uses the new Uint8Array conversion methods, including inside its worker.
// Supply the default encodings it uses on older Android WebViews.
const bytes=Uint8Array.prototype;
function missing(object,name,value) {
  if(typeof object[name]!=='function')
    Object.defineProperty(object,name,{value,configurable:true,writable:true});
}
missing(bytes,'toHex',function(){
  let result='';
  for(const n of this)result+=n.toString(16).padStart(2,'0');
  return result;
});
missing(bytes,'toBase64',function(){
  let str='';
  for(let i=0;i<this.length;i+=8192)str+=String.fromCharCode(...this.subarray(i,i+8192));
  return btoa(str);
});
missing(Uint8Array,'fromBase64',s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
