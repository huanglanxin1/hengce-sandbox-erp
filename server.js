const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const host='127.0.0.1',port=18621,origin='http://'+host+':'+port
const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css','/engine.js':'engine.js'}
let busy=false
function open(){spawn('explorer.exe',[origin],{windowsHide:true,stdio:'ignore'}).unref()}
const srv=http.createServer((q,r)=>{
 const end=(status,txt,type='text/plain')=>{if(!r.writableEnded){r.writeHead(status,{'Content-Type':type+'; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache','X-Frame-Options':'DENY'});r.end(txt)}}
 if(q.headers.host!==host+':'+port)return end(403,'invalid host')
 if(q.method==='GET'&&Object.hasOwn(files,q.url)){
 let file=files[q.url];return end(200,fs.readFileSync(path.join(__dirname,file)),file.endsWith('js')?'text/javascript':file.endsWith('css')?'text/css':'text/html')
 }
 if(q.method!=='POST'||q.url!=='/ocr'||q.headers.origin!==origin||q.headers['content-type']!=='image/png')return end(404,'missing')
 if(busy)return end(429,'识别中，请稍后重试')
 let buf=[],size=0
 q.on('data',x=>{size+=x.length;if(size<=12000000)buf.push(x)})
 q.on('end',()=>{
 if(size>12000000||size<24)return end(400,'请裁剪图片')
 const png=Buffer.concat(buf)
 if(png.readUInt32BE(0)!==0x89504e47||png.readUInt32BE(16)>3400||png.readUInt32BE(20)>3400)return end(400,'图片格式错误')
 busy=true
 const p=spawn('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(__dirname,'ocr.ps1')],{windowsHide:true,timeout:20000})
 let text='';p.stdout.setEncoding('utf8');p.stdout.on('data',s=>text+=s);p.stderr.on('data',s=>console.error(s.toString()))
 p.on('error',()=>end(500,'本机未启用 Windows OCR'));p.stdin.on('error',()=>{});p.stdin.end(png)
 p.on('close',code=>{busy=false;end(code?500:200,code?'识别失败，请检查系统中文 OCR 组件或粘贴文本':text.trim())})
 })
})
srv.on('error',err=>{if(err.code==='EADDRINUSE'&&process.argv.includes('--open'))open();else console.error(err.message)})
srv.listen(port,host,()=>{console.log('Hengce ERP '+origin);if(process.argv.includes('--open'))open()})

