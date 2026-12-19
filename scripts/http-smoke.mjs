import {spawn} from "node:child_process"; import path from "node:path"; import {readdir,readFile} from "node:fs/promises";
const dist=path.resolve(process.argv[2]||"dist");
const srv=spawn(process.execPath,[path.join(import.meta.dirname,"serve.mjs"),dist,"0"],{stdio:["ignore","pipe","inherit"]});
try{
 const port=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error("server start timeout")),10000); srv.stdout.on("data",d=>{const m=String(d).match(/127\.0\.0\.1:(\d+)/); if(m){clearTimeout(t);resolve(m[1])}}); srv.on("exit",c=>{clearTimeout(t);reject(new Error("server exited "+c))})});
 const files=new Set(["/","/index.html","/favicon.svg","/account-config.json","/credits.html","/textures/manifest.json","/textures/pbr/grass-albedo.jpg","/textures/pbr/rock-normal.jpg","/textures/pbr/sand-orm.jpg","/textures/pbr/ice-albedo.jpg","/textures/pbr/manifest.json","/audio/lobby-theme.mp3","/audio/match-theme.mp3"]);
 const html=await readFile(path.join(dist,"index.html"),"utf8");
 for(const m of html.matchAll(/(?:href|src)="\.\/([^"]+)"/g)) files.add("/"+m[1]);
 for(const f of await readdir(path.join(dist,"assets"))){
   if(f.endsWith(".map")) continue; files.add("/assets/"+f);
   if(/\.(css|js)$/.test(f)){const t=await readFile(path.join(dist,"assets",f),"utf8");
     for(const m of t.matchAll(/url\(\.\/([^)]+)\)/g)) files.add("/assets/"+m[1]);
     for(const m of t.matchAll(/from"\.\/([^"]+)"/g)) files.add("/assets/"+m[1]);
     for(const m of t.matchAll(/import"\.\/([^"]+)"/g)) files.add("/assets/"+m[1]);}
 }
 for(const f of files){const r=await fetch(`http://127.0.0.1:${port}${f}`); const n=(await r.arrayBuffer()).byteLength; const type=r.headers.get("content-type")||""; console.log(r.status,n,type,f); if(!r.ok||!n) throw new Error(f); if(f.endsWith(".js")&&!type.includes("javascript")) throw new Error("bad JS type "+f); if(f.endsWith(".css")&&!type.includes("text/css")) throw new Error("bad CSS type "+f)}
 const bad=await fetch(`http://127.0.0.1:${port}/..%2fdist-evil/secret`); if(bad.status!==404) throw new Error("traversal not 404");
 console.log("HTTP smoke OK",files.size,"files");
}finally{srv.kill()}
